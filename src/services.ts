import {
  createUserWithEmailAndPassword, GoogleAuthProvider, signInWithEmailAndPassword,
  signInWithPopup, signOut, updateProfile, type User,
} from "firebase/auth";
import {
  collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, runTransaction,
  deleteField, serverTimestamp, setDoc, where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions, isFirebaseConfigured } from "./firebase";
import { uploadMedia } from "./cloudinary";
import { requestPickupApi, requestPublicPickupApi } from "./pickupLineApi";
import type { ExperienceType, Proposal } from "./types";

export type BillingPlanId = "starter-experiences" | "starter-rizz-room" | "plus" | "pro";
export type SubscriptionRecord = {
  plan: "starter" | "plus" | "pro";
  starterAccess: "experiences" | "rizz-room" | "all";
  status: "active" | "expired";
  startedAt: { toDate(): Date; toMillis(): number };
  expiresAt: { toDate(): Date; toMillis(): number };
  paymentReference: string;
  additionalStarterPlan?: {
    plan: "starter";
    starterAccess: "experiences" | "rizz-room";
    status: "active";
    startedAt: { toDate(): Date; toMillis(): number };
    startsAt: { toDate(): Date; toMillis(): number };
    expiresAt: { toDate(): Date; toMillis(): number };
    paymentReference: string;
  };
  queuedPlan?: {
    plan: "starter" | "plus" | "pro";
    starterAccess: "experiences" | "rizz-room" | "all";
    startsAt: { toDate(): Date; toMillis(): number };
    expiresAt: { toDate(): Date; toMillis(): number };
    paymentReference: string;
  };
};

