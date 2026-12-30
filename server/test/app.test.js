import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createApp } from "../src/app.js";

const servers = new Set();
const origin = "https://justusgh.online";

afterEach(async () => {
  await Promise.all([...servers].map((server) => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  })));
  servers.clear();
});

async function createHarness({
  allowedOrigins = new Set([origin]),
  limit = 5,
  modelFailure = false,
  refundFailure = false,
  authFailure = false,
  accessDenied = false,
  billingService,
} = {}) {
  const state = { used: 0, reserves: 0, refunds: 0, accessReserves: 0, accessCommits: 0, accessRefunds: 0, modelCalls: 0, model: null, schema: null, billingCalls: [] };
  const usage = () => ({ used: state.used, limit, remaining: Math.max(0, limit - state.used), resetAt: "2026-01-02T00:00:00.000Z" });
  const app = createApp({
    adminAuth: {
      async verifyIdToken(token) {
        if (authFailure) throw new Error("Firebase unavailable");
        if (token !== "valid-token") {
          const error = new Error("invalid token");
          error.code = "auth/invalid-id-token";
          throw error;
        }
        return { uid: "user-1", email: "user@example.com" };
      },
    },
    usageStore: {
      async get() { return usage(); },
      async reserve() {
        state.reserves += 1;
        if (state.used >= limit) return { allowed: false, usage: usage() };
        state.used += 1;
        return { allowed: true, usage: usage() };
      },
      async refund() {
        state.refunds += 1;
        if (refundFailure) throw new Error("Firestore unavailable");
        state.used -= 1;
      },
    },
    accessStore: {
      async get() { return { allowed: !accessDenied, freeUseAvailable: !accessDenied }; },
      async reserve() {
        state.accessReserves += 1;
        return accessDenied ? { allowed: false, reason: "free-use-exhausted" } : { allowed: true, paid: false, reservationId: "reservation-1" };
      },
      async commit() { state.accessCommits += 1; },
      async refund() { state.accessRefunds += 1; },
    },
    billingService: billingService ? {
      async startCheckout(input) {
        state.billingCalls.push({ operation: "checkout", ...input });
        return billingService.startCheckout(input);
      },
      async verifyCheckout(input) {
        state.billingCalls.push({ operation: "verify", ...input });
        return billingService.verifyCheckout(input);
      },
      async handleWebhook(rawBody, signature) {
        state.billingCalls.push({ operation: "webhook", rawBody: rawBody.toString(), signature });
        return billingService.handleWebhook(rawBody, signature);
      },
    } : undefined,
    aiClient: {
      async generateContent(options) {
        state.modelCalls += 1;
        state.model = options.model;
        state.schema = options;
        if (modelFailure) {
          const error = new Error("upstream unavailable");
          if (typeof modelFailure === "number") error.status = modelFailure;
          if (modelFailure === "empty") {
            error.code = "GEMINI_EMPTY_RESPONSE";
            error.message = "Gemini returned no text (MAX_TOKENS).";
          }
          if (modelFailure === "timeout") {
            error.name = "TimeoutError";
            error.code = 23;
            error.message = "The operation was aborted due to timeout";
          }
          throw error;
        }
        if (options.prompt.includes("one original, memorable follow-up")) {
          return JSON.stringify({ line: "That might be the sweetest plot twist my day needed." });
        }
        return JSON.stringify({ lines: ["One", "Two", "Three", "Four", "Five"] });
      },
    },
    model: "test-model",
    allowedOrigins,
    dailyLimit: limit,
    logger: { error() {} },
  });
  const server = app.listen(0, "127.0.0.1");
  servers.add(server);
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options = {}) => fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      ...(options.auth ? { Authorization: `Bearer ${options.auth}` } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  return { state, request };
}

