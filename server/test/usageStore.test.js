import assert from "node:assert/strict";
import { test } from "node:test";
import { createFirestoreUsageStore } from "../src/usageStore.js";

function createFirestore() {
  const documents = new Map();
  const db = {
    collection(name) {
      assert.equal(name, "aiUsage");
      return {
        doc(uid) {
          return {
            uid,
            async get() {
              const value = documents.get(uid);
              return { data: () => value };
            },
          };
        },
      };
    },
    async runTransaction(callback) {
      return callback({
        async get(ref) {
          const value = documents.get(ref.uid);
          return { data: () => value };
        },
        set(ref, value) { documents.set(ref.uid, value); },
      });
    },
  };
  return { db, documents };
}

test("usage reservations enforce the limit and can refund a failed generation", async () => {
  const { db, documents } = createFirestore();
  const store = createFirestoreUsageStore(db, { serverTimestamp: () => "server-time" });
  assert.equal((await store.get("user-1", 1)).remaining, 1);
  const reservation = await store.reserve("user-1", 1);
  assert.equal(reservation.allowed, true);
  assert.equal(reservation.usage.used, 1);
  const blocked = await store.reserve("user-1", 1);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.usage.remaining, 0);
  await store.refund("user-1");
  assert.equal((await store.get("user-1", 1)).remaining, 1);
  assert.equal(documents.get("user-1").count, 0);
});
