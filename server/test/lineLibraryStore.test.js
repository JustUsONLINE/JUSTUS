import assert from "node:assert/strict";
import { test } from "node:test";
import { createFirestoreLineHistoryStore } from "../src/lineHistoryStore.js";
import { createFirestoreLineLibraryStore } from "../src/lineLibraryStore.js";

function createFirestore() {
  const documents = new Map();
  let time = 0;
  let transactionQueue = Promise.resolve();

  function snapshot(path) {
    const id = path.split("/").at(-1);
    const data = documents.get(path);
    return { id, exists: data !== undefined, data: () => data, ref: doc(path) };
  }

  function doc(path) {
    return {
      id: path.split("/").at(-1),
      path,
      collection(name) { return collection(`${path}/${name}`); },
      async get() { return snapshot(path); },
      async update(changes) {
        if (!documents.has(path)) throw new Error("Document does not exist");
        documents.set(path, { ...documents.get(path), ...changes });
      },
    };
  }

  function query(path, constraints = {}) {
    const next = (change) => query(path, { ...constraints, ...change });
    return {
      where(field, operator, value) {
        if (operator !== "==") throw new Error("Unsupported query operator");
        return next({ filters: [...(constraints.filters || []), [field, value]] });
      },
      orderBy(field, direction = "asc") { return next({ orderField: field, direction }); },
      startAt(value) { return next({ startAt: value }); },
      startAfter(value) { return next({ startAfter: value }); },
      limit(value) { return next({ limit: value }); },
      async get() {
        let results = [...documents.entries()]
          .filter(([key]) => key.startsWith(`${path}/`))
          .map(([key, data]) => snapshot(key))
          .filter((item) => (constraints.filters || []).every(([field, value]) => item.data()[field] === value));
        const direction = constraints.direction === "desc" ? -1 : 1;
        if (constraints.orderField) {
          results.sort((left, right) => {
            const difference = (left.data()[constraints.orderField] ?? 0) - (right.data()[constraints.orderField] ?? 0);
            return difference === 0 ? left.id.localeCompare(right.id) * direction : difference * direction;
          });
        }
        if (constraints.startAt !== undefined) {
          results = results.filter((item) => item.data()[constraints.orderField] >= constraints.startAt);
        }
        if (constraints.startAfter) {
          const cursor = constraints.startAfter;
          const cursorIndex = results.findIndex((item) => item.id === cursor.id);
          results = results.slice(cursorIndex + 1);
        }
        if (constraints.limit !== undefined) results = results.slice(0, constraints.limit);
        return { docs: results };
      },
    };
  }

  function collection(path) {
    return {
      path,
      doc(id) { return doc(`${path}/${id}`); },
      where: (...args) => query(path).where(...args),
      orderBy: (...args) => query(path).orderBy(...args),
    };
  }

  return {
    db: {
      collection,
      async runTransaction(callback) {
        const previous = transactionQueue;
        let unlock;
        transactionQueue = new Promise((resolve) => { unlock = resolve; });
        await previous;
        try {
          return await callback({
            async get(reference) { return snapshot(reference.path); },
            create(reference, data) {
              if (documents.has(reference.path)) throw new Error("Document already exists");
              documents.set(reference.path, data);
            },
            update(reference, data) {
              if (!documents.has(reference.path)) throw new Error("Document does not exist");
              documents.set(reference.path, { ...documents.get(reference.path), ...data });
            },
            delete(reference) { documents.delete(reference.path); },
          });
        } finally {
          unlock();
        }
      },
    },
    fieldValue: { serverTimestamp: () => new Date(++time) },
  };
}

test("library imports skip normalized duplicates and select only fresh lines", async () => {
  const { db, fieldValue } = createFirestore();
  const history = createFirestoreLineHistoryStore(db, fieldValue);
  const library = createFirestoreLineLibraryStore(db, fieldValue, history);
  const imported = await library.importLines([
    { text: "The moon kept a place for you.", style: "romantic", tags: ["poetic"] },
    { text: "A new story starts with your smile.", style: "romantic", tags: ["first message"] },
    { text: "You make the stars look like they are trying too hard.", style: "romantic", tags: [] },
    { text: "A funny one.", style: "funny", tags: [] },
  ], "admin-1");
  assert.deepEqual(imported, { inserted: 4, duplicates: 0 });
  assert.deepEqual(await library.importLines([
    { text: "THE MOON kept a place for you!", style: "romantic", tags: [] },
  ], "admin-1"), { inserted: 0, duplicates: 1 });

  const first = await library.selectFresh("user-1", "romantic", 3);
  const second = await library.selectFresh("user-1", "romantic", 3);
  assert.equal(first.length, 3);
  assert.equal(second, null);
  assert.equal(new Set(first).size, 3);
  assert.equal((await history.recent("user-1")).length, 3);
});

test("simultaneous requests for one account atomically claim disjoint lines", async () => {
  const { db, fieldValue } = createFirestore();
  const history = createFirestoreLineHistoryStore(db, fieldValue);
  const library = createFirestoreLineLibraryStore(db, fieldValue, history);
  await library.importLines(Array.from({ length: 6 }, (_, index) => ({
    text: `Original line number ${index + 1}.`,
    style: "smooth",
    tags: [],
  })), "admin-1");

  const batches = await Promise.all([
    library.selectFresh("user-1", "smooth", 3),
    library.selectFresh("user-1", "smooth", 3),
  ]);
  assert.equal(batches.every((batch) => batch?.length === 3), true);
  assert.equal(new Set(batches.flat()).size, 6);
  assert.equal((await history.recent("user-1")).length, 6);
});
