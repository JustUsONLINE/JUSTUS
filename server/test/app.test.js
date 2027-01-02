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
  paidAccess = false,
  billingService,
  smsService,
  previousLines = [],
  libraryLines,
  generatedResponses,
  adminEmails = new Set(),
  publicVendors = [],
  authUser = { uid: "user-1", email: "user@example.com", email_verified: false },
} = {}) {
  const state = { replyUsed: 0, reserves: 0, refunds: 0, accessReserves: 0, accessCommits: 0, accessRefunds: 0, modelCalls: 0, model: null, schema: null, billingCalls: [], lineHistory: [...previousLines], historySaved: [], importedLines: [], vendorSaved: null, vendorDeleted: null };
  const usage = () => ({ used: state.replyUsed, limit, remaining: Math.max(0, limit - state.replyUsed), resetAt: "2026-01-02T00:00:00.000Z" });
  const normalize = (line) => line.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const inventory = libraryLines || [
    ["The moon kept a place for you.", "romantic"],
    ["You make the stars look like they are trying too hard.", "romantic"],
    ["I would save you the last slice and the best story.", "romantic"],
    ["Your laugh just won the room and it was not even close.", "romantic"],
    ["My calendar suddenly has one very important reason to be free.", "romantic"],
    ["You must be a plot twist, because my day just got better.", "romantic"],
    ["Your smile has better timing than my favorite comedian.", "funny"],
    ["I came prepared with a clever line, then forgot every word.", "funny"],
    ["Are you Wi-Fi? Because this connection has excellent range.", "funny"],
    ["You make confidence look effortless.", "smooth"],
    ["I was having a good day, then you made it memorable.", "smooth"],
    ["I had a plan for tonight; meeting you improved it.", "smooth"],
    ["That smile is making a very persuasive case.", "flirty"],
    ["You bring the kind of spark that makes a quiet room feel electric.", "flirty"],
    ["I would happily let your smile distract me from my best intentions.", "flirty"],
    ["Wo ho yɛ fɛ, na wo sere no deɛ ɛyɛ dɛ paa.", "ghanaian-pidgin"],
    ["Your vibe dey make this whole place feel brighter.", "ghanaian-pidgin"],
    ["If fine be crime, you go need a good lawyer.", "ghanaian-pidgin"],
  ].map(([text, style]) => ({ text, style }));
  const historyStore = {
    async recent() { return [...state.lineHistory]; },
    async claimUnique(_uid, line) {
      if (state.lineHistory.some((item) => normalize(item) === normalize(line))) return false;
      state.lineHistory.push(line);
      state.historySaved.push(line);
      return true;
    },
    async claimUniqueBatch(uid, candidates, count) {
      const selected = [];
      for (const candidate of candidates) {
        if (selected.length === count) break;
        if (await this.claimUnique(uid, candidate)) selected.push(candidate);
      }
      return selected;
    },
    async saveUnique(_uid, savedLines) {
      if (savedLines.some((line) => state.lineHistory.some((item) => normalize(item) === normalize(line)))) return false;
      savedLines.forEach((line) => {
        state.lineHistory.push(line);
        state.historySaved.push(line);
      });
      return true;
    },
    async remove(_uid, removedLines) {
      state.lineHistory = state.lineHistory.filter((line) => !removedLines.includes(line));
      state.historySaved = state.historySaved.filter((line) => !removedLines.includes(line));
    },
  };
  const app = createApp({
    adminAuth: {
      async verifyIdToken(token) {
        if (authFailure) throw new Error("Firebase unavailable");
        if (token !== "valid-token") {
          const error = new Error("invalid token");
          error.code = "auth/invalid-id-token";
          throw error;
        }
        return authUser;
      },
    },
    usageStore: {
      async get() { return usage(); },
      async reserve() {
        state.reserves += 1;
        if (state.replyUsed >= limit) return { allowed: false, usage: usage() };
        state.replyUsed += 1;
        return { allowed: true, usage: usage() };
      },
      async refund() {
        state.refunds += 1;
        if (refundFailure) throw new Error("Firestore unavailable");
        state.replyUsed -= 1;
      },
    },
    accessStore: {
      async get() { return { allowed: !accessDenied, freeUseAvailable: !accessDenied && !paidAccess }; },
      async reserve() {
        state.accessReserves += 1;
        return accessDenied ? { allowed: false, reason: "free-use-exhausted" } : { allowed: true, paid: paidAccess, reservationId: paidAccess ? null : "reservation-1" };
      },
      async commit() { state.accessCommits += 1; },
      async refund() { state.accessRefunds += 1; },
    },
    lineHistoryStore: historyStore,
    lineLibraryStore: {
      async selectFresh(uid, style, count) {
        const selected = await historyStore.claimUniqueBatch(uid, inventory.filter((line) => line.style === style).map((line) => line.text), count);
        if (selected.length === count) return selected;
        await historyStore.remove(uid, selected);
        return null;
      },
      async list() { return { items: [], nextCursor: null }; },
      async importLines(entries) { state.importedLines.push(...entries); return { inserted: entries.length, duplicates: 0 }; },
      async setActive() { return true; },
    },
    adminStore: {
      async overview() { return { users: 2, proposals: 3, payments: 1, reports: 0, categories: { romance: 1, apologies: 1, birthdays: 1, breakups: 0 } }; },
      async listUsers() { return { items: [], nextCursor: null }; },
      async setUserDisabled(uid, disabled) { return { uid, disabled }; },
      async listPayments() { return { items: [], nextCursor: null }; },
      async listProposals() { return { items: [], nextCursor: null }; },
      async listReports() { return { items: [], nextCursor: null }; },
      async reviewReport() { return true; },
      async reportedProposal() { return null; },
      async unpublishReportedProposal() { return { proposalId: "proposal-1", status: "draft" }; },
      async listPublicSurpriseVendors() { return publicVendors; },
      async listSurpriseVendors() { return []; },
      async saveSurpriseVendor(vendor, adminUid) {
        state.vendorSaved = { ...vendor, id: vendor.id || "vendor-1", updatedBy: adminUid };
        return state.vendorSaved;
      },
      async deleteSurpriseVendor(id) {
        state.vendorDeleted = id;
        return id !== "missing";
      },
    },
    adminEmails,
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
    smsService,
    aiClient: {
      async generateContent(options) {
        state.modelCalls += 1;
        state.model = options.model;
        state.schema = options;
        if (generatedResponses && generatedResponses[state.modelCalls - 1]) {
          return JSON.stringify(generatedResponses[state.modelCalls - 1]);
        }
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
        return JSON.stringify({ lines: ["One", "Two", "Three"] });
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

test("welcome SMS route requires authentication and uses the signed-in account", async () => {
  const calls = [];
  const { request } = await createHarness({
    smsService: {
      async sendWelcome(uid) {
        calls.push(uid);
        return { sent: true };
      },
    },
  });
  assert.equal((await request("/api/notifications/welcome", {
    method: "POST",
    body: "{}",
  })).status, 401);
  const response = await request("/api/notifications/welcome", {
    method: "POST",
    auth: "valid-token",
    body: "{}",
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: true });
  assert.deepEqual(calls, ["user-1"]);
});

test("public SMS routes validate and forward only confirmed event identifiers", async () => {
  const calls = [];
  const { request } = await createHarness({
    smsService: {
      async sendVisit(event) {
        calls.push(["visit", event]);
        return { sent: true };
      },
      async sendYesResponse(event) {
        calls.push(["yes", event]);
        return { sent: true };
      },
    },
  });
  assert.equal((await request("/api/notifications/visit", {
    method: "POST",
    body: JSON.stringify({ slug: "../invalid", visitorId: "bad" }),
  })).status, 400);
  const visitorId = "a".repeat(40);
  const visit = await request("/api/notifications/visit", {
    method: "POST",
    body: JSON.stringify({ slug: "a-public-proposal", visitorId }),
  });
  const response = await request("/api/notifications/yes-response", {
    method: "POST",
    body: JSON.stringify({ slug: "a-public-proposal", visitorId }),
  });
  assert.equal(visit.status, 200);
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [
    ["visit", { slug: "a-public-proposal", visitorId }],
    ["yes", { slug: "a-public-proposal", visitorId }],
  ]);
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

test("admin endpoints require the verified owner email on the server allowlist", async () => {
  const unauthorized = await createHarness();
  const denied = await unauthorized.request("/api/admin/overview", { auth: "valid-token" });
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, "ADMIN_EMAIL_NOT_ALLOWLISTED");

  const authorized = await createHarness({
    adminEmails: new Set(["user@example.com"]),
    authUser: { uid: "user-1", email: "User@Example.com", email_verified: true },
  });
  const response = await authorized.request("/api/admin/overview", { auth: "valid-token" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).users, 2);
});

test("only the verified matching admin email is authorized", async () => {
  const otherAccount = await createHarness({
    adminEmails: new Set(["fotsiemmanuel397@gmail.com"]),
    authUser: { uid: "other-uid", email: "other@example.com", email_verified: true },
  });
  assert.equal((await otherAccount.request("/api/admin/overview", { auth: "valid-token" })).status, 403);

  const unverified = await createHarness({
    adminEmails: new Set(["fotsiemmanuel397@gmail.com"]),
    authUser: { uid: "owner-uid", email: "fotsiemmanuel397@gmail.com", email_verified: false },
  });
  const denied = await unverified.request("/api/admin/overview", { auth: "valid-token" });
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, "ADMIN_EMAIL_UNVERIFIED");

  const authorized = await createHarness({
    adminEmails: new Set(["fotsiemmanuel397@gmail.com"]),
    authUser: { uid: "owner-uid", email: "Fotsiemmanuel397@gmail.com", email_verified: true },
  });
  assert.equal((await authorized.request("/api/admin/overview", { auth: "valid-token" })).status, 200);
});

test("Surprise Stand vendor directory is public but returns only its vendor payload", async () => {
  const vendor = {
    id: "vendor-1", brandName: "Petal House", location: "Accra", productsAndServices: "Flowers and gifts",
    phoneNumber: "+233 20 000 0000", whatsappNumber: "233200000000", profileImage: "https://res.cloudinary.com/demo/image/upload/photo.webp",
  };
  const { request } = await createHarness({ publicVendors: [vendor] });
  const response = await request("/api/surprise-stand/vendors");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { vendors: [vendor] });
});

test("publishing a vendor requires all vetting checks and a Cloudinary photo", async () => {
  const { request, state } = await createHarness({
    adminEmails: new Set(["user@example.com"]),
    authUser: { uid: "admin-1", email: "user@example.com", email_verified: true },
  });
  const baseVendor = {
    brandName: "Petal House",
    location: "Accra",
    productsAndServices: "Flowers and gifts",
    phoneNumber: "+233 20 000 0000",
    whatsappNumber: "233200000000",
    profileImage: "https://res.cloudinary.com/demo/image/upload/photo.webp",
    status: "published",
    verified: true,
    tested: false,
    contractAgreed: true,
  };
  const invalid = await request("/api/admin/surprise-vendors", {
    method: "POST", auth: "valid-token", body: JSON.stringify(baseVendor),
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /checks and an agreement/i);
  assert.equal(state.vendorSaved, null);

  const published = await request("/api/admin/surprise-vendors", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ ...baseVendor, tested: true }),
  });
  assert.equal(published.status, 200);
  assert.equal((await published.json()).vendor.status, "published");
  assert.equal(state.vendorSaved.updatedBy, "admin-1");
});

test("vendor deletion requires an authorized admin and validates the identifier", async () => {
  const unauthorized = await createHarness();
  const denied = await unauthorized.request("/api/admin/surprise-vendors/vendor-1", { method: "DELETE", auth: "valid-token" });
  assert.equal(denied.status, 403);

  const authorized = await createHarness({
    adminEmails: new Set(["user@example.com"]),
    authUser: { uid: "admin-1", email: "user@example.com", email_verified: true },
  });
  const invalid = await authorized.request("/api/admin/surprise-vendors/bad%21", { method: "DELETE", auth: "valid-token" });
  assert.equal(invalid.status, 400);

  const deleted = await authorized.request("/api/admin/surprise-vendors/vendor-1", { method: "DELETE", auth: "valid-token" });
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { id: "vendor-1", status: "deleted" });
  assert.equal(authorized.state.vendorDeleted, "vendor-1");

  const missing = await authorized.request("/api/admin/surprise-vendors/missing", { method: "DELETE", auth: "valid-token" });
  assert.equal(missing.status, 404);
});

