import assert from "node:assert/strict";
import { test } from "node:test";
import { createFirestoreAccessStore } from "../src/accessStore.js";

function createFirestore() {
  const documents = new Map();
  const reference = (path) => ({
    path,
    collection(name) {
      return reference(`${path}/${name}`);
    },
    doc(id) {
      return reference(`${path}/${id}`);
    },
    async get() {
      const value = documents.get(path);
      return { exists: value !== undefined, data: () => value };
    },
  });
  const db = {
    collection: (name) => reference(name),
    async runTransaction(callback) {
      return callback({
        async get(ref) {
          const value = documents.get(ref.path);
          return { exists: value !== undefined, data: () => value };
        },
        create(ref, value) {
          if (documents.has(ref.path)) throw new Error("already exists");
          documents.set(ref.path, value);
        },
        update(ref, value) {
          documents.set(ref.path, { ...documents.get(ref.path), ...value });
        },
        delete(ref) {
          documents.delete(ref.path);
        },
      });
    },
  };
  return { db, documents };
}

const fieldValue = {
  serverTimestamp: () => "server-time",
  delete: () => undefined,
};

test("free Rizz Room access is reserved once, committed, and then exhausted", async () => {
  const { db, documents } = createFirestore();
  const store = createFirestoreAccessStore(db, fieldValue);
  const reservation = await store.reserve("user-1");
  assert.equal(reservation.allowed, true);
  assert.equal(reservation.paid, false);
  assert.equal((await store.get("user-1")).allowed, false);
  await store.commit("user-1", reservation);
  assert.equal(documents.get("featureUsage/user-1/products/rizz-room").status, "used");
  assert.equal((await store.reserve("user-1")).allowed, false);
});

test("failed generation releases a reserved free Rizz Room use", async () => {
  const { db } = createFirestore();
  const store = createFirestoreAccessStore(db, fieldValue);
  const reservation = await store.reserve("user-1");
  await store.refund("user-1", reservation);
  assert.equal((await store.get("user-1")).allowed, true);
});

test("active Rizz Room subscription grants access without consuming free use", async () => {
  const { db, documents } = createFirestore();
  const store = createFirestoreAccessStore(db, fieldValue);
  documents.set("subscriptions/user-1", {
    plan: "starter",
    starterAccess: "rizz-room",
    expiresAt: { toMillis: () => Date.now() + 60_000, toDate: () => new Date(Date.now() + 60_000) },
  });
  const access = await store.get("user-1");
  assert.equal(access.allowed, true);
  assert.equal(access.freeUseAvailable, false);
  assert.equal((await store.reserve("user-1")).paid, true);
  assert.equal(documents.has("featureUsage/user-1/products/rizz-room"), false);
});

test("active Starter for Experiences blocks Rizz Room without granting free access", async () => {
  const { db, documents } = createFirestore();
  const store = createFirestoreAccessStore(db, fieldValue);
  documents.set("subscriptions/user-1", {
    plan: "starter",
    starterAccess: "experiences",
    expiresAt: { toMillis: () => Date.now() + 60_000, toDate: () => new Date(Date.now() + 60_000) },
  });
  const access = await store.get("user-1");
  assert.equal(access.allowed, false);
  assert.equal(access.reason, "plan-excludes-rizz-room");
  assert.equal(access.freeUseAvailable, false);
  const reservation = await store.reserve("user-1");
  assert.equal(reservation.allowed, false);
  assert.equal(reservation.reason, "plan-excludes-rizz-room");
  assert.equal(documents.has("featureUsage/user-1/products/rizz-room"), false);
});

test("additional Rizz Room Starter grants access alongside an active Experiences Starter", async () => {
  const { db, documents } = createFirestore();
  const store = createFirestoreAccessStore(db, fieldValue);
  const expiresAt = Date.now() + 60_000;
  documents.set("subscriptions/user-1", {
    plan: "starter",
    starterAccess: "experiences",
    expiresAt: { toMillis: () => expiresAt, toDate: () => new Date(expiresAt) },
    additionalStarterPlan: {
      plan: "starter",
      starterAccess: "rizz-room",
      startsAt: { toMillis: () => Date.now() - 1_000 },
      expiresAt: { toMillis: () => expiresAt, toDate: () => new Date(expiresAt) },
    },
  });
  const access = await store.get("user-1");
  assert.equal(access.allowed, true);
  assert.equal(access.plan, "starter");
  assert.equal(access.expiresAt, new Date(expiresAt).toISOString());
  assert.equal((await store.reserve("user-1")).paid, true);
  assert.equal(documents.has("featureUsage/user-1/products/rizz-room"), false);
});

test("queued Rizz Room plan becomes active after the current subscription expires", async () => {
  const { db, documents } = createFirestore();
  const store = createFirestoreAccessStore(db, fieldValue);
  const now = Date.now();
  documents.set("subscriptions/user-1", {
    plan: "starter",
    starterAccess: "experiences",
    expiresAt: { toMillis: () => now - 60_000, toDate: () => new Date(now - 60_000) },
    queuedPlan: {
      plan: "starter",
      starterAccess: "rizz-room",
      startsAt: { toMillis: () => now - 30_000, toDate: () => new Date(now - 30_000) },
      expiresAt: { toMillis: () => now + 60_000, toDate: () => new Date(now + 60_000) },
    },
  });
  const access = await store.get("user-1");
  assert.equal(access.allowed, true);
  assert.equal(access.plan, "starter");
  assert.equal(access.freeUseAvailable, false);
  assert.equal((await store.reserve("user-1")).paid, true);
  assert.equal(documents.has("featureUsage/user-1/products/rizz-room"), false);
});