test("health endpoint is public", async () => {
  const { request } = await createHarness();
  const response = await request("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: "pickup-line-generator" });
});

test("usage endpoint requires a verified Firebase token", async () => {
  const { request } = await createHarness();
  assert.equal((await request("/api/usage")).status, 401);
  assert.equal((await request("/api/usage", { auth: "invalid" })).status, 401);
  const response = await request("/api/usage", { auth: "valid-token" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).usage.limit, 5);
});

test("Firebase verification outages are reported as service errors", async () => {
  const { request } = await createHarness({ authFailure: true });
  assert.equal((await request("/api/usage", { auth: "valid-token" })).status, 503);
});

test("generation returns five lines and charges one generation", async () => {
  const { request, state } = await createHarness();
  const response = await request("/api/generate", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "romantic", context: "They love books" }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.lines.length, 5);
  assert.equal(result.usage.used, 1);
  assert.equal(state.model, "test-model");
  assert.equal(state.modelCalls, 1);
  assert.equal(state.schema.prompt.includes("exactly five"), true);
  assert.deepEqual(state.schema.responseSchema, {
    type: "OBJECT",
    properties: { lines: { type: "ARRAY", items: { type: "STRING" } } },
    required: ["lines"],
  });
  assert.equal(state.schema.signal instanceof AbortSignal, true);
});

test("follow-up generation responds to the reply and charges one generation", async () => {
  const { request, state } = await createHarness();
  const response = await request("/api/follow-up", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({
      style: "romantic",
      sentLine: "You make ordinary days feel like a favorite song.",
      message: "That might be the sweetest thing anyone's said to me.",
    }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.line, "That might be the sweetest plot twist my day needed.");
  assert.equal(result.usage.used, 1);
  assert.match(state.schema.prompt, /ordinary days feel like a favorite song/);
  assert.match(state.schema.prompt, /sweetest thing anyone's said/);
  assert.match(state.schema.prompt, /easy, genuine opening/i);
  assert.deepEqual(state.schema.responseSchema, {
    type: "OBJECT",
    properties: { line: { type: "STRING" } },
    required: ["line"],
  });
  assert.equal(state.modelCalls, 1);
  assert.equal(state.accessCommits, 1);
});

test("exhausted free Rizz Room access blocks generation without consuming daily quota", async () => {
  const { request, state } = await createHarness({ accessDenied: true });
  const response = await request("/api/generate", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "romantic" }),
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, "SUBSCRIPTION_REQUIRED");
  assert.equal(state.reserves, 0);
  assert.equal(state.modelCalls, 0);
});

test("invalid follow-up replies do not consume quota", async () => {
  const { request, state } = await createHarness();
  for (const body of [
    { style: "romantic", message: " " },
    { style: "romantic", message: "x".repeat(501) },
    { style: "romantic", message: "Hello", sentLine: "x".repeat(301) },
    { style: "unknown", message: "Hello" },
  ]) {
    const response = await request("/api/follow-up", {
      method: "POST", auth: "valid-token", body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
  }
  assert.equal(state.reserves, 0);
  assert.equal(state.modelCalls, 0);
});

test("follow-up and line generation share the daily limit", async () => {
  const { request, state } = await createHarness({ limit: 1 });
  const first = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "smooth" }),
  });
  assert.equal(first.status, 200);
  const blocked = await request("/api/follow-up", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "smooth", message: "That was sweet." }),
  });
  assert.equal(blocked.status, 429);
  assert.equal(state.modelCalls, 1);
});

test("Dirty & Flirty prompt emphasizes passionate romance without explicit content", async () => {
  const { request, state } = await createHarness();
  const response = await request("/api/generate", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "flirty" }),
  });
  assert.equal(response.status, 200);
  assert.match(state.schema.prompt, /intensely romantic/i);
  assert.match(state.schema.prompt, /especially passionate and romantic/i);
  assert.match(state.schema.prompt, /non-graphic/i);
});

test("invalid styles and oversized context do not consume quota", async () => {
  const { request, state } = await createHarness();
  for (const body of [
    { style: "unknown", context: "" },
    { style: "funny", context: "x".repeat(121) },
  ]) {
    const response = await request("/api/generate", {
      method: "POST", auth: "valid-token", body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
  }
  assert.equal(state.reserves, 0);
  assert.equal(state.modelCalls, 0);
});

test("daily limit blocks generation before calling Gemini", async () => {
  const { request, state } = await createHarness({ limit: 1 });
  const send = () => request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "smooth" }),
  });
  assert.equal((await send()).status, 200);
  const blocked = await send();
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).code, "DAILY_LIMIT_REACHED");
  assert.equal(state.modelCalls, 1);
});