test("vendor deletion is permitted by the API CORS preflight", async () => {
  const { request } = await createHarness();
  const preflight = await request("/api/admin/surprise-vendors/vendor-1", {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "DELETE" },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-methods"), /DELETE/);
});

test("admin line text import validates style and rows before storage", async () => {
  const { request, state } = await createHarness({
    adminEmails: new Set(["user@example.com"]),
    authUser: { uid: "user-1", email: "user@example.com", email_verified: true },
  });
  const invalid = await request("/api/admin/lines/import", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ text: "A line", style: "unknown" }),
  });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /valid pickup-line style/i);

  const valid = await request("/api/admin/lines/import", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ text: "  A charming line  \n\nAnother charming line\n", style: "romantic" }),
  });
  assert.equal(valid.status, 200);
  assert.deepEqual(await valid.json(), { inserted: 2, duplicates: 0 });
  assert.deepEqual(state.importedLines, [
    { text: "A charming line", style: "romantic", tags: [] },
    { text: "Another charming line", style: "romantic", tags: [] },
  ]);

  const empty = await request("/api/admin/lines/import", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ text: "\n  \n", style: "romantic" }),
  });
  assert.equal(empty.status, 400);
  assert.match((await empty.json()).error, /at least one pickup line/i);

  const tooLong = await request("/api/admin/lines/import", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ text: "x".repeat(301), style: "romantic" }),
  });
  assert.equal(tooLong.status, 400);
  assert.match((await tooLong.json()).error, /between 1 and 300 characters/i);

  const tooMany = await request("/api/admin/lines/import", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ text: Array.from({ length: 2_001 }, () => "A line").join("\n"), style: "romantic" }),
  });
  assert.equal(tooMany.status, 400);
  assert.match((await tooMany.json()).error, /no more than 2,000 lines/i);

  const review = await request("/api/admin/reports/report-1/review", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({}),
  });
  assert.equal(review.status, 200);
  assert.deepEqual(await review.json(), { status: "reviewed" });

  const unpublish = await request("/api/admin/reports/report-1/unpublish", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({}),
  });
  assert.equal(unpublish.status, 200);
  assert.deepEqual(await unpublish.json(), { proposalId: "proposal-1", status: "draft" });
});

