import "dotenv/config";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { createApp } from "./app.js";
import { createFirestoreAccessStore } from "./accessStore.js";
import { createAdminStore } from "./adminStore.js";
import { createGeminiClient } from "./gemini.js";
import { createFirestoreLineHistoryStore } from "./lineHistoryStore.js";
import { createFirestoreLineLibraryStore } from "./lineLibraryStore.js";
import { createPaystackBillingService } from "./payments.js";
import { createSmsService } from "./sms.js";
import { createFirestoreUsageStore } from "./usageStore.js";

const required = ["FIREBASE_SERVICE_ACCOUNT_BASE64", "FRONTEND_ORIGINS"];
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length) throw new Error(`Missing required server configuration: ${missing.join(", ")}`);

const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || "";
const geminiModel = process.env.GEMINI_MODEL?.trim() || "";
if (Boolean(geminiApiKey) !== Boolean(geminiModel)) {
  throw new Error("Set both GEMINI_API_KEY and GEMINI_MODEL to enable AI follow-up replies, or leave both empty.");
}
const dailyFollowUpLimit = Number.parseInt(process.env.DAILY_FOLLOW_UP_LIMIT || "5", 10);
if (!Number.isSafeInteger(dailyFollowUpLimit) || dailyFollowUpLimit < 1 || dailyFollowUpLimit > 100) {
  throw new Error("DAILY_FOLLOW_UP_LIMIT must be an integer between 1 and 100.");
}

const allowedOrigins = new Set(process.env.FRONTEND_ORIGINS.split(",").map((value) => value.trim()).filter(Boolean));
if (!allowedOrigins.size || [...allowedOrigins].some((origin) => {
  try {
    return new URL(origin).origin !== origin;
  } catch {
    return true;
  }
})) {
  throw new Error("FRONTEND_ORIGINS must contain comma-separated origins without paths.");
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, "base64").toString("utf8"));
} catch {
  throw new Error("FIREBASE_SERVICE_ACCOUNT_BASE64 must be a base64-encoded Firebase service-account JSON file.");
}
if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
  throw new Error("The Firebase service-account JSON is missing required credential fields.");
}

const adminApp = getApps()[0] || initializeApp({ credential: cert(serviceAccount) });
const geminiClient = geminiApiKey
  ? createGeminiClient({ apiKey: geminiApiKey })
  : {
    async generateContent() {
      const error = new Error("AI follow-up replies are not configured on the server.");
      error.code = "GEMINI_NOT_CONFIGURED";
      throw error;
    },
  };
const db = getFirestore(adminApp);
const lineHistoryStore = createFirestoreLineHistoryStore(db, FieldValue);
const lineLibraryStore = createFirestoreLineLibraryStore(db, FieldValue, lineHistoryStore);
const smsService = createSmsService({
  db,
  apiKey: process.env.MNOTIFY_API_KEY || "",
  senderId: process.env.MNOTIFY_SENDER_ID || "",
});
if (!process.env.MNOTIFY_API_KEY?.trim() || !process.env.MNOTIFY_SENDER_ID?.trim()) {
  console.warn("MNOTIFY_API_KEY and MNOTIFY_SENDER_ID are not both configured; SMS notifications are disabled.");
}
const adminEmails = new Set((process.env.ADMIN_EMAILS || "").split(",").map((email) => email.trim().toLocaleLowerCase("en")).filter(Boolean));
if (!adminEmails.size) console.warn("ADMIN_EMAILS is empty; platform administration will reject all accounts.");
const app = createApp({
  adminAuth: getAuth(adminApp),
  usageStore: createFirestoreUsageStore(db, FieldValue),
  accessStore: createFirestoreAccessStore(db, FieldValue),
  lineHistoryStore,
  lineLibraryStore,
  adminStore: createAdminStore({ db, auth: getAuth(adminApp), FieldValue }),
  adminEmails,
  billingService: createPaystackBillingService({
    db,
    timestamp: Timestamp,
    secret: () => process.env.PAYSTACK_SECRET_KEY,
    allowedOrigins,
    notifyPaidPayment: (payment) => smsService.sendPayment(payment.uid, payment.reference, payment.planId),
  }),
  smsService,
  aiClient: geminiClient,
  model: geminiModel,
  allowedOrigins,
  dailyLimit: dailyFollowUpLimit,
});

const port = Number.parseInt(process.env.PORT || "3000", 10);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port.");
app.listen(port, "0.0.0.0", () => console.log(`Pickup-line API listening on port ${port}.`));