test("failed upstream generation refunds its reservation", async () => {
  const { request, state } = await createHarness({ modelFailure: true });
  const response = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "flirty" }),
  });
  assert.equal(response.status, 502);
  assert.equal(state.reserves, 1);
  assert.equal(state.refunds, 1);
  assert.equal(state.used, 0);
});

test("Gemini request errors are explained without consuming quota", async () => {
  const { request, state } = await createHarness({ modelFailure: 400 });
  const response = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic" }),
  });
  assert.equal(response.status, 502);
  const result = await response.json();
  assert.equal(result.code, "GEMINI_REQUEST_ERROR");
  assert.match(result.error, /GEMINI_MODEL/);
  assert.equal(state.refunds, 1);
  assert.equal(state.used, 0);
});

test("Gemini empty response is reported with its finish reason", async () => {
  const { request, state } = await createHarness({ modelFailure: "empty" });
  const response = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic" }),
  });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, "GEMINI_EMPTY_RESPONSE");
  assert.equal(state.modelCalls, 1);
  assert.equal(state.refunds, 1);
  assert.equal(state.used, 0);
});

test("Gemini timeout is reported as a gateway timeout and refunded", async () => {
  const { request, state } = await createHarness({ modelFailure: "timeout" });
  const response = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic" }),
  });
  assert.equal(response.status, 504);
  assert.equal((await response.json()).code, "GEMINI_TIMEOUT");
  assert.equal(state.refunds, 1);
  assert.equal(state.used, 0);
});

test("failed generation reports when the quota refund also fails", async () => {
  const { request, state } = await createHarness({ modelFailure: true, refundFailure: true });
  const response = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "flirty" }),
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /could not be restored automatically/);
  assert.equal(state.refunds, 1);
});

test("requests from origins outside the exact allowlist are rejected", async () => {
  const { request } = await createHarness();
  const response = await request("/api/usage", {
    auth: "valid-token",
    headers: { Origin: "https://attacker.example" },
  });
  assert.equal(response.status, 403);
});

test("billing checkout requires authentication and validates its input", async () => {
  const { request, state } = await createHarness({
    billingService: { async startCheckout() { return { authorizationUrl: "https://checkout.paystack.com/test" }; } },
  });
  assert.equal((await request("/api/billing/checkout", { method: "POST", body: JSON.stringify({ planId: "plus" }) })).status, 401);
  for (const body of [{}, { planId: "plus", amount: 1 }, { planId: 3 }]) {
    assert.equal((await request("/api/billing/checkout", {
      method: "POST", auth: "valid-token", body: JSON.stringify(body),
    })).status, 400);
  }
  const response = await request("/api/billing/checkout", {
    method: "POST",
    auth: "valid-token",
    headers: { Origin: origin },
    body: JSON.stringify({ planId: "plus" }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(state.billingCalls[0], {
    operation: "checkout", uid: "user-1", email: "user@example.com", planId: "plus", origin,
  });
});

test("billing verification is authenticated and maps ownership errors", async () => {
  const { request, state } = await createHarness({
    billingService: {
      async verifyCheckout({ uid }) {
        const error = new Error("This payment reference belongs to another account.");
        error.code = "PAYMENT_FORBIDDEN";
        throw error;
      },
    },
  });
  assert.equal((await request("/api/billing/verify", {
    method: "POST", body: JSON.stringify({ reference: "jus_" + "a".repeat(32) }),
  })).status, 401);
  assert.equal((await request("/api/billing/verify", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ reference: "test", extra: true }),
  })).status, 400);
  const response = await request("/api/billing/verify", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ reference: "jus_" + "a".repeat(32) }),
  });
  assert.equal(response.status, 403);
  assert.deepEqual(state.billingCalls, [{
    operation: "verify", reference: "jus_" + "a".repeat(32), uid: "user-1",
  }]);
});

test("billing webhook accepts no Firebase token and delegates signature verification", async () => {
  const { request, state } = await createHarness({
    billingService: {
      async handleWebhook(rawBody, signature) {
        return { status: 200, message: "Payment verified." };
      },
    },
  });
  const response = await request("/api/billing/webhook", {
    method: "POST",
    headers: { "x-paystack-signature": "signature" },
    body: JSON.stringify({ event: "charge.success" }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(state.billingCalls, [{
    operation: "webhook",
    rawBody: '{"event":"charge.success"}',
    signature: "signature",
  }]);
});