test("generation selects three curated lines without calling Gemini", async () => {
  const { request, state } = await createHarness();
  const response = await request("/api/generate", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "romantic", context: "They love books" }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.lines.length, 3);
  assert.equal(result.usage, undefined);
  assert.deepEqual(result.lines, [
    "The moon kept a place for you.",
    "You make the stars look like they are trying too hard.",
    "I would save you the last slice and the best story.",
  ]);
  assert.equal(state.modelCalls, 0);
  assert.equal(state.accessCommits, 1);
});

test("separate generations do not repeat a library line for the same user", async () => {
  const { request, state } = await createHarness();
  const generate = () => request("/api/generate", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "romantic" }),
  });
  const first = await (await generate()).json();
  const second = await (await generate()).json();
  assert.equal(new Set([...first.lines, ...second.lines]).size, 6);
  assert.equal(state.modelCalls, 0);
  assert.equal(state.replyUsed, 0);
  assert.equal(state.historySaved.length, 6);
});

test("library exhaustion returns actionable conflict and refunds free access", async () => {
  const repeated = [
    { text: "The moon kept a place for you.", style: "romantic" },
    { text: "You make the stars look like they are trying too hard.", style: "romantic" },
    { text: "I would save you the last slice and the best story.", style: "romantic" },
  ];
  const { request, state } = await createHarness({
    previousLines: repeated.map((line) => line.text),
    libraryLines: repeated,
  });
  const response = await request("/api/generate", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "romantic" }),
  });
  assert.equal(response.status, 409);
  const result = await response.json();
  assert.match(result.error, /fewer than three active lines/i);
  assert.match(result.error, /production Admin/);
  assert.equal(state.modelCalls, 0);
  assert.equal(state.refunds, 0);
  assert.equal(state.replyUsed, 0);
  assert.equal(state.accessRefunds, 1);
  assert.equal(state.historySaved.length, 0);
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

