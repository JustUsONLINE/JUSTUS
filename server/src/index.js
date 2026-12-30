import "dotenv/config";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { createApp } from "./app.js";
import { createFirestoreAccessStore } from "./accessStore.js";
import { createGeminiClient } from "./gemini.js";
import { createPaystackBillingService } from "./payments.js";
import { createFirestoreUsageStore } from "./usageStore.js";

const required = ["GEMINI_API_KEY", "GEMINI_MODEL", "FIREBASE_SERVICE_ACCOUNT_BASE64", "FRONTEND_ORIGINS"];
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length) throw new Error(`Missing required server configuration: ${missing.join(", ")}`);

const dailyLimit = Number.parseInt(process.env.DAILY_GENERATION_LIMIT || "5", 10);
if (!Number.isSafeInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 100) {
  throw new Error("DAILY_GENERATION_LIMIT must be an integer between 1 and 100.");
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
const geminiClient = createGeminiClient({ apiKey: process.env.GEMINI_API_KEY });
const db = getFirestore(adminApp);
const app = createApp({
  adminAuth: getAuth(adminApp),
  usageStore: createFirestoreUsageStore(db, FieldValue),
  accessStore: createFirestoreAccessStore(db, FieldValue),
  billingService: createPaystackBillingService({
    db,
    timestamp: Timestamp,
    secret: () => process.env.PAYSTACK_SECRET_KEY,
    allowedOrigins,
  }),
  aiClient: geminiClient,
  model: process.env.GEMINI_MODEL,
  allowedOrigins,
  dailyLimit,
});

const port = Number.parseInt(process.env.PORT || "3000", 10);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port.");
app.listen(port, "0.0.0.0", () => console.log(`Pickup-line API listening on port ${port}.`));
