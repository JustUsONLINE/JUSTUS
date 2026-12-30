import { createHash, randomInt } from "node:crypto";

const styles = new Set(["romantic", "funny", "smooth", "flirty", "ghanaian-pidgin"]);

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

function shuffleKey() {
  return randomInt(0, 1_000_000_000) / 1_000_000_000;
}

function tagRelevance(line, context) {
  const words = context.toLocaleLowerCase("en").match(/[\p{L}\p{N}]+/gu) || [];
  return line.tags.filter((tag) => {
    const normalizedTag = tag.toLocaleLowerCase("en");
    return words.some((word) => normalizedTag.includes(word) || word.includes(normalizedTag));
  }).length;
}

function cursorFor(snapshot) {
  const last = snapshot.docs[snapshot.docs.length - 1];
  return last ? last.id : null;
}

export function createFirestoreLineLibraryStore(db, FieldValue, lineHistoryStore) {
  const collection = db.collection("rizzLineLibrary");

  async function readPage(style, afterId, startKey, limit) {
    let query = collection.where("style", "==", style).where("active", "==", true).orderBy("shuffleKey");
    if (afterId) {
      const last = await collection.doc(afterId).get();
      if (last.exists) query = query.startAfter(last);
    } else if (startKey !== null) {
      query = query.startAt(startKey);
    }
    const snapshot = await query.limit(limit).get();
    return {
      lines: snapshot.docs.map((document) => ({ id: document.id, ...document.data() })),
      cursor: cursorFor(snapshot),
    };
  }

  return {
    async importLines(lines, createdBy) {
      let inserted = 0;
      let duplicates = 0;
      const uniqueLines = [];
      const seen = new Set();
      for (const entry of lines) {
        const id = lineId(entry.text);
        if (seen.has(id)) duplicates += 1;
        else {
          seen.add(id);
          uniqueLines.push(entry);
        }
      }
      for (let offset = 0; offset < uniqueLines.length; offset += 350) {
        const batchLines = uniqueLines.slice(offset, offset + 350);
        const refs = batchLines.map((entry) => collection.doc(lineId(entry.text)));
        const result = await db.runTransaction(async (transaction) => {
          const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
          let added = 0;
          let found = 0;
          snapshots.forEach((snapshot, index) => {
            if (snapshot.exists) {
              found += 1;
              return;
            }
            const entry = batchLines[index];
            transaction.create(refs[index], {
              text: entry.text,
              style: entry.style,
              tags: entry.tags,
              active: true,
              shuffleKey: shuffleKey(),
              createdBy,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            });
            added += 1;
          });
          return { added, found };
        });
        inserted += result.added;
        duplicates += result.found;
      }
      return { inserted, duplicates };
    },

    async list({ style, cursor, limit = 50 }) {
      let query = collection.orderBy("createdAt", "desc");
      if (style && styles.has(style)) query = query.where("style", "==", style);
      if (cursor) {
        const last = await collection.doc(cursor).get();
        if (last.exists) query = query.startAfter(last);
      }
      const snapshot = await query.limit(limit + 1).get();
      const documents = snapshot.docs.slice(0, limit);
      return {
        items: documents.map((document) => ({ id: document.id, ...document.data() })),
        nextCursor: snapshot.docs.length > limit ? documents[documents.length - 1].id : null,
      };
    },

    async setActive(id, active) {
      const ref = collection.doc(id);
      const snapshot = await ref.get();
      if (!snapshot.exists) return false;
      await ref.update({ active, updatedAt: FieldValue.serverTimestamp() });
      return true;
    },

    async selectFresh(uid, style, count, context = "") {
      if (!styles.has(style) || !Number.isSafeInteger(count) || count < 1 || count > 3) {
        throw new Error("Invalid pickup-line selection request.");
      }

      const selected = [];
      const startKey = Math.random();
      let afterId = null;
      let wrapped = false;
      let boundaryId = null;
      let reachedBoundary = false;

      try {
        while (selected.length < count) {
          let page = await readPage(style, afterId, afterId ? null : startKey, 100);
          if (!wrapped && boundaryId === null && page.lines.length) boundaryId = page.lines[0].id;
          if (!page.lines.length && !wrapped) {
            wrapped = true;
            afterId = null;
            page = await readPage(style, null, 0, 100);
          } else if (!page.lines.length) {
            break;
          }
          if (!page.lines.length) break;

          const candidates = [];
          for (const candidate of page.lines) {
            if (wrapped && candidate.id === boundaryId) {
              reachedBoundary = true;
              break;
            }
            if (!selected.some((line) => line.id === candidate.id)) candidates.push(candidate);
          }
          if (context) candidates.sort((left, right) => tagRelevance(right, context) - tagRelevance(left, context));
          if (candidates.length) {
            const newlyClaimed = await lineHistoryStore.claimUniqueBatch(
              uid,
              candidates.map((line) => line.text),
              count - selected.length,
            );
            for (const text of newlyClaimed) {
              const line = candidates.find((candidate) => candidate.text === text);
              if (line) selected.push(line);
            }
          }

          if (selected.length === count) break;
          if (reachedBoundary) break;
          afterId = page.cursor;
        }

        if (selected.length !== count) {
          await lineHistoryStore.remove(uid, selected.map((line) => line.text));
          return null;
        }
        return selected.map((line) => line.text);
      } catch (error) {
        if (selected.length) await lineHistoryStore.remove(uid, selected.map((line) => line.text));
        throw error;
      }
    },
  };
}
