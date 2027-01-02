import { createHash } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { onDocumentDeleted } from "firebase-functions/v2/firestore";
import { defineSecret, defineString } from "firebase-functions/params";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";

initializeApp();
const db = getFirestore();
const callableOptions = { region: "us-central1", enforceAppCheck: false };
const cloudinaryCloudName = defineString("CLOUDINARY_CLOUD_NAME");
const cloudinaryApiKey = defineString("CLOUDINARY_API_KEY");
const cloudinaryUploadPreset = defineString("CLOUDINARY_UPLOAD_PRESET");
const cloudinaryApiSecret = defineSecret("CLOUDINARY_API_SECRET");
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,7}$/;
function subscriptionIsActive(subscription: FirebaseFirestore.DocumentData | undefined, now = Date.now()) {
  if (!subscription) return false;
  if (subscription.expiresAt instanceof Timestamp && subscription.expiresAt.toMillis() > now) return true;
  const additionalStarterPlan = subscription.additionalStarterPlan;
  if (additionalStarterPlan?.startsAt instanceof Timestamp && additionalStarterPlan.startsAt.toMillis() <= now
    && additionalStarterPlan.expiresAt instanceof Timestamp && additionalStarterPlan.expiresAt.toMillis() > now) return true;
  const queuedPlan = subscription.queuedPlan;
  return queuedPlan?.startsAt instanceof Timestamp && queuedPlan.startsAt.toMillis() <= now
    && queuedPlan.expiresAt instanceof Timestamp && queuedPlan.expiresAt.toMillis() > now;
}

function hasExperiencesAccess(subscription: FirebaseFirestore.DocumentData | undefined, now = Date.now()) {
  if (!subscription || !subscriptionIsActive(subscription, now)) return false;
  const additionalStarterPlan = subscription.additionalStarterPlan;
  if (additionalStarterPlan?.plan === "starter" && additionalStarterPlan.starterAccess === "experiences"
    && additionalStarterPlan.startsAt instanceof Timestamp && additionalStarterPlan.startsAt.toMillis() <= now
    && additionalStarterPlan.expiresAt instanceof Timestamp && additionalStarterPlan.expiresAt.toMillis() > now) return true;
  const queuedPlan = subscription.queuedPlan;
  const effective = subscription.expiresAt instanceof Timestamp && subscription.expiresAt.toMillis() > now
    ? subscription
    : queuedPlan;
  return effective?.plan === "plus" || effective?.plan === "pro"
    || effective?.plan === "starter" && effective.starterAccess === "experiences";
}
const themeIds = [
  "deep-darkness", "photo-memories", "award-ceremony",
  "premiere", "favourite-track", "movie-poster", "golden-ticket", "breaking-news",
  "on-air", "the-story", "conversation", "the-match", "the-gallery", "our-route",
  "special-email", "achievement", "player-two", "big-question", "unlock-me",
  "pick-a-card", "your-future", "passport", "boarding-pass",
  "classic", "garden", "midnight", "minimal", "sunset", "champagne",
];

function proposalText(value: unknown, field: string, maximum: number): string {
  if (typeof value !== "string" || value.length > maximum) {
    throw new HttpsError("invalid-argument", `Check the ${field} and try saving again.`);
  }
  return value;
}

function proposalId(value: unknown): string {
  if (typeof value !== "string" || value.length > 150 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new HttpsError("invalid-argument", "Proposal not found.");
  }
  return value;
}

