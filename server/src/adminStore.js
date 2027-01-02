function iso(value) {
  if (value && typeof value.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value).toISOString();
  return null;
}

function pageLimit(value) {
  const parsed = Number.parseInt(value || "50", 10);
  return Number.isSafeInteger(parsed) ? Math.min(Math.max(parsed, 1), 100) : 50;
}

async function pagedQuery(collection, query, cursor, limit) {
  if (cursor) {
    const last = await collection.doc(cursor).get();
    if (last.exists) query = query.startAfter(last);
  }
  return query.limit(limit + 1).get();
}

function pageResult(snapshot, limit, project) {
  const documents = snapshot.docs.slice(0, limit);
  return {
    items: documents.map(project),
    nextCursor: snapshot.docs.length > limit ? documents[documents.length - 1].id : null,
  };
}

function isPublicSurpriseVendor(data) {
  if (!data || data.verified !== true || data.tested !== true || data.contractAgreed !== true
    || typeof data.brandName !== "string" || !data.brandName.trim() || data.brandName.length > 80
    || typeof data.location !== "string" || !data.location.trim() || data.location.length > 120
    || typeof data.productsAndServices !== "string" || !data.productsAndServices.trim() || data.productsAndServices.length > 600
    || typeof data.phoneNumber !== "string" || !/^\+?[0-9\s().-]{7,25}$/.test(data.phoneNumber)
    || data.phoneNumber.replace(/\D/g, "").length < 7 || data.phoneNumber.replace(/\D/g, "").length > 15
    || typeof data.whatsappNumber !== "string" || !/^\d{7,15}$/.test(data.whatsappNumber)
    || typeof data.profileImage !== "string") return false;
  try {
    const imageUrl = new URL(data.profileImage);
    return imageUrl.protocol === "https:" && imageUrl.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export function createAdminStore({ db, auth, FieldValue }) {
  const count = async (query) => (await query.count().get()).data().count;
  const vendorFields = (document) => {
    const data = document.data();
    return {
      id: document.id,
      brandName: data.brandName || "",
      location: data.location || "",
      productsAndServices: data.productsAndServices || "",
      phoneNumber: data.phoneNumber || "",
      whatsappNumber: data.whatsappNumber || "",
      profileImage: data.profileImage || "",
      status: data.status || "draft",
      verified: data.verified === true,
      tested: data.tested === true,
      contractAgreed: data.contractAgreed === true,
      createdAt: iso(data.createdAt),
      updatedAt: iso(data.updatedAt),
    };
  };

  return {
    async overview() {
      const [users, proposals, payments, reports, romance, apologies, birthdays, breakups] = await Promise.all([
        count(db.collection("users")),
        count(db.collection("proposals")),
        count(db.collection("billingTransactions")),
        count(db.collection("proposalReports")),
        count(db.collection("proposals").where("experienceType", "==", "romance")),
        count(db.collection("proposals").where("experienceType", "==", "apology")),
        count(db.collection("proposals").where("experienceType", "==", "birthday")),
        count(db.collection("proposals").where("experienceType", "==", "closure")),
      ]);
      return { users, proposals, payments, reports, categories: { romance, apologies, birthdays, breakups } };
    },

    async listUsers(cursor, requestedLimit) {
      const limit = pageLimit(requestedLimit);
      const result = await auth.listUsers(limit, cursor || undefined);
      return {
        items: result.users.map((user) => ({
          uid: user.uid,
          email: user.email || "",
          emailVerified: user.emailVerified,
          displayName: user.displayName || "",
          disabled: user.disabled,
          createdAt: user.metadata.creationTime || null,
          lastSignInAt: user.metadata.lastSignInTime || null,
        })),
        nextCursor: result.pageToken || null,
      };
    },

    async setUserDisabled(uid, disabled) {
      const user = await auth.updateUser(uid, { disabled });
      return { uid: user.uid, disabled: user.disabled };
    },

    async listPayments(cursor, requestedLimit) {
      const limit = pageLimit(requestedLimit);
      const collection = db.collection("billingTransactions");
      const query = collection.orderBy("createdAt", "desc");
      const snapshot = await pagedQuery(collection, query, cursor, limit);
      return pageResult(snapshot, limit, (document) => {
        const data = document.data();
        return {
          id: document.id,
          uid: data.uid || "",
          email: data.email || "",
          planId: data.planId || "",
          amount: data.amount ?? null,
          currency: data.currency || "GHS",
          status: data.status || "unknown",
          createdAt: iso(data.createdAt),
          paidAt: iso(data.paidAt),
        };
      });
    },

    async listProposals(cursor, requestedLimit) {
      const limit = pageLimit(requestedLimit);
      const collection = db.collection("proposals");
      const query = collection.orderBy("updatedAt", "desc");
      const snapshot = await pagedQuery(collection, query, cursor, limit);
      return pageResult(snapshot, limit, (document) => {
        const data = document.data();
        return {
          id: document.id,
          ownerId: data.ownerId || "",
          experienceType: data.experienceType || "romance",
          status: data.status || "unknown",
          createdAt: iso(data.createdAt),
          updatedAt: iso(data.updatedAt),
        };
      });
    },

    async listReports(cursor, requestedLimit) {
      const limit = pageLimit(requestedLimit);
      const collection = db.collection("proposalReports");
      const query = collection.orderBy("createdAt", "desc");
      const snapshot = await pagedQuery(collection, query, cursor, limit);
      return pageResult(snapshot, limit, (document) => {
        const data = document.data();
        return {
          id: document.id,
          proposalId: data.proposalId || "",
          slug: data.slug || "",
          reason: data.reason || "other",
          status: data.status || "open",
          createdAt: iso(data.createdAt),
        };
      });
    },

    async reviewReport(reportId) {
      const ref = db.collection("proposalReports").doc(reportId);
      const snapshot = await ref.get();
      if (!snapshot.exists) return false;
      await ref.update({ status: "reviewed", reviewedAt: FieldValue.serverTimestamp() });
      return true;
    },

    async reportedProposal(reportId) {
      const report = await db.collection("proposalReports").doc(reportId).get();
      if (!report.exists) return null;
      const proposalId = report.data().proposalId;
      if (typeof proposalId !== "string" || !proposalId) return null;
      const proposal = await db.collection("proposals").doc(proposalId).get();
      if (!proposal.exists) return null;
      const data = proposal.data();
      return {
        id: proposal.id,
        title: data.title || "",
        description: data.description || "",
        experienceType: data.experienceType || "romance",
        status: data.status || "unknown",
        ownerId: data.ownerId || "",
        senderName: data.senderName || "",
        recipientName: data.recipientName || "",
        relationshipType: data.relationshipType || "",
        proposalQuestion: data.proposalQuestion || "",
        introductionMessage: data.introductionMessage || "",
        pageHeading: data.pageHeading || "",
        pageBody: data.pageBody || "",
        yesButtonText: data.yesButtonText || "",
        noButtonText: data.noButtonText || "",
        congratulatoryHeading: data.congratulatoryHeading || "",
        congratulatoryMessage: data.congratulatoryMessage || "",
        signature: data.signature || "",
        memories: Array.isArray(data.memories) ? data.memories.map((memory) => ({
          title: memory?.title || "",
          date: memory?.date || "",
          description: memory?.description || "",
        })) : [],
        responseButtons: Array.isArray(data.responseButtons) ? data.responseButtons.map((button) => button?.label || "") : [],
      };
    },

    async unpublishReportedProposal(reportId) {
      return db.runTransaction(async (transaction) => {
        const reportRef = db.collection("proposalReports").doc(reportId);
        const report = await transaction.get(reportRef);
        if (!report.exists) return null;
        const proposalId = report.data().proposalId;
        if (typeof proposalId !== "string" || !proposalId) return null;
        const proposalRef = db.collection("proposals").doc(proposalId);
        const proposal = await transaction.get(proposalRef);
        if (!proposal.exists) return null;
        const data = proposal.data();
        const slug = typeof data.slug === "string" ? data.slug : "";
        const publicRef = slug ? db.collection("publicProposals").doc(slug) : null;
        const reservationRef = slug ? db.collection("slugReservations").doc(slug) : null;
        if (publicRef) await transaction.get(publicRef);
        if (reservationRef) await transaction.get(reservationRef);
        if (publicRef) transaction.delete(publicRef);
        if (reservationRef) transaction.delete(reservationRef);
        transaction.update(proposalRef, {
          status: "draft",
          slug: "",
          publishedAt: FieldValue.delete(),
          updatedAt: Date.now(),
        });
        transaction.update(reportRef, {
          status: "reviewed",
          adminAction: "unpublished",
          reviewedAt: FieldValue.serverTimestamp(),
        });
        return { proposalId, status: "draft" };
      });
    },

    async listSurpriseVendors() {
      const snapshot = await db.collection("surpriseVendors").orderBy("updatedAt", "desc").limit(100).get();
      return snapshot.docs.map(vendorFields);
    },

    async listPublicSurpriseVendors() {
      const snapshot = await db.collection("surpriseVendors").where("status", "==", "published").limit(100).get();
      return snapshot.docs
        .filter((document) => isPublicSurpriseVendor(document.data()))
        .map(vendorFields)
        .map(({ id, brandName, location, productsAndServices, phoneNumber, whatsappNumber, profileImage }) => ({
          id, brandName, location, productsAndServices, phoneNumber, whatsappNumber, profileImage,
        }));
    },

    async saveSurpriseVendor(vendor, adminUid) {
      const collection = db.collection("surpriseVendors");
      const document = vendor.id ? collection.doc(vendor.id) : collection.doc();
      const current = await document.get();
      const saved = {
        brandName: vendor.brandName,
        location: vendor.location,
        productsAndServices: vendor.productsAndServices,
        phoneNumber: vendor.phoneNumber,
        whatsappNumber: vendor.whatsappNumber,
        profileImage: vendor.profileImage,
        status: vendor.status,
        verified: vendor.verified,
        tested: vendor.tested,
        contractAgreed: vendor.contractAgreed,
        createdAt: current.exists ? current.data().createdAt : FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        createdBy: current.exists ? current.data().createdBy : adminUid,
        updatedBy: adminUid,
      };
      await document.set(saved);
      return vendorFields({ id: document.id, data: () => saved });
    },

    async deleteSurpriseVendor(vendorId) {
      const document = db.collection("surpriseVendors").doc(vendorId);
      const snapshot = await document.get();
      if (!snapshot.exists) return false;
      await document.delete();
      return true;
    },
  };
}
