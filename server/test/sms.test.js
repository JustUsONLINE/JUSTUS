import assert from "node:assert/strict";
import { test } from "node:test";
import { createSmsService } from "../src/sms.js";

function createHarness(initialRecords = {}) {
  const records = new Map(Object.entries(initialRecords));
  const requests = [];
  const snapshot = (path) => ({
    exists: records.has(path),
    data: () => records.get(path),
  });
  const reference = (collection, id) => {
    const path = `${collection}/${id}`;
    return {
      async get() { return snapshot(path); },
      async update(value) {
        if (!records.has(path)) throw new Error(`Missing record ${path}`);
        records.set(path, { ...records.get(path), ...value });
      },
      async delete() { records.delete(path); },
      path,
    };
  };
  const db = {
    collection(name) {
      return { doc: (id) => reference(name, id) };
    },
    async runTransaction(callback) {
      return callback({
        async get(ref) { return snapshot(ref.path); },
        set(ref, value) { records.set(ref.path, value); },
      });
    },
  };
  const service = createSmsService({
    db,
    apiKey: "test-key",
    senderId: "JUST-US",
    now: () => 1_800_000_000_000,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return Response.json({ status: "success" });
    },
    logger: { error() {} },
  });
  return { service, records, requests };
}

test("visit SMS verifies the recorded public visit and sends at most once", async () => {
  const visitorId = "a".repeat(40);
  const { service, requests } = createHarness({
    "publicProposals/a-public-proposal": { id: "proposal-1", status: "published" },
    [`proposalVisitors/proposal-1_${visitorId}`]: {
      proposalId: "proposal-1",
      slug: "a-public-proposal",
    },
    "proposals/proposal-1": {
      ownerId: "owner-1",
      recipientName: "Ama",
      experienceType: "romance",
    },
    "users/owner-1": { displayName: "David", phoneNumber: "+233 24 123 4567" },
  });

  assert.deepEqual(await service.sendVisit({ slug: "a-public-proposal", visitorId }), { sent: true });
  assert.deepEqual(await service.sendVisit({ slug: "a-public-proposal", visitorId }), {
    sent: false,
    reason: "already-sent-or-in-progress",
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://api.mnotify.com/api/sms/quick?key=test-key");
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    recipient: ["233241234567"],
    sender: "JUST-US",
    message: "Hi David, Ama just opened and visited your Proposal. We will keep you updated.",
    is_schedule: false,
    schedule_date: "",
  });
});

test("successful proposal response sends the configured relationship wording", async () => {
  const visitorId = "b".repeat(40);
  const { service, requests } = createHarness({
    "publicProposals/a-public-proposal": {
      id: "proposal-1",
      status: "published",
      experienceType: "romance",
    },
    [`proposalResponses/proposal-1_${visitorId}`]: {
      proposalId: "proposal-1",
      slug: "a-public-proposal",
      visitorId,
      responseType: "yes",
    },
    "proposals/proposal-1": {
      ownerId: "owner-1",
      recipientName: "Ama",
      relationshipType: "Incoming Girlfriend",
      proposalQuestion: "Will you be my girlfriend?",
      yesButtonText: "Yes, I will be your girlfriend",
    },
    "users/owner-1": { displayName: "David", phoneNumber: "0241234567" },
  });

  assert.deepEqual(await service.sendYesResponse({ slug: "a-public-proposal", visitorId }), { sent: true });
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.recipient[0], "233241234567");
  assert.equal(body.message, "YESSSSS! She said Yesss to your Proposal! Ama is currently and officially your girlfriend. Congrats, David!!!");
});

test("payment SMS includes verified plan and access dates", async () => {
  const subscribedAt = new Date("2026-12-31T08:00:00.000Z");
  const expiresAt = new Date("2027-01-31T08:00:00.000Z");
  const timestamp = (date) => ({ toDate: () => date });
  const { service, requests } = createHarness({
    "users/owner-1": { phoneNumber: "+233241234567" },
    "billingTransactions/ref-1": {
      uid: "owner-1",
      planId: "starter-experiences",
      status: "paid",
    },
    "subscriptions/owner-1": {
      plan: "starter",
      starterAccess: "experiences",
      paymentReference: "ref-1",
      startedAt: timestamp(subscribedAt),
      expiresAt: timestamp(expiresAt),
    },
  });

  assert.deepEqual(await service.sendPayment("owner-1", "ref-1", "starter-experiences"), { sent: true });
  assert.equal(
    JSON.parse(requests[0].options.body).message,
    "Payment successful! Plan: Starter · The Experiences. Subscribed: 31 Dec 2026. Access Due: 31 Jan 2027.",
  );
});