export const signProposalUpload = onCall({ ...callableOptions, secrets: [cloudinaryApiSecret] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to upload experience media.");
  const id = proposalId(request.data?.proposalId);
  const mediaKind = request.data?.mediaKind;
  if (!["image", "gallery-image", "music", "voice", "video"].includes(mediaKind)) {
    throw new HttpsError("invalid-argument", "Choose a supported experience media type.");
  }
  const galleryImage = mediaKind === "gallery-image";
  const assetId = request.data?.assetId;
  const galleryAssetId = typeof assetId === "string" ? assetId : "";
  if (galleryImage && !/^[A-Za-z0-9_-]{1,80}$/.test(galleryAssetId)) {
    throw new HttpsError("invalid-argument", "Choose a valid gallery image.");
  }
  const proposalSnapshot = await db.doc(`proposals/${id}`).get();
  const proposal = proposalSnapshot.data();
  if (!proposalSnapshot.exists || proposal?.ownerId !== request.auth.uid) {
    throw new HttpsError("permission-denied", "You can only upload media to your own experience.");
  }
  const [subscriptionSnapshot, useSnapshot] = await Promise.all([
    db.doc(`subscriptions/${request.auth.uid}`).get(),
    db.doc(`featureUsage/${request.auth.uid}/experiences/${proposal.experienceType ?? "romance"}`).get(),
  ]);
  if (!hasExperiencesAccess(subscriptionSnapshot.data())
    && (!useSnapshot.exists || useSnapshot.data()?.proposalId !== id)) {
    throw new HttpsError("permission-denied", "Your current plan does not include experience media uploads.");
  }
  const mediaField = galleryImage ? "mediaUrls" : {
    image: "backgroundImage",
    music: "backgroundMusic",
    voice: "voiceRecordingUrl",
    video: "videoUrl",
  }[mediaKind as "image" | "music" | "voice" | "video"];
  const hasAccess = hasExperiencesAccess(subscriptionSnapshot.data());
  if (galleryImage && Array.isArray(proposal.mediaUrls) && proposal.mediaUrls.length >= 6) {
    throw new HttpsError("resource-exhausted", "A proposal can have up to 6 gallery photos.");
  }
  if (!hasAccess && subscriptionIsActive(subscriptionSnapshot.data())) {
    throw new HttpsError("permission-denied", "Your current plan does not include experience media uploads.");
  }
  const freeGalleryImageUsed = galleryImage
    && (Boolean(proposal.backgroundImage) || (Array.isArray(proposal.mediaUrls) && proposal.mediaUrls.length > 0));
  if (!hasAccess && (freeGalleryImageUsed || (typeof proposal[mediaField] === "string" && proposal[mediaField]))) {
    throw new HttpsError("resource-exhausted", "Your free experience has already used this media slot.");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `users/${request.auth.uid}/proposals/${id}`;
  const publicId = galleryImage ? `proposal-${id}-gallery-${galleryAssetId}` : `proposal-${id}-${mediaKind}`;
  const parameters = {
    folder,
    overwrite: String(hasAccess),
    public_id: publicId,
    timestamp: String(timestamp),
    upload_preset: cloudinaryUploadPreset.value(),
  };
  const signatureString = Object.entries(parameters)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const signature = createHash("sha1").update(`${signatureString}${cloudinaryApiSecret.value()}`).digest("hex");
  return {
    cloudName: cloudinaryCloudName.value(),
    apiKey: cloudinaryApiKey.value(),
    uploadPreset: cloudinaryUploadPreset.value(),
    signature,
    timestamp,
    folder,
    publicId,
    overwrite: hasAccess,
    resourceType: mediaKind === "image" ? "image" : "video",
  };
});

export const saveProposal = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to save this experience.");
  const proposal = request.data?.proposal;
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) {
    throw new HttpsError("invalid-argument", "The experience could not be saved.");
  }

  const id = proposalId(proposal.id);
  if (proposal.ownerId !== request.auth.uid) {
    throw new HttpsError("permission-denied", "You can only save your own experiences.");
  }
  const proposalRef = db.doc(`proposals/${id}`);
  const existing = await proposalRef.get();
  const current = existing.data();
  if (current && current.ownerId !== request.auth.uid) {
    throw new HttpsError("permission-denied", "You can only save your own experiences.");
  }

  const experienceType = proposal.experienceType ?? "romance";
  if (!["romance", "apology", "birthday", "closure", "page"].includes(experienceType)) {
    throw new HttpsError("invalid-argument", "Choose a valid experience type.");
  }
  if (typeof proposal.themeId !== "string" || !themeIds.includes(proposal.themeId)) {
    throw new HttpsError("invalid-argument", "Choose one of the available themes.");
  }
  const status = proposal.status;
  const slug = proposal.slug;
  if (existing.exists) {
    if (status !== current?.status || slug !== current?.slug || proposal.publishedAt !== current?.publishedAt) {
      throw new HttpsError("failed-precondition", "Publishing details can only be changed through the publish controls.");
    }
  } else if (status !== "draft" || slug !== "") {
    throw new HttpsError("failed-precondition", "A new experience must be saved as a draft first.");
  }
  if (status !== "draft" && status !== "published") {
    throw new HttpsError("invalid-argument", "Choose a valid experience status.");
  }
  if (typeof slug !== "string" || (slug !== "" && !slugPattern.test(slug))) {
    throw new HttpsError("invalid-argument", "Choose a valid link name.");
  }

  const settings = proposal.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new HttpsError("invalid-argument", "Experience settings are incomplete.");
  }
  const now = Date.now();
  const saved = {
    id,
    ownerId: request.auth.uid,
    experienceType,
    title: proposalText(proposal.title, "title", 80),
    recipientName: proposalText(proposal.recipientName, "recipient’s name", 70),
    senderName: proposalText(proposal.senderName, "your name", 70),
    relationshipType: proposalText(proposal.relationshipType, "relationship type", 140),
    proposalQuestion: proposalText(proposal.proposalQuestion, "question", 140),
    introductionMessage: proposalText(proposal.introductionMessage, "introduction", 240),
    pageHeading: proposalText(proposal.pageHeading ?? "", "page heading", 100),
    pageBody: proposalText(proposal.pageBody ?? "", "page text", 6000),
    yesButtonText: proposalText(proposal.yesButtonText, "yes button", 50),
    noButtonText: proposalText(proposal.noButtonText, "no button", 50),
    congratulatoryHeading: proposalText(proposal.congratulatoryHeading, "celebration heading", 70),
    congratulatoryMessage: proposalText(proposal.congratulatoryMessage, "celebration message", 400),
    signature: proposalText(proposal.signature, "sign-off", 70),
    themeId: proposal.themeId,
    slug,
    status,
    createdAt: current?.createdAt ?? (typeof proposal.createdAt === "number" ? proposal.createdAt : now),
    updatedAt: now,
    ...(typeof proposal.publishedAt === "number" ? { publishedAt: proposal.publishedAt } : {}),
    backgroundImage: publicUrl(proposal.backgroundImage, "background image"),
    coupleImage: publicUrl(proposal.coupleImage, "couple image"),
    backgroundMusic: publicUrl(proposal.backgroundMusic, "background music"),
    voiceRecordingUrl: publicUrl(proposal.voiceRecordingUrl, "voice recording"),
    videoUrl: publicUrl(proposal.videoUrl, "video"),
    settings: {
      movingNo: settings.movingNo === true,
      playfulMessages: settings.playfulMessages === true,
      confetti: settings.confetti === true,
      floatingHearts: settings.floatingHearts === true,
      musicAfterYes: settings.musicAfterYes === true,
    },
  };
  await db.runTransaction(async (transaction) => {
    const usageRef = db.doc(`featureUsage/${request.auth!.uid}/experiences/${experienceType}`);
    const [latestSnapshot, subscriptionSnapshot, usageSnapshot] = await Promise.all([
      transaction.get(proposalRef),
      transaction.get(db.doc(`subscriptions/${request.auth!.uid}`)),
      transaction.get(usageRef),
    ]);
    const latest = latestSnapshot.data();
    if (latest && latest.ownerId !== request.auth!.uid) {
      throw new HttpsError("permission-denied", "You can only save your own experiences.");
    }
    const hasAccess = hasExperiencesAccess(subscriptionSnapshot.data());
    if (!hasAccess && subscriptionIsActive(subscriptionSnapshot.data())) {
      throw new HttpsError("permission-denied", "Your current plan does not include The Experiences.");
    }
    if (!latest && !hasAccess) {
      if (usageSnapshot.exists) {
        throw new HttpsError("resource-exhausted", "Your free use for this experience category has been used.");
      }
      transaction.create(usageRef, {
        proposalId: id,
        experienceType,
        usedAt: Timestamp.now(),
      });
    } else if (latest && !hasAccess
      && (latest.experienceType !== experienceType || !usageSnapshot.exists || usageSnapshot.data()?.proposalId !== id)) {
      throw new HttpsError("permission-denied", "Subscribe to manage this experience.");
    }
    transaction.set(proposalRef, saved, { merge: true });
  });
  return saved;
});

