import { createHash } from "node:crypto";

function normalizeLine(line) {
  return line.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function lineId(line) {
  return createHash("sha256").update(normalizeLine(line)).digest("hex");
}

export function createFirestoreLineHistoryStore(db, FieldValue) {
  const linesCollection = (uid) => db.collection("rizzLineHistory").doc(uid).collection("lines");

  return {
    async claimUnique(uid, line) {
      const ref = linesCollection(uid).doc(lineId(line));
      return db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (snapshot.exists) return false;
        transaction.create(ref, {
          line,
          createdAt: FieldValue.serverTimestamp(),
        });
        return true;
      });
    },

    async claimUniqueBatch(uid, candidates, count) {
      const unique = [...new Map(candidates.map((line) => [lineId(line), line])).entries()];
      const refs = unique.map(([id]) => linesCollection(uid).doc(id));
      return db.runTransaction(async (transaction) => {
        const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
        const selected = [];
        snapshots.forEach((snapshot, index) => {
          if (!snapshot.exists && selected.length < count) selected.push({ ref: refs[index], line: unique[index][1] });
        });
        selected.forEach(({ ref, line }) => transaction.create(ref, {
          line,
          createdAt: FieldValue.serverTimestamp(),
        }));
        return selected.map(({ line }) => line);
      });
    },

    async recent(uid, limit = 20) {
      const snapshot = await linesCollection(uid)
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();
      return snapshot.docs.map((document) => document.data().line);
    },

    async saveUnique(uid, lines) {
      const entries = [...new Map(lines.map((line) => [lineId(line), line])).entries()];
      if (entries.length !== lines.length) return false;

      return db.runTransaction(async (transaction) => {
        const refs = entries.map(([id]) => linesCollection(uid).doc(id));
        const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
        if (snapshots.some((snapshot) => snapshot.exists)) return false;
        refs.forEach((ref, index) => {
          transaction.create(ref, {
            line: entries[index][1],
            createdAt: FieldValue.serverTimestamp(),
          });
        });
        return true;
      });
    },

    async remove(uid, lines) {
      await db.runTransaction(async (transaction) => {
        const entries = [...new Map(lines.map((line) => [lineId(line), line])).entries()];
        const refs = entries.map(([id]) => linesCollection(uid).doc(id));
        const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
        snapshots.forEach((snapshot, index) => {
          if (snapshot.exists && snapshot.data().line === entries[index][1]) {
            transaction.delete(refs[index]);
          }
        });
      });
    },
  };
}