function needFirebase() {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error("Connect your Firebase project in the environment settings to use accounts and publishing.");
  }
}
export async function register(email: string, password: string, name: string, phoneNumber: string) {
  needFirebase();
  const phone = phoneNumber.trim();
  if (!phone || !/^\+?[0-9\s().-]{7,20}$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15) {
    throw new Error("Enter a valid phone number, including your country code.");
  }
  const credential = await createUserWithEmailAndPassword(auth!, email, password);
  await updateProfile(credential.user, { displayName: name });
  await setDoc(doc(db!, "users", credential.user.uid), {
    uid: credential.user.uid, displayName: name, email, phoneNumber: phone, createdAt: serverTimestamp(),
  }, { merge: true });
  void requestPickupApi("/api/notifications/welcome", {}).catch((reason) => {
    console.error("Could not send the welcome SMS:", reason);
  });
  return credential.user;
}
export async function login(email: string, password: string) {
  needFirebase();
  return (await signInWithEmailAndPassword(auth!, email, password)).user;
}
export async function googleLogin() {
  needFirebase();
  const result = await signInWithPopup(auth!, new GoogleAuthProvider());
  await setDoc(doc(db!, "users", result.user.uid), {
    uid: result.user.uid, displayName: result.user.displayName || "", email: result.user.email || "",
    photoURL: result.user.photoURL || "", updatedAt: serverTimestamp(),
  }, { merge: true });
  return result.user;
}
export async function logout() { if (auth) await signOut(auth); }
export async function fetchUserPhoneNumber(userId: string) {
  needFirebase();
  const profile = await getDoc(doc(db!, "users", userId));
  const phoneNumber = profile.data()?.phoneNumber;
  return typeof phoneNumber === "string" ? phoneNumber : "";
}
export async function saveUserProfile(user: User, displayName: string, phoneNumber = "") {
  needFirebase();
  await setDoc(doc(db!, "users", user.uid), {
    uid: user.uid, displayName, email: user.email || "", photoURL: user.photoURL || "",
    phoneNumber, updatedAt: Date.now(),
  }, { merge: true });
}
export async function fetchSubscription(userId: string): Promise<SubscriptionRecord | null> {
  needFirebase();
  if (auth!.currentUser?.uid !== userId) throw new Error("Sign in again to view your subscription.");
  const snapshot = await getDoc(doc(db!, "subscriptions", userId));
  return snapshot.exists() ? snapshot.data() as SubscriptionRecord : null;
}
export async function fetchSubscriptionUsage(userId: string) {
  needFirebase();
  if (auth!.currentUser?.uid !== userId) throw new Error("Sign in again to view your feature access.");
  const types: ExperienceType[] = ["romance", "apology", "birthday", "closure", "page"];
  const [experienceUses, rizzUse] = await Promise.all([
    Promise.all(types.map((type) => getDoc(doc(db!, "featureUsage", userId, "experiences", type)))),
    getDoc(doc(db!, "featureUsage", userId, "products", "rizz-room")),
  ]);
  return {
    usedExperienceTypes: types.filter((_, index) => experienceUses[index].exists()),
    experienceProposalIds: Object.fromEntries(types.flatMap((type, index) => {
      const proposalId = experienceUses[index].data()?.proposalId;
      return typeof proposalId === "string" ? [[type, proposalId]] : [];
    })) as Partial<Record<ExperienceType, string>>,
    usedRizzRoom: rizzUse.exists(),
  };
}
export async function fetchOwnedProposal(userId: string, proposalId: string) {
  needFirebase();
  if (auth!.currentUser?.uid !== userId) throw new Error("Sign in again to manage this experience.");
  const snapshot = await getDoc(doc(db!, "proposals", proposalId));
  if (!snapshot.exists() || snapshot.data().ownerId !== userId) return null;
  return snapshot.data() as Proposal;
}
export async function startPaystackCheckout(planId: BillingPlanId) {
  needFirebase();
  return requestPickupApi<{ authorizationUrl: string; reference: string }>(
    "/api/billing/checkout",
    { planId },
  );
}
export async function verifyPaystackPayment(reference: string) {
  needFirebase();
  return requestPickupApi<{ status: string; subscription: SubscriptionRecord | null }>(
    "/api/billing/verify",
    { reference },
  );
}
export async function signProposalUpload(proposalId: string, mediaKind: "image" | "gallery-image" | "music" | "voice" | "video", assetId?: string) {
  needFirebase();
  if (!functions) throw new Error("Secure media uploads are not configured yet.");
  const callable = httpsCallable<{ proposalId: string; mediaKind: typeof mediaKind; assetId?: string }, {
    cloudName: string; apiKey: string; uploadPreset: string; signature: string; timestamp: number;
    folder: string; publicId: string; resourceType: "image" | "video"; overwrite: boolean;
  }>(functions, "signProposalUpload");
  return (await callable({ proposalId, mediaKind, ...(assetId ? { assetId } : {}) })).data;
}
export async function saveProposal(proposal: Proposal, user: User, onDocumentId?: (id: string) => void) {
  needFirebase();
  const proposalRef = proposal.id ? doc(db!, "proposals", proposal.id) : doc(collection(db!, "proposals"));
  const id = proposalRef.id;
  onDocumentId?.(id);
  const proposalFields = Object.fromEntries(
    Object.entries(proposal).filter(([key, value]) => value !== undefined && (key !== "publishedAt" || typeof value === "number")),
  );
  const updatedAt = Math.max(Date.now(), (proposal.updatedAt || 0) + 1);
  const saved = {
    ...proposalFields, id, ownerId: user.uid, updatedAt, createdAt: proposal.createdAt || Date.now(),
    ...(typeof proposal.publishedAt === "number" ? { publishedAt: proposal.publishedAt } : {}),
  } as Proposal;
  if (saved.status === "draft" && !proposal.id) {
    if (auth!.currentUser?.uid !== user.uid) throw new Error("Sign in again to save this experience.");
    const experienceType = saved.experienceType || "romance";
    await runTransaction(db!, async (transaction) => {
      const [subscriptionSnapshot, useSnapshot] = await Promise.all([
        transaction.get(doc(db!, "subscriptions", user.uid)),
        transaction.get(doc(db!, "featureUsage", user.uid, "experiences", experienceType)),
      ]);
      const subscription = subscriptionSnapshot.data();
      const now = Date.now();
      const active = !!subscription && (
        typeof subscription.expiresAt?.toMillis === "function" && subscription.expiresAt.toMillis() > now
        || typeof subscription.additionalStarterPlan?.startsAt?.toMillis === "function"
          && subscription.additionalStarterPlan.startsAt.toMillis() <= now
          && typeof subscription.additionalStarterPlan.expiresAt?.toMillis === "function"
          && subscription.additionalStarterPlan.expiresAt.toMillis() > now
        || typeof subscription.queuedPlan?.startsAt?.toMillis === "function"
          && subscription.queuedPlan.startsAt.toMillis() <= now
          && typeof subscription.queuedPlan.expiresAt?.toMillis === "function"
          && subscription.queuedPlan.expiresAt.toMillis() > now
      );
      const hasExperiencesAccess = !!subscription && (
        typeof subscription.expiresAt?.toMillis === "function"
          && subscription.expiresAt.toMillis() > now
          && (subscription.plan === "plus" || subscription.plan === "pro"
            || subscription.plan === "starter" && subscription.starterAccess === "experiences")
        || typeof subscription.additionalStarterPlan?.startsAt?.toMillis === "function"
          && subscription.additionalStarterPlan.startsAt.toMillis() <= now
          && typeof subscription.additionalStarterPlan.expiresAt?.toMillis === "function"
          && subscription.additionalStarterPlan.expiresAt.toMillis() > now
          && subscription.additionalStarterPlan.plan === "starter"
          && subscription.additionalStarterPlan.starterAccess === "experiences"
        || typeof subscription.queuedPlan?.startsAt?.toMillis === "function"
          && subscription.queuedPlan.startsAt.toMillis() <= now
          && typeof subscription.queuedPlan.expiresAt?.toMillis === "function"
          && subscription.queuedPlan.expiresAt.toMillis() > now
          && (subscription.queuedPlan.plan === "plus" || subscription.queuedPlan.plan === "pro"
            || subscription.queuedPlan.plan === "starter" && subscription.queuedPlan.starterAccess === "experiences")
      );
      if (!hasExperiencesAccess && active) {
        throw new Error("Your current Starter plan does not include The Experiences. Choose another plan to create experiences.");
      }
      if (!hasExperiencesAccess && useSnapshot.exists()) {
        throw new Error("You’ve used your free experience for this category. Choose a plan to keep creating.");
      }
      if (!hasExperiencesAccess) {
        transaction.set(doc(db!, "featureUsage", user.uid, "experiences", experienceType), {
          proposalId: id, experienceType, usedAt: serverTimestamp(),
        });
      }
      transaction.set(proposalRef, saved);
    });
  } else if (saved.status === "draft") {
    await setDoc(proposalRef, saved, { merge: true });
  } else {
    await runTransaction(db!, async (transaction) => {
      const existing = await transaction.get(proposalRef);
      if (!existing.exists() || existing.data().ownerId !== user.uid) {
        throw new Error("You can only save your own experiences.");
      }
      if (existing.data().status !== saved.status || existing.data().slug !== saved.slug) {
        throw new Error("Publishing status changed. Reload the experience and try again.");
      }
      transaction.set(proposalRef, saved, { merge: true });
      transaction.set(doc(db!, "publicProposals", saved.slug), publicSnapshot(saved));
    });
  }
  return saved;
}
export async function fetchProposals(uid: string): Promise<Proposal[]> {
  needFirebase();
  if (auth!.currentUser?.uid !== uid) throw new Error("Sign in again to view your experiences.");
  const snapshot = await getDocs(query(collection(db!, "proposals"), where("ownerId", "==", uid), orderBy("updatedAt", "desc")));
  return snapshot.docs.map((item) => item.data() as Proposal);
}
export async function fetchPublicProposal(slug: string): Promise<Proposal | null> {
  needFirebase();
  const snapshot = await getDoc(doc(db!, "publicProposals", slug));
  const proposal = snapshot.exists() ? snapshot.data() as Proposal : null;
  if (!proposal || proposal.status !== "published") return null;
  void trackView(slug).catch((reason) => console.error("Could not record proposal visit:", reason));
  return proposal;
}
export async function publishProposal(proposalId: string, _slug: string) {
  needFirebase();
  const proposalRef = doc(db!, "proposals", proposalId);
  const publishedSlug = await runTransaction(db!, async (transaction) => {
    const proposalSnapshot = await transaction.get(proposalRef);
    if (!proposalSnapshot.exists() || proposalSnapshot.data().ownerId !== auth!.currentUser?.uid) {
      throw new Error("You can only publish your own experiences.");
    }
    const proposal = proposalSnapshot.data() as Proposal;
    let candidate = proposal.slug && /^[a-f0-9]{32}$/.test(proposal.slug)
      ? proposal.slug
      : crypto.randomUUID().replace(/-/g, "");
    let reservationRef = doc(db!, "slugReservations", candidate);
    let reservationSnapshot = await transaction.get(reservationRef);
    let publicRef = doc(db!, "publicProposals", candidate);
    let publicRecordSnapshot = await transaction.get(publicRef);
    for (let attempt = 0; (
      (reservationSnapshot.exists() && reservationSnapshot.data().proposalId !== proposalId)
      || (publicRecordSnapshot.exists() && publicRecordSnapshot.data().id !== proposalId)
    ) && attempt < 20; attempt += 1) {
      candidate = crypto.randomUUID().replace(/-/g, "");
      reservationRef = doc(db!, "slugReservations", candidate);
      reservationSnapshot = await transaction.get(reservationRef);
      publicRef = doc(db!, "publicProposals", candidate);
      publicRecordSnapshot = await transaction.get(publicRef);
    }
    if ((reservationSnapshot.exists() && reservationSnapshot.data().proposalId !== proposalId)
      || (publicRecordSnapshot.exists() && publicRecordSnapshot.data().id !== proposalId)) {
      throw new Error("We couldn’t find an available link name. Please try a different one.");
    }
    const updatedAt = Math.max(Date.now(), proposal.updatedAt + 1);
    const published = { ...proposal, slug: candidate, status: "published" as const, publishedAt: Date.now(), updatedAt };
    transaction.set(reservationRef, { proposalId, ownerId: auth!.currentUser!.uid });
    transaction.set(publicRef, publicSnapshot(published));
    transaction.set(proposalRef, published);
    return candidate;
  });
  return { data: { slug: publishedSlug } };
}
export async function unpublishProposal(proposalId: string) {
  needFirebase();
  const proposalRef = doc(db!, "proposals", proposalId);
  await runTransaction(db!, async (transaction) => {
    const snapshot = await transaction.get(proposalRef);
    if (!snapshot.exists() || snapshot.data().ownerId !== auth!.currentUser?.uid) {
      throw new Error("You can only manage your own experiences.");
    }
    const proposal = snapshot.data() as Proposal;
    if (proposal.slug) {
      transaction.delete(doc(db!, "publicProposals", proposal.slug));
      transaction.delete(doc(db!, "slugReservations", proposal.slug));
    }
    transaction.update(proposalRef, { status: "draft", slug: "", publishedAt: deleteField(), updatedAt: Date.now() });
  });
}
function publicSnapshot(proposal: Proposal) {
  return {
    id: proposal.id, title: proposal.title, recipientName: proposal.recipientName, senderName: proposal.senderName,
    ...(proposal.templateId ? {
      templateId: proposal.templateId, description: proposal.description || "",
      memories: proposal.memories || [], responseButtons: proposal.responseButtons || [],
      design: proposal.design || {
        palette: "Midnight", background: "#1B0F1A", accent: "#E8829B", text: "#F3DDB3",
        headingFont: "DM Serif Display", bodyFont: "Inter", decoration: "roses",
        decorationCount: 8, sections: ["episodes", "favourites", "message"], hiddenSections: [],
      },
      birthdayCandles: proposal.birthdayCandles === true,
    } : {}),
    relationshipType: proposal.relationshipType, experienceType: proposal.experienceType || "romance",
    photoAlt: proposal.photoAlt || "", photoFocusX: proposal.photoFocusX ?? 50,
    photoFocusY: proposal.photoFocusY ?? 50, mediaUrls: proposal.mediaUrls || [],
    suspenseMode: proposal.suspenseMode || "quick",
    proposalQuestion: proposal.proposalQuestion, proposalPrompts: proposal.proposalPrompts || [],
    introductionMessage: proposal.introductionMessage,
    pageHeading: proposal.pageHeading || "", pageBody: proposal.pageBody || "",
    yesButtonText: proposal.yesButtonText, noButtonText: proposal.noButtonText,
    congratulatoryHeading: proposal.congratulatoryHeading, congratulatoryMessage: proposal.congratulatoryMessage,
    signature: proposal.signature, themeId: proposal.themeId, slug: proposal.slug, status: "published",
    publishedAt: proposal.publishedAt || Date.now(), updatedAt: proposal.updatedAt, backgroundImage: proposal.backgroundImage || "",
    coupleImage: proposal.coupleImage || "", backgroundMusic: proposal.backgroundMusic || "",
    backgroundMusicUrl: proposal.backgroundMusicUrl || "",
    voiceRecordingUrl: proposal.voiceRecordingUrl || "", videoUrl: proposal.videoUrl || "", settings: proposal.settings,
  };
}