export const saveUserProfile = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to update your account.");
  const displayName = proposalText(request.data?.displayName, "name", 80);
  const photoURL = publicUrl(request.data?.photoURL, "profile photo");
  await db.doc(`users/${request.auth.uid}`).set({
    uid: request.auth.uid,
    displayName,
    email: typeof request.auth.token.email === "string" ? request.auth.token.email : "",
    photoURL,
    updatedAt: Date.now(),
  }, { merge: true });
  return { ok: true };
});

export const fetchProposals = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to view your experiences.");
  const snapshot = await db.collection("proposals")
    .where("ownerId", "==", request.auth.uid)
    .orderBy("updatedAt", "desc")
    .get();
  return snapshot.docs.map((item) => item.data());
});

export const fetchPublicProposal = onCall(callableOptions, async (request) => {
  const slug = requireSlug(request.data?.slug);
  const snapshot = await db.doc(`publicProposals/${slug}`).get();
  if (!snapshot.exists || snapshot.data()?.status !== "published") return null;
  return snapshot.data();
});

export const fetchProposalAnalytics = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to view analytics.");
  const id = proposalId(request.data?.proposalId);
  const proposal = await db.doc(`proposals/${id}`).get();
  if (!proposal.exists || proposal.data()?.ownerId !== request.auth.uid) {
    throw new HttpsError("permission-denied", "You can only view analytics for your own experiences.");
  }
  const experienceType = proposal.data()?.experienceType ?? "romance";
  const [subscription, freeUse] = await Promise.all([
    db.doc(`subscriptions/${request.auth.uid}`).get(),
    db.doc(`featureUsage/${request.auth.uid}/experiences/${experienceType}`).get(),
  ]);
  if (!hasExperiencesAccess(subscription.data())
    && (subscriptionIsActive(subscription.data())
      || !freeUse.exists || freeUse.data()?.proposalId !== id)) {
    throw new HttpsError("permission-denied", "Subscribe to view these experience analytics.");
  }
  const analytics = await db.doc(`proposalAnalytics/${id}`).get();
  return analytics.exists ? analytics.data() : {};
});