test("curated line generation does not consume the follow-up allowance", async () => {
  const { request, state } = await createHarness({ limit: 1, paidAccess: true });
  for (const style of ["romantic", "funny", "smooth"]) {
    const response = await request("/api/generate", {
      method: "POST", auth: "valid-token", body: JSON.stringify({ style }),
    });
    assert.equal(response.status, 200);
  }
  assert.equal(state.replyUsed, 0);
  assert.equal(state.reserves, 0);
});

test("follow-up replies are capped independently at five per day", async () => {
  const { request, state } = await createHarness({
    limit: 5,
    generatedResponses: Array.from({ length: 5 }, (_, index) => ({ line: `A fresh follow-up ${index}.` })),
  });
  for (let index = 0; index < 5; index += 1) {
    const response = await request("/api/follow-up", {
      method: "POST", auth: "valid-token", body: JSON.stringify({ style: "smooth", message: `That was sweet ${index}.` }),
    });
    assert.equal(response.status, 200);
  }
  const blocked = await request("/api/follow-up", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "smooth", message: "That was sweet." }),
  });
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).code, "DAILY_LIMIT_REACHED");
  const lines = await request("/api/generate", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "funny" }),
  });
  assert.equal(lines.status, 200);
  assert.equal(state.replyUsed, 5);
  assert.equal(state.modelCalls, 5);
});

