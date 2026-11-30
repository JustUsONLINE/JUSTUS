import { createHash } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onDocumentDeleted } from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();
const db = getFirestore();
const callableOptions = { region: "us-central1", enforceAppCheck: true };
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,7}$/;

function visitorHash(value: unknown) {
  if (typeof value !== "string" || value.length < 10 || value.length > 100) {
    throw new HttpsError("invalid-argument", "A valid visitor token is required.");
  }
  return createHash("sha256").update(value).digest("hex").slice(0, 40);
}
function requireSlug(value: unknown): string {
  if (typeof value !== "string" || value.length < 3 || value.length > 60 || !slugPattern.test(value)) {
    throw new HttpsError("invalid-argument", "Choose a valid link name using letters, numbers and hyphens.");
  }
  return value;
}
function publicText(value: unknown, field: string, maximum: number, required = false): string {
  if (typeof value !== "string" || value.length > maximum || (required && !value.trim())) {
    throw new HttpsError("failed-precondition", `Check the ${field} and try publishing again.`);
  }
  return value;
}
function publicUrl(value: unknown, field: string): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || value.length > 2048) throw new HttpsError("failed-precondition", `The ${field} could not be published.`);
  try {
    if (new URL(value).protocol !== "https:") throw new Error("invalid protocol");
  } catch {
    throw new HttpsError("failed-precondition", `The ${field} must be a secure HTTPS link.`);
  }
  return value;
}

export const publishProposal = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to publish a proposal.");
  const { proposalId } = request.data as { proposalId?: unknown };
  if (typeof proposalId !== "string" || proposalId.length > 150 || proposalId.includes("/")) throw new HttpsError("invalid-argument", "Proposal not found.");
  const proposalRef = db.doc(`proposals/${proposalId}`);
  const slug = requireSlug(request.data.slug);
  let publishedSlug = slug;
  await db.runTransaction(async (transaction) => {
    const current = await transaction.get(proposalRef);
    if (!current.exists || current.data()?.ownerId !== request.auth!.uid) throw new HttpsError("permission-denied", "You can only publish your own proposals.");
    const data = current.data()!;
    const title = publicText(data.title, "title", 80, true);
    const recipientName = publicText(data.recipientName, "recipient’s name", 70, true);
    const senderName = publicText(data.senderName, "your name", 70, true);
    const proposalQuestion = publicText(data.proposalQuestion, "question", 140, true);
    const introductionMessage = publicText(data.introductionMessage, "introduction", 240);
    const yesButtonText = publicText(data.yesButtonText, "yes button", 50);
    const noButtonText = publicText(data.noButtonText, "no button", 50);
    const congratulatoryHeading = publicText(data.congratulatoryHeading, "celebration heading", 70);
    const congratulatoryMessage = publicText(data.congratulatoryMessage, "celebration message", 400);
    const signature = publicText(data.signature, "sign-off", 70);
    const relationshipType = publicText(data.relationshipType, "relationship type", 140);
    const themeIds = ["classic", "garden", "midnight", "minimal", "sunset", "champagne"];
    if (typeof data.themeId !== "string" || !themeIds.includes(data.themeId)) throw new HttpsError("failed-precondition", "Choose one of the available themes.");
    let reservationRef = db.doc(`slugReservations/${publishedSlug}`);
    let reservation = await transaction.get(reservationRef);
    for (let suffix = 2; reservation.exists && reservation.data()?.proposalId !== proposalId && suffix <= 20; suffix += 1) {
      const base = slug.split("-").length >= 8 ? slug.split("-").slice(0, 7).join("-") : slug;
      publishedSlug = `${base.slice(0, Math.max(3, 57 - String(suffix).length))}-${suffix}`;
      reservationRef = db.doc(`slugReservations/${publishedSlug}`);
      reservation = await transaction.get(reservationRef);
    }
    if (reservation.exists && reservation.data()?.proposalId !== proposalId) {
      throw new HttpsError("resource-exhausted", "We couldn’t find an available link name. Please try a different one.");
    }
    const publicRef = db.doc(`publicProposals/${publishedSlug}`);
    if (data.slug && data.slug !== slug) {
      const oldReservation = db.doc(`slugReservations/${data.slug}`);
      const old = await transaction.get(oldReservation);
      if (old.exists && old.data()?.proposalId === proposalId) {
        transaction.delete(oldReservation);
        transaction.delete(db.doc(`publicProposals/${data.slug}`));
      }
    }
    const visible = {
      id: proposalId,
      title,
      recipientName,
      senderName,
      relationshipType,
      proposalQuestion,
      introductionMessage,
      yesButtonText,
      noButtonText,
      congratulatoryHeading,
      congratulatoryMessage,
      signature,
      themeId: data.themeId,
      slug: publishedSlug,
      status: "published",
      publishedAt: Date.now(),
      backgroundImage: publicUrl(data.backgroundImage, "background image"),
      coupleImage: publicUrl(data.coupleImage, "couple image"),
      backgroundMusic: publicUrl(data.backgroundMusic, "background music"),
      settings: {
        movingNo: data.settings?.movingNo === true,
        playfulMessages: data.settings?.playfulMessages === true,
        confetti: data.settings?.confetti === true,
        floatingHearts: data.settings?.floatingHearts === true,
        musicAfterYes: data.settings?.musicAfterYes === true,
      },
    };
    transaction.set(reservationRef, { proposalId, ownerId: request.auth!.uid });
    transaction.set(publicRef, visible);
    transaction.update(proposalRef, { slug: publishedSlug, status: "published", publishedAt: Date.now(), updatedAt: Date.now() });
  });
  return { slug: publishedSlug };
});