function visitorKey() {
  const key = "everafter-visitor";
  let value = localStorage.getItem(key);
  if (!value) {
    value = crypto.randomUUID();
    localStorage.setItem(key, value);
  }
  return value;
}
async function visitorHash() {
  const bytes = new TextEncoder().encode(visitorKey());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
export async function trackView(slug: string) {
  needFirebase();
  const publicSnapshotRef = doc(db!, "publicProposals", slug);
  const publicSnapshot = await getDoc(publicSnapshotRef);
  if (!publicSnapshot.exists() || publicSnapshot.data().status !== "published") return;
  const proposalId = publicSnapshot.data().id as string;
  const visitorId = await visitorHash();
  const visitorRef = doc(db!, "proposalVisitors", `${proposalId}_${visitorId}`);
  await runTransaction(db!, async (transaction) => {
    const visitor = await transaction.get(visitorRef);
    const now = Date.now();
    const previousVisit = visitor.data()?.lastViewedAt;
    if (visitor.exists() && typeof previousVisit?.toMillis === "function" && now - previousVisit.toMillis() < 30 * 60 * 1000) return;
    transaction.set(visitorRef, {
      proposalId, slug,
      createdAt: visitor.exists() ? visitor.data().createdAt : serverTimestamp(),
      lastViewedAt: serverTimestamp(),
      totalViews: Number(visitor.data()?.totalViews ?? (visitor.exists() ? 1 : 0)) + 1,
    });
  });
  void requestPublicPickupApi("/api/notifications/visit", { slug, visitorId }).catch((reason) => {
    console.error("Could not send the experience visit SMS:", reason);
  });
}
export async function recordYes(slug: string) {
  needFirebase();
  return recordResponse(slug, "yes");
}
export async function recordExperienceResponse(slug: string, responseType: string) {
  needFirebase();
  return recordResponse(slug, responseType);
}
export async function recordProposalReport(slug: string, reason: string) {
  needFirebase();
  if (!["unwanted", "harmful", "impersonation", "other"].includes(reason)) {
    throw new Error("Choose a reason before sending your report.");
  }
  const publicRef = doc(db!, "publicProposals", slug);
  const publicSnapshot = await getDoc(publicRef);
  if (!publicSnapshot.exists() || publicSnapshot.data().status !== "published") {
    throw new Error("This experience is no longer available.");
  }
  const reportRef = doc(collection(db!, "proposalReports"));
  await setDoc(reportRef, {
    proposalId: publicSnapshot.data().id,
    slug,
    reason,
    status: "open",
    createdAt: serverTimestamp(),
  });
}
async function recordResponse(slug: string, responseType: string) {
  const publicRef = doc(db!, "publicProposals", slug);
  const publicSnapshot = await getDoc(publicRef);
  if (!publicSnapshot.exists() || publicSnapshot.data().status !== "published") throw new Error("This experience is no longer available.");
  const proposal = publicSnapshot.data() as Proposal;
  const legacyAllowed: Record<string, string[]> = {
  romance: ["yes", "no"],
    apology: ["hear-you", "need-time", "talk"],
    closure: ["acknowledge", "talk", "need-time", "no-contact"],
  birthday: ["thank-you", "send-note"],
  };
  const allowed = proposal.responseButtons?.length
    ? proposal.responseButtons.map((button) => button.id)
    : legacyAllowed[proposal.experienceType || "romance"] || [];
  if (!allowed.includes(responseType)) {
    throw new Error("Choose a response available for this experience.");
  }
  const visitorId = await visitorHash();
  const responseRef = doc(db!, "proposalResponses", `${proposal.id}_${visitorId}`);
  const result = await runTransaction(db!, async (transaction) => {
    const existing = await transaction.get(responseRef);
    if (existing.exists()) return { recorded: false };
    transaction.set(responseRef, {
      proposalId: proposal.id, slug, responseType, visitorId, createdAt: serverTimestamp(),
    });
    return { recorded: true };
  });
  if (responseType === "yes") {
    void requestPublicPickupApi("/api/notifications/yes-response", { slug, visitorId }).catch((reason) => {
      console.error("Could not send the proposal response SMS:", reason);
    });
  }
  return result;
}
export async function fetchAnalytics(proposalId: string) {
  needFirebase();
  const [visitors, responses] = await Promise.all([
    getDocs(query(collection(db!, "proposalVisitors"), where("proposalId", "==", proposalId))),
    getDocs(query(collection(db!, "proposalResponses"), where("proposalId", "==", proposalId))),
  ]);
  const responsesByType = responses.docs.reduce<Record<string, number>>((counts, item) => {
    const type = item.data().responseType as string;
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});
  const millis = (value: unknown) => {
    if (typeof value === "number") return value;
    if (value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") return value.toMillis();
    return 0;
  };
  const lastViewedAt = Math.max(0, ...visitors.docs.map((item) => millis(item.data().lastViewedAt)));
  const lastResponseAt = Math.max(0, ...responses.docs.map((item) => millis(item.data().createdAt)));
  const responseItems = responses.docs.map((item) => ({
    proposalId: item.data().proposalId as string,
    responseType: item.data().responseType as string,
    createdAt: millis(item.data().createdAt),
  }));
  return {
    totalViews: visitors.docs.reduce((sum, item) => sum + Number(item.data().totalViews || 0), 0),
    uniqueViews: visitors.size,
    yesResponses: responsesByType.yes || 0,
    totalResponses: responses.size,
    responsesByType,
    responses: responseItems,
    lastViewedAt,
    lastResponseAt,
  };
}
export async function removeProposal(proposalId: string) {
  needFirebase();
  const proposalRef = doc(db!, "proposals", proposalId);
  const proposal = await getDoc(proposalRef);
  if (!proposal.exists() || proposal.data().ownerId !== auth!.currentUser?.uid) {
    throw new Error("You can only delete your own experiences.");
  }
  if (proposal.data().status === "published") await unpublishProposal(proposalId);
  const [responses, visitors] = await Promise.all([
    getDocs(query(collection(db!, "proposalResponses"), where("proposalId", "==", proposalId))),
    getDocs(query(collection(db!, "proposalVisitors"), where("proposalId", "==", proposalId))),
  ]);
  await Promise.all([...responses.docs, ...visitors.docs].map((item) => deleteDoc(item.ref)));
  await deleteDoc(doc(db!, "proposalAnalytics", proposalId));
  await deleteDoc(proposalRef);
}
async function uploadSignedProposalMedia(file: Blob, mediaKind: "image" | "gallery-image" | "music" | "voice" | "video", proposalId: string, assetId?: string) {
  const signed = await signProposalUpload(proposalId, mediaKind, assetId);
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", signed.apiKey);
  form.append("timestamp", String(signed.timestamp));
  form.append("signature", signed.signature);
  form.append("folder", signed.folder);
  form.append("public_id", signed.publicId);
  form.append("overwrite", String(signed.overwrite));
  form.append("upload_preset", signed.uploadPreset);
  let response: Response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/${signed.resourceType}/upload`, {
      method: "POST",
      body: form,
    });
  } catch {
    throw new Error("Could not reach Cloudinary. Check your connection and try the upload again.");
  }
  let result: { secure_url?: string; error?: { message?: string } };
  try {
    result = await response.json() as typeof result;
  } catch {
    throw new Error("Cloudinary returned an unreadable response. Please try the upload again.");
  }
  if (!response.ok) throw new Error(result.error?.message || `Cloudinary upload failed (${response.status}).`);
  if (!result.secure_url?.startsWith("https://")) throw new Error("Cloudinary did not return a secure media URL.");
  return result.secure_url;
}
async function optimizeProposalImage(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) throw new Error("Choose a JPEG, PNG or WebP image under 8 MB.");
  return new Promise<Blob>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      const context = canvas.getContext("2d");
      if (!context) { URL.revokeObjectURL(url); reject(new Error("Could not process this image.")); return; }
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url);
        if (blob) resolve(blob); else reject(new Error("Could not optimize this image."));
      }, "image/webp", 0.84);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read this image.")); };
    img.src = url;
  });
}
export async function uploadProposalImage(file: File, _userId: string, proposalId: string) {
  needFirebase();
  const image = await optimizeProposalImage(file);
  return uploadSignedProposalMedia(image, "image", proposalId);
}
export async function uploadProposalGalleryImage(file: File, _userId: string, proposalId: string) {
  needFirebase();
  const image = await optimizeProposalImage(file);
  return uploadSignedProposalMedia(image, "gallery-image", proposalId, crypto.randomUUID());
}
export async function uploadProposalMusic(file: File, _userId: string, proposalId: string) {
  if (!/^audio\/(mpeg|mp4|wav|x-wav|ogg)$/.test(file.type) || file.size > 15 * 1024 * 1024) throw new Error("Choose an MP3, M4A, WAV or OGG audio file under 15 MB.");
  return uploadSignedProposalMedia(file, "music", proposalId);
}
export async function uploadProposalVoice(recording: Blob, _userId: string, proposalId: string) {
  const contentType = recording.type.split(";")[0].toLowerCase();
  const extensions: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };
  if (!extensions[contentType] || recording.size === 0 || recording.size > 15 * 1024 * 1024) {
    throw new Error("Record a voice note in a supported audio format under 15 MB.");
  }
  return uploadSignedProposalMedia(recording, "voice", proposalId);
}
export async function uploadProposalVideo(file: File, _userId: string, proposalId: string) {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type) || file.size > 50 * 1024 * 1024) {
    throw new Error("Choose an MP4, WebM or MOV video under 50 MB.");
  }
  return uploadSignedProposalMedia(file, "video", proposalId);
}
export async function uploadChatAttachment(file: File, userId: string, proposalId: string) {
  if (file.type.startsWith("image/")) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) {
      throw new Error("Choose a JPEG, PNG or WebP image under 8 MB.");
    }
    return {
      type: "image" as const,
      url: await uploadMedia(file, "image", `chats/${proposalId}/${userId}`, `image-${crypto.randomUUID()}`),
    };
  }
  if (/^video\/(mp4|webm|quicktime)$/.test(file.type) && file.size <= 50 * 1024 * 1024) {
    return {
      type: "video" as const,
      url: await uploadMedia(file, "video", `chats/${proposalId}/${userId}`, `video-${crypto.randomUUID()}`),
    };
  }
  throw new Error("Choose a JPEG, PNG, WebP, MP4, WebM or MOV attachment within the size limit.");
}
export async function uploadChatVoice(recording: Blob, userId: string, proposalId: string) {
  const contentType = recording.type.split(";")[0].toLowerCase();
  const extensions: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };
  if (!extensions[contentType] || recording.size === 0 || recording.size >= 8 * 1024 * 1024) {
    throw new Error("Record a voice note in a supported audio format under 8 MB.");
  }
  return uploadMedia(recording, "video", `chats/${proposalId}/${userId}`, `voice-${crypto.randomUUID()}.${extensions[contentType]}`);
}
