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

test("public Surprise Stand listing excludes unvetted profiles and private fields", async () => {
  const records = [
    {
      id: "vendor-1",
      data: {
        status: "published", verified: true, tested: true, contractAgreed: true,
        brandName: "Petal House", location: "Accra", productsAndServices: "Flowers",
        phoneNumber: "+233 20 000 0000", whatsappNumber: "233200000000",
        profileImage: "https://res.cloudinary.com/demo/image/upload/photo.webp", updatedBy: "admin-1",
      },
    },
    {
      id: "vendor-2",
      data: {
        status: "published", verified: true, tested: false, contractAgreed: true,
        brandName: "Unvetted shop",
      },
    },
    {
      id: "vendor-3",
      data: {
        status: "published", verified: true, tested: true, contractAgreed: true,
        brandName: "Invalid contact", location: "Accra", productsAndServices: "Gift boxes",
        phoneNumber: "+233 20 000 0000", whatsappNumber: "not-a-number",
        profileImage: "https://res.cloudinary.com/demo/image/upload/photo.webp",
      },
    },
  ];
  const db = {
    collection(name) {
      assert.equal(name, "surpriseVendors");
      return {
        where(field, operator, value) {
          assert.deepEqual([field, operator, value], ["status", "==", "published"]);
          return this;
        },
        limit(value) {
          assert.equal(value, 100);
          return this;
        },
        async get() {
          return { docs: records.filter((record) => record.data.status === "published").map((record) => ({
            id: record.id,
            data: () => record.data,
          })) };
        },
      };
    },
  };
  const store = createAdminStore({ db, auth: {}, FieldValue: {} });
  assert.deepEqual(await store.listPublicSurpriseVendors(), [{
    id: "vendor-1",
    brandName: "Petal House",
    location: "Accra",
    productsAndServices: "Flowers",
    phoneNumber: "+233 20 000 0000",
    whatsappNumber: "233200000000",
    profileImage: "https://res.cloudinary.com/demo/image/upload/photo.webp",
  }]);
});

test("deleting a Surprise Stand vendor removes only the requested profile", async () => {
  const documents = new Map([["vendor-1", { brandName: "Petal House" }]]);
  const db = {
    collection(name) {
      assert.equal(name, "surpriseVendors");
      return {
        doc(id) {
          return {
            async get() { return { exists: documents.has(id) }; },
            async delete() { documents.delete(id); },
          };
        },
      };
    },
  };
  const store = createAdminStore({ db, auth: {}, FieldValue: {} });
  assert.equal(await store.deleteSurpriseVendor("vendor-1"), true);
  assert.equal(documents.has("vendor-1"), false);
  assert.equal(await store.deleteSurpriseVendor("missing"), false);
});