export const unpublishProposal = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to manage this proposal.");
  const { proposalId } = request.data as { proposalId?: unknown };
  if (typeof proposalId !== "string" || proposalId.length > 150 || proposalId.includes("/")) throw new HttpsError("invalid-argument", "Proposal not found.");
  const proposalRef = db.doc(`proposals/${proposalId}`);
  const proposal = await proposalRef.get();
  if (!proposal.exists || proposal.data()?.ownerId !== request.auth.uid) throw new HttpsError("permission-denied", "You can only manage your own proposals.");
  const slug = proposal.data()?.slug;
  if (typeof slug === "string" && slug) {
    await db.runTransaction(async (transaction) => {
      const reservationRef = db.doc(`slugReservations/${slug}`);
      const reservation = await transaction.get(reservationRef);
      if (reservation.exists && reservation.data()?.proposalId === proposalId) transaction.delete(reservationRef);
      transaction.delete(db.doc(`publicProposals/${slug}`));
      transaction.update(proposalRef, { status: "draft", updatedAt: Date.now() });
    });
  } else {
    await proposalRef.update({ status: "draft", updatedAt: Date.now() });
  }
  return { status: "draft" };
});

export const trackProposalView = onCall(callableOptions, async (request) => {
  const slug = requireSlug(request.data.slug);
  const visitorId = visitorHash(request.data.visitorId);
  const publicRef = db.doc(`publicProposals/${slug}`);
  const proposalSnap = await publicRef.get();
  if (!proposalSnap.exists || proposalSnap.data()?.status !== "published") throw new HttpsError("not-found", "This proposal is no longer available.");
  const proposalId = proposalSnap.data()!.id as string;
  const analyticsRef = db.doc(`proposalAnalytics/${proposalId}`);
  const visitorRef = db.doc(`proposalVisitors/${proposalId}_${visitorId}`);
  const now = Date.now();
  await db.runTransaction(async (transaction) => {
    const visitor = await transaction.get(visitorRef);
    const shouldCountVisit = !visitor.exists || now - Number(visitor.data()?.lastViewedAt || 0) >= 30 * 60 * 1000;
    if (!shouldCountVisit) return;
    transaction.set(visitorRef, { proposalId, createdAt: visitor.data()?.createdAt || now, lastViewedAt: now }, { merge: true });
    if (!visitor.exists) transaction.set(analyticsRef, { uniqueViews: FieldValue.increment(1) }, { merge: true });
    transaction.set(analyticsRef, { totalViews: FieldValue.increment(1), lastViewedAt: now }, { merge: true });
  });
  return { ok: true };
});

export const recordYesResponse = onCall(callableOptions, async (request) => {
  const slug = requireSlug(request.data.slug);
  const visitorId = visitorHash(request.data.visitorId);
  const publicRef = db.doc(`publicProposals/${slug}`);
  const proposalSnap = await publicRef.get();
  if (!proposalSnap.exists || proposalSnap.data()?.status !== "published") throw new HttpsError("not-found", "This proposal is no longer available.");
  const proposalId = proposalSnap.data()!.id as string;
  const responseRef = db.doc(`proposalResponses/${proposalId}_${visitorId}`);
  const analyticsRef = db.doc(`proposalAnalytics/${proposalId}`);
  const createdAt = Date.now();
  const recorded = await db.runTransaction(async (transaction) => {
    const response = await transaction.get(responseRef);
    if (response.exists) return false;
    transaction.create(responseRef, { proposalId, responseType: "yes", createdAt });
    transaction.set(analyticsRef, {
      yesResponses: FieldValue.increment(1), lastResponseAt: createdAt,
    }, { merge: true });
    return true;
  });
  return { recorded };
});

export const getAdminOverview = onCall(callableOptions, async (request) => {
  if (!request.auth?.token.admin) throw new HttpsError("permission-denied", "Administrator access required.");
  const [users, proposals, published] = await Promise.all([
    db.collection("users").count().get(),
    db.collection("proposals").count().get(),
    db.collection("proposals").where("status", "==", "published").count().get(),
  ]);
  return { users: users.data().count, proposals: proposals.data().count, published: published.data().count };
});

export const cleanDeletedProposal = onDocumentDeleted("proposals/{proposalId}", async (event) => {
  const proposalId = event.params.proposalId as string;
  const ownerId = event.data?.data()?.ownerId;
  if (typeof ownerId === "string") {
    await getStorage().bucket().deleteFiles({ prefix: `users/${ownerId}/proposals/${proposalId}/` });
  }
  for (const collectionName of ["proposalResponses", "proposalVisitors"]) {
    let remaining = await db.collection(collectionName).where("proposalId", "==", proposalId).limit(400).get();
    while (!remaining.empty) {
      const batch = db.batch();
      remaining.docs.forEach((snapshot) => batch.delete(snapshot.ref));
      await batch.commit();
      remaining = await db.collection(collectionName).where("proposalId", "==", proposalId).limit(400).get();
    }
  }
  await db.doc(`proposalAnalytics/${proposalId}`).delete();
});