export const deleteProposal = onCall(callableOptions, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to delete this experience.");
  const id = proposalId(request.data?.proposalId);
  const proposalRef = db.doc(`proposals/${id}`);
  await db.runTransaction(async (transaction) => {
    const proposal = await transaction.get(proposalRef);
    if (!proposal.exists || proposal.data()?.ownerId !== request.auth!.uid) {
      throw new HttpsError("permission-denied", "You can only delete your own experiences.");
    }
    const slug = proposal.data()?.slug;
    if (typeof slug === "string" && slug) {
      const reservationRef = db.doc(`slugReservations/${slug}`);
      const reservation = await transaction.get(reservationRef);
      if (reservation.exists && reservation.data()?.proposalId === id) transaction.delete(reservationRef);
      transaction.delete(db.doc(`publicProposals/${slug}`));
    }
    transaction.delete(proposalRef);
  });
  return { deleted: true };
});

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
    const experienceType = data.experienceType ?? "romance";
    const usageRef = db.doc(`featureUsage/${request.auth!.uid}/experiences/${experienceType}`);
    const [subscriptionSnapshot, usageSnapshot] = await Promise.all([
      transaction.get(db.doc(`subscriptions/${request.auth!.uid}`)),
      transaction.get(usageRef),
    ]);
    const hasAccess = hasExperiencesAccess(subscriptionSnapshot.data());
    if (!hasAccess && (subscriptionIsActive(subscriptionSnapshot.data())
      || !usageSnapshot.exists || usageSnapshot.data()?.proposalId !== proposalId)) {
      throw new HttpsError("permission-denied", "Subscribe to publish this experience.");
    }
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
    const normalizedExperienceType = data.experienceType === "apology" || data.experienceType === "birthday" || data.experienceType === "closure" || data.experienceType === "page" ? data.experienceType : "romance";
    const pageHeading = publicText(data.pageHeading ?? "", "page heading", 100, normalizedExperienceType === "page");
    const pageBody = publicText(data.pageBody ?? "", "page text", 6000, normalizedExperienceType === "page");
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
      experienceType: normalizedExperienceType,
      proposalQuestion,
      introductionMessage,
      pageHeading,
      pageBody,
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
      voiceRecordingUrl: publicUrl(data.voiceRecordingUrl, "voice recording"),
      videoUrl: publicUrl(data.videoUrl, "video"),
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
      yesResponses: FieldValue.increment(1), totalResponses: FieldValue.increment(1), lastResponseAt: createdAt,
    }, { merge: true });
    return true;
  });
  return { recorded };
});

export const recordExperienceResponse = onCall(callableOptions, async (request) => {
 const slug = requireSlug(request.data.slug);
 const visitorId = visitorHash(request.data.visitorId);
 const responseType = request.data.responseType;
 const publicRef = db.doc(`publicProposals/${slug}`);
 const proposalSnap = await publicRef.get();
 if (!proposalSnap.exists || proposalSnap.data()?.status !== "published") throw new HttpsError("not-found", "This experience is no longer available.");
 const data = proposalSnap.data()!;
 const type = data.experienceType === "apology" || data.experienceType === "closure" ? data.experienceType : "romance";
 const allowedResponses: Record<string, string[]> = {
   apology: ["hear-you", "need-time", "talk"],
   closure: ["acknowledge", "talk", "need-time", "no-contact"],
 };
 if (!allowedResponses[type]?.includes(responseType)) throw new HttpsError("invalid-argument", "Choose a response available for this experience.");
 const proposalId = data.id as string;
 const responseRef = db.doc(`proposalResponses/${proposalId}_${visitorId}`);
 const analyticsRef = db.doc(`proposalAnalytics/${proposalId}`);
 const createdAt = Date.now();
 const recorded = await db.runTransaction(async (transaction) => {
   const response = await transaction.get(responseRef);
   if (response.exists) return false;
   transaction.create(responseRef, { proposalId, responseType, createdAt });
   transaction.set(analyticsRef, {
     totalResponses: FieldValue.increment(1),
     responsesByType: { [responseType]: FieldValue.increment(1) },
     lastResponseAt: createdAt,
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
