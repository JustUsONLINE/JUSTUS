import {
  createUserWithEmailAndPassword, GoogleAuthProvider, signInWithEmailAndPassword,
  signInWithPopup, signOut, updateProfile, type User,
} from "firebase/auth";
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc,
  updateDoc, where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, db, functions, storage, isFirebaseConfigured } from "./firebase";
import type { Proposal } from "./types";

function needFirebase() {
  if (!isFirebaseConfigured || !auth || !db || !functions || !storage) {
    throw new Error("Connect your Firebase project in the environment settings to use accounts and publishing.");
  }
}
export async function register(email: string, password: string, name: string) {
  needFirebase();
  const credential = await createUserWithEmailAndPassword(auth!, email, password);
  await updateProfile(credential.user, { displayName: name });
  await setDoc(doc(db!, "users", credential.user.uid), { uid: credential.user.uid, displayName: name, email, createdAt: serverTimestamp() });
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
    uid: result.user.uid, displayName: result.user.displayName, email: result.user.email, photoURL: result.user.photoURL, updatedAt: serverTimestamp(),
  }, { merge: true });
  return result.user;
}
export async function logout() { if (auth) await signOut(auth); }
export async function saveProposal(proposal: Proposal, user: User) {
  needFirebase();
  const payload = { ...proposal, ownerId: user.uid, updatedAt: Date.now() };
  if (proposal.id) await updateDoc(doc(db!, "proposals", proposal.id), payload);
  else {
    const created = await addDoc(collection(db!, "proposals"), { ...payload, createdAt: Date.now() });
    payload.id = created.id;
    await updateDoc(created, { id: created.id });
  }
  return payload;
}
export async function fetchProposals(uid: string): Promise<Proposal[]> {
  needFirebase();
  const q = query(collection(db!, "proposals"), where("ownerId", "==", uid), orderBy("updatedAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((item) => item.data() as Proposal);
}
export async function fetchPublicProposal(slug: string): Promise<Proposal | null> {
  needFirebase();
  const snapshot = await getDoc(doc(db!, "publicProposals", slug));
  if (!snapshot.exists() || snapshot.data().status !== "published") return null;
  const proposal = snapshot.data() as Proposal;
  void trackView(slug).catch((reason) => console.error("Could not record proposal visit:", reason));
  return proposal;
}
export async function publishProposal(proposalId: string, slug: string) {
  needFirebase();
  return httpsCallable(functions!, "publishProposal")({ proposalId, slug });
}
export async function unpublishProposal(proposalId: string) {
  needFirebase();
  return httpsCallable(functions!, "unpublishProposal")({ proposalId });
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
export async function trackView(slug: string) {
  if (!functions) return;
  await httpsCallable(functions, "trackProposalView")({ slug, visitorId: visitorKey() });
}
export async function recordYes(slug: string) {
  needFirebase();
  return httpsCallable(functions!, "recordYesResponse")({ slug, visitorId: visitorKey() });
}
export async function fetchAnalytics(proposalId: string) {
  needFirebase();
  const result = await getDoc(doc(db!, "proposalAnalytics", proposalId));
  const data = result.exists() ? result.data() : {};
  return {
    totalViews: Number(data.totalViews || 0),
    uniqueViews: Number(data.uniqueViews || 0),
    yesResponses: Number(data.yesResponses || 0),
    lastViewedAt: Number(data.lastViewedAt || 0),
    lastResponseAt: Number(data.lastResponseAt || 0),
  };
}
export async function removeProposal(proposalId: string) {
  needFirebase();
  await httpsCallable(functions!, "unpublishProposal")({ proposalId });
  await deleteDoc(doc(db!, "proposals", proposalId));
}
export async function uploadProposalImage(file: File, userId: string, proposalId: string) {
  needFirebase();
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) throw new Error("Choose a JPEG, PNG or WebP image under 8 MB.");
  const image = await new Promise<Blob>((resolve, reject) => {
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
  const uploaded = await uploadBytes(ref(storage!, `users/${userId}/proposals/${proposalId}/${crypto.randomUUID()}.webp`), image, { contentType: "image/webp" });
  return getDownloadURL(uploaded.ref);
}
export async function uploadProposalMusic(file: File, userId: string, proposalId: string) {
  needFirebase();
  if (!/^audio\/(mpeg|mp4|wav|x-wav|ogg)$/.test(file.type) || file.size > 15 * 1024 * 1024) throw new Error("Choose an MP3, M4A, WAV or OGG audio file under 15 MB.");
  const extensions: Record<string, string> = { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/ogg": "ogg" };
  const uploaded = await uploadBytes(ref(storage!, `users/${userId}/proposals/${proposalId}/${crypto.randomUUID()}.${extensions[file.type]}`), file, { contentType: file.type });
  return getDownloadURL(uploaded.ref);
}