test("Dirty & Flirty follow-up prompt emphasizes passion without explicit content", async () => {
  const { request, state } = await createHarness();
  const response = await request("/api/follow-up", {
    method: "POST",
    auth: "valid-token",
    body: JSON.stringify({ style: "flirty", message: "You are so charming." }),
  });
  assert.equal(response.status, 200);
  assert.match(state.schema.prompt, /intensely romantic/i);
  assert.match(state.schema.prompt, /sensual tension and suggestive-but-tasteful wording/i);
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

test("daily follow-up limit blocks before calling Gemini", async () => {
  const { request, state } = await createHarness({ limit: 1 });
  const send = () => request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "smooth", message: "Hello" }),
  });
  assert.equal((await send()).status, 200);
  const blocked = await send();
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).code, "DAILY_LIMIT_REACHED");
  assert.equal(state.modelCalls, 1);
});

test("failed follow-up generation refunds its reservation", async () => {
  const { request, state } = await createHarness({ modelFailure: true });
  const response = await request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "flirty", message: "You are charming." }),
  });
  assert.equal(response.status, 502);
  assert.equal(state.reserves, 1);
  assert.equal(state.refunds, 1);
  assert.equal(state.replyUsed, 0);
});

test("Gemini request errors for replies are explained and refunded", async () => {
  const { request, state } = await createHarness({ modelFailure: 400 });
  const response = await request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic", message: "Hello." }),
  });
  assert.equal(response.status, 502);
  const result = await response.json();
  assert.equal(result.code, "GEMINI_REQUEST_ERROR");
  assert.match(result.error, /GEMINI_MODEL/);
  assert.equal(state.refunds, 1);
  assert.equal(state.replyUsed, 0);
});

test("Gemini provider rate limits return a retryable service response and refund quota", async () => {
  const { request, state } = await createHarness({ modelFailure: 429 });
  const response = await request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic", message: "Hello." }),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "GEMINI_QUOTA_OR_RATE_LIMIT");
  assert.equal(state.refunds, 1);
  assert.equal(state.replyUsed, 0);
});

test("Gemini empty response is reported with its finish reason", async () => {
  const { request, state } = await createHarness({ modelFailure: "empty" });
  const response = await request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic", message: "Hello." }),
  });
  assert.equal(response.status, 502);
  assert.equal((await response.json()).code, "GEMINI_EMPTY_RESPONSE");
  assert.equal(state.modelCalls, 1);
  assert.equal(state.refunds, 1);
  assert.equal(state.replyUsed, 0);
});

test("Gemini timeout is reported as a gateway timeout and refunded", async () => {
  const { request, state } = await createHarness({ modelFailure: "timeout" });
  const response = await request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "romantic", message: "Hello." }),
  });
  assert.equal(response.status, 504);
  assert.equal((await response.json()).code, "GEMINI_TIMEOUT");
  assert.equal(state.refunds, 1);
  assert.equal(state.replyUsed, 0);
});

test("failed follow-up reports when the quota refund also fails", async () => {
  const { request, state } = await createHarness({ modelFailure: true, refundFailure: true });
  const response = await request("/api/follow-up", {
    method: "POST", auth: "valid-token", body: JSON.stringify({ style: "flirty", message: "Hello." }),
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
