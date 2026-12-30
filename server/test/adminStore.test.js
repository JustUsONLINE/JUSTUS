import test from "node:test";
import assert from "node:assert/strict";
import { createAdminStore } from "../src/adminStore.js";

test("unpublishing a reported proposal removes its public records and preserves its draft", async () => {
  const documents = new Map([
    ["proposalReports/report-1", { proposalId: "proposal-1" }],
    ["proposals/proposal-1", { status: "published", slug: "private-link", publishedAt: 123 }],
    ["publicProposals/private-link", { title: "Private proposal" }],
    ["slugReservations/private-link", { ownerId: "user-1" }],
  ]);
  const ref = (collection, id) => ({ collection, id, path: `${collection}/${id}` });
  const db = {
    collection(name) {
      return { doc(id) { return ref(name, id); } };
    },
    async runTransaction(callback) {
      const transaction = {
        async get(documentRef) {
          const data = documents.get(documentRef.path);
          return { exists: Boolean(data), data: () => data };
        },
        update(documentRef, values) {
          const data = { ...documents.get(documentRef.path) };
          for (const [key, value] of Object.entries(values)) {
            if (value === deleteField) delete data[key];
            else data[key] = value;
          }
          documents.set(documentRef.path, data);
        },
        delete(documentRef) {
          documents.delete(documentRef.path);
        },
      };
      return callback(transaction);
    },
  };
  const deleteField = Symbol("delete");
  const store = createAdminStore({
    db,
    auth: {},
    FieldValue: { delete: () => deleteField, serverTimestamp: () => "server-time" },
  });

  assert.deepEqual(await store.unpublishReportedProposal("report-1"), {
    proposalId: "proposal-1",
    status: "draft",
  });
  assert.equal(documents.has("publicProposals/private-link"), false);
  assert.equal(documents.has("slugReservations/private-link"), false);
  const proposal = documents.get("proposals/proposal-1");
  assert.equal(proposal.status, "draft");
  assert.equal(proposal.slug, "");
  assert.equal("publishedAt" in proposal, false);
  assert.ok(Number.isFinite(proposal.updatedAt));
  assert.equal(documents.get("proposalReports/report-1").status, "reviewed");
  assert.equal(documents.get("proposalReports/report-1").adminAction, "unpublished");
});

test("unpublishing returns no result when the report does not exist", async () => {
  const db = {
    collection(name) {
      return { doc(id) { return { path: `${name}/${id}` }; } };
    },
    async runTransaction(callback) {
      return callback({ async get() { return { exists: false }; } });
    },
  };
  const store = createAdminStore({ db, auth: {}, FieldValue: {} });
  assert.equal(await store.unpublishReportedProposal("missing"), null);
});
