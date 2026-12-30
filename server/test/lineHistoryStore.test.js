import assert from "node:assert/strict";
import { test } from "node:test";
import { createFirestoreLineHistoryStore } from "../src/lineHistoryStore.js";

function createFirestore() {
  const documents = new Map();
  let time = 0;
  const ref = (path) => ({
    path,
    collection(name) { return ref(`${path}/${name}`); },
    doc(id) { return ref(`${path}/${id}`); },
    orderBy() { return this; },
    limit(limit) { this.queryLimit = limit; return this; },
    async get() {
      if (this.queryLimit) {
        const docs = [...documents.entries()]
          .filter(([key]) => key.startsWith(`${path}/`))
          .slice(-this.queryLimit)
          .map(([key, value]) => ({ data: () => value, ref: ref(key) }));
        return { docs };
      }
      const value = documents.get(path);
      return { exists: value !== undefined, data: () => value };
    },
  });
  const db = {
    collection: (name) => ref(name),
    async runTransaction(callback) {
      return callback({
        async get(reference) {
          const value = documents.get(reference.path);
          return { exists: value !== undefined, data: () => value };
        },
        create(reference, value) {
          if (documents.has(reference.path)) throw new Error("Document already exists");
          documents.set(reference.path, value);
        },
        delete(reference) { documents.delete(reference.path); },
      });
    },
  };
  return {
    db,
    fieldValue: { serverTimestamp: () => ++time },
    documents,
  };
}

test("line history rejects case and punctuation variants as repeats", async () => {
  const { db, fieldValue } = createFirestore();
  const store = createFirestoreLineHistoryStore(db, fieldValue);
  assert.equal(await store.saveUnique("user-1", ["The moon, kept a place for you."]), true);
  assert.equal(await store.saveUnique("user-1", ["THE MOON kept a place for you"]), false);
  assert.equal((await store.recent("user-1")).length, 1);
});

test("line history keeps separate lines and can roll back an unreturned batch", async () => {
  const { db, fieldValue } = createFirestore();
  const store = createFirestoreLineHistoryStore(db, fieldValue);
  const lines = ["A first fresh line.", "A second fresh line."];
  assert.equal(await store.saveUnique("user-1", lines), true);
  await store.remove("user-1", lines);
  assert.deepEqual(await store.recent("user-1"), []);
});

test("line history rejects duplicates inside the same batch", async () => {
  const { db, fieldValue } = createFirestore();
  const store = createFirestoreLineHistoryStore(db, fieldValue);
  assert.equal(await store.saveUnique("user-1", ["One bright line", "ONE bright line!"]), false);
  assert.equal((await store.recent("user-1")).length, 0);
});

test("line history atomically claims only unused candidates for a user", async () => {
  const { db, fieldValue } = createFirestore();
  const store = createFirestoreLineHistoryStore(db, fieldValue);
  assert.equal(await store.claimUnique("user-1", "A saved line."), true);
  assert.deepEqual(await store.claimUniqueBatch("user-1", [
    "A saved line!",
    "A newly claimed line.",
    "Another fresh line.",
  ], 2), ["A newly claimed line.", "Another fresh line."]);
  assert.deepEqual(await store.claimUniqueBatch("user-1", ["A saved line.", "A newly claimed line!"], 3), []);
  assert.equal((await store.recent("user-1")).length, 3);
});
