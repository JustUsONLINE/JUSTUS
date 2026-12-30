import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { createPaystackBillingService } from "../src/payments.js";

const secret = "test-paystack-secret";
const origin = "https://justusgh.online";
const uid = "user-1";
const currentTime = Date.UTC(2026, 0, 31, 12);

class TestTimestamp {
  constructor(milliseconds) {
    this.milliseconds = milliseconds;
  }

  toMillis() { return this.milliseconds; }
  toDate() { return new Date(this.milliseconds); }
  static fromMillis(milliseconds) { return new TestTimestamp(milliseconds); }
  static fromDate(date) { return new TestTimestamp(date.getTime()); }
  static now() { return new TestTimestamp(currentTime); }
}

function createHarness({ gatewayOverrides = {}, checkoutUrl = "https://checkout.paystack.com/example" } = {}) {
  const records = new Map();
  const calls = [];
  const keyFor = (collection, id) => `${collection}/${id}`;
  const snapshot = (key) => ({
    exists: records.has(key),
    data: () => records.get(key),
  });
  const db = {
    collection(name) {
      return {
        doc(id) {
          const key = keyFor(name, id);
          return {
            get: async () => snapshot(key),
            update: async (value) => {
              if (!records.has(key)) throw new Error(`Missing record ${key}`);
              records.set(key, { ...records.get(key), ...value });
            },
          };
        },
      };
    },
    async runTransaction(callback) {
      return callback({
        get: async (ref) => snapshot(ref.key ?? [...records.keys()].find((key) => key.endsWith(`/${ref.id}`))),
        set(ref, value) { records.set(ref.key, value); },
        update(ref, value) {
          if (!records.has(ref.key)) throw new Error(`Missing record ${ref.key}`);
          records.set(ref.key, { ...records.get(ref.key), ...value });
        },
        create(ref, value) {
          if (records.has(ref.key)) throw new Error(`Existing record ${ref.key}`);
          records.set(ref.key, value);
        },
        delete(ref) { records.delete(ref.key); },
      });
    },
  };
  const realCollection = db.collection.bind(db);
  db.collection = (name) => {
    const collection = realCollection(name);
    const realDoc = collection.doc.bind(collection);
    collection.doc = (id) => ({ ...realDoc(id), key: keyFor(name, id), id });
    return collection;
  };
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (options.method === "POST") {
      return Response.json({ status: true, data: { authorization_url: checkoutUrl } });
    }
    const reference = new URL(url).pathname.split("/").at(-1);
    const intent = records.get(keyFor("billingTransactions", reference));
    return Response.json({
      status: true,
      data: {
        status: "success",
        reference,
        amount: intent.amount,
        currency: "GHS",
        metadata: { firebaseUid: uid, planId: intent.planId },
        id: 123,
        ...gatewayOverrides,
      },
    });
  };
  const service = createPaystackBillingService({
    db,
    timestamp: TestTimestamp,
    secret,
    allowedOrigins: new Set([origin]),
    fetchImpl,
    now: () => currentTime,
  });
  return { service, records, calls, keyFor };
}

test("checkout uses server pricing and verified payment grants access once", async () => {
  const { service, records, calls, keyFor } = createHarness();
  const checkout = await service.startCheckout({ uid, email: "user@example.com", planId: "pro", origin });
  assert.equal(checkout.authorizationUrl, "https://checkout.paystack.com/example");
  const intent = records.get(keyFor("billingTransactions", checkout.reference));
  assert.equal(intent.amount, 50000);
  assert.equal(intent.currency, "GHS");
  assert.equal(intent.uid, uid);
  assert.equal(calls[0].options.method, "POST");

  const result = await service.verifyCheckout({ reference: checkout.reference, uid });
  assert.equal(result.status, "paid");
  assert.equal(result.subscription.plan, "pro");
  assert.equal(result.subscription.expiresAt.toDate().getUTCFullYear(), 2027);
  assert.equal(records.get(keyFor("billingTransactions", checkout.reference)).status, "paid");

  const again = await service.verifyCheckout({ reference: checkout.reference, uid });
  assert.equal(again.status, "paid");
  assert.equal(calls.filter((call) => call.options.method === "GET").length, 1);
});

test("verification rejects another account before contacting Paystack", async () => {
  const { service, calls } = createHarness();
  const checkout = await service.startCheckout({ uid, email: "user@example.com", planId: "plus", origin });
  await assert.rejects(
    service.verifyCheckout({ reference: checkout.reference, uid: "another-user" }),
    { code: "PAYMENT_FORBIDDEN" },
  );
  assert.equal(calls.filter((call) => call.options.method === "GET").length, 0);
});

test("verification rejects mismatched gateway amount without granting a subscription", async () => {
  const { service, records, keyFor } = createHarness({ gatewayOverrides: { amount: 1 } });
  const checkout = await service.startCheckout({ uid, email: "user@example.com", planId: "plus", origin });
  await assert.rejects(service.verifyCheckout({ reference: checkout.reference, uid }), { code: "PAYMENT_NOT_CONFIRMED" });
  assert.equal(records.has(keyFor("subscriptions", uid)), false);
});

test("webhook verifies the Paystack signature and processes a valid event idempotently", async () => {
  const { service, calls } = createHarness();
  const checkout = await service.startCheckout({ uid, email: "user@example.com", planId: "starter-rizz-room", origin });
  const rawBody = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: checkout.reference } }));
  const signature = createHmac("sha512", secret).update(rawBody).digest("hex");

  assert.deepEqual(await service.handleWebhook(rawBody, "0".repeat(128)), { status: 401 });
  assert.deepEqual(await service.handleWebhook(rawBody, signature), { status: 200, message: "Payment verified." });
  assert.deepEqual(await service.handleWebhook(rawBody, signature), { status: 200, message: "Payment verified." });
  assert.equal(calls.filter((call) => call.options.method === "GET").length, 1);
});

test("checkout rejects invalid plans and origins", async () => {
  const { service, calls } = createHarness();
  await assert.rejects(
    service.startCheckout({ uid, email: "user@example.com", planId: "plus", origin: "https://attacker.example" }),
    { code: "ORIGIN_NOT_ALLOWED" },
  );
  await assert.rejects(
    service.startCheckout({ uid, email: "user@example.com", planId: "unknown", origin }),
    { code: "INVALID_PLAN" },
  );
  assert.equal(calls.length, 0);
});

test("checkout rejects non-HTTPS or untrusted Paystack redirect URLs", async () => {
  for (const checkoutUrl of [
    "http://checkout.paystack.com/example",
    "https://checkout.paystack.com.attacker.example/example",
  ]) {
    const { service } = createHarness({ checkoutUrl });
    await assert.rejects(
      service.startCheckout({ uid, email: "user@example.com", planId: "plus", origin }),
      /invalid checkout URL/i,
    );
  }
});
