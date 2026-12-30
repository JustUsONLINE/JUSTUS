# Just us

A relationship experience builder built with React, TypeScript, Vite and Firebase. Romance, apology and respectful breakup experiences use a mobile-friendly creator studio and a shared preview/public recipient renderer. The template library offers three original visual directions: a dark abstract scene, a warm photographic memory, and a cartoon award-stage celebration. Creators can choose a quick reveal or a gentle two-stage build-up, add an optional photo, music, or a voice recording, and recipients can respond to apology and closure experiences without creating an account.

## Local setup

1. Create a Firebase project and register a **Web app**.
2. Enable **Email/Password**, **Google**, and **Anonymous** sign-in in Firebase Authentication. Anonymous sign-in lets recipients use live chat without creating an account.
3. Create a Cloud Firestore database.
4. Create a Cloudinary account and an **unsigned upload preset**. Restrict its allowed formats and upload size in Cloudinary; the frontend also validates media type and size.
5. Copy `.env.example` to `.env` and set the Firebase web app values plus `VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET`. Do not commit `.env`.
6. Install and start the frontend:

   ```sh
   npm install
   npm run dev
   ```

The app's accounts and proposal data use Firebase Authentication and Firestore. Proposal media uploads are signed by a Firebase Function; chat attachments and voice notes still use the unsigned upload preset. No Cloudinary API secret is placed in the browser. Set the selected Firebase project with `npx firebase-tools use --add`, then deploy the Firestore rules, indexes, and hosting:

```sh
npm run build
npx firebase-tools deploy --only firestore:rules,firestore:indexes,hosting
```

Add your production domain to Firebase Authentication's authorized domains. Firebase Hosting is configured to serve the Vite build and rewrite app routes to `index.html`.

## Firebase data model

- `users/{uid}` — account display name, email and timestamps; Firestore rules limit profile writes to the signed-in user.
- `proposals/{proposalId}` — creator-owned draft and management record; Firestore rules enforce ownership and publish state transitions.
- `publicProposals/{slug}` — an explicitly allowlisted snapshot used by the recipient renderer; only published documents can be read publicly.
- `slugReservations/{slug}` — transaction-backed slug ownership map; Firestore rules require reservations to match a published experience owned by the caller.
- `proposalAnalytics/{proposalId}` — view, unique-view, response and timestamp counters; only the proposal owner can read these counters.
- `proposalVisitors/{proposalId}_{visitorHash}` — hashed anonymous visitor key and visit timestamps used to estimate visits and unique visitors.
- `proposalResponses/{proposalId}_{visitorHash}` — response type and timestamp; duplicate responses from the same browser token are idempotent.
- `proposalChats/{proposalId}` and its `messages` subcollection — a private, participant-scoped live conversation with presence, typing indicators, delivery/read receipts, and voice-note links.

Saving and publishing require Firebase Authentication. Firestore rules enforce ownership, validate fields, and keep drafts private. Public snapshots never include owner IDs, email addresses, drafts, or unrelated private proposal fields. Because writes happen directly from the client on the free tier, public response/visit metrics are best-effort and can be manipulated; production-grade abuse prevention requires a trusted server.

Sign-up optionally collects a phone number and saves it to the user's private Firestore profile for potential future SMS contact. SMS messaging is not currently implemented; obtain and record appropriate consent before sending messages.

## Media and privacy

Optional photos are resized to a maximum 1800px edge and encoded as WebP before upload (8 MB source limit). Music accepts MP3, M4A, WAV and OGG under 15 MB. Optional proposal videos accept MP4, WebM and MOV up to 50 MB. Voice notes can be recorded in-browser (up to two minutes and 15 MB), and recipients control playback. Chat supports voice notes plus optional image and video attachments (8 MB images, 50 MB video). Audio and video never autoplay.

The public recipient page requires no registration. Opening chat creates an anonymous Firebase Authentication identity in a separate Firebase app instance, so a creator previewing their own recipient link in the same browser does not confuse recipient and owner permissions. Only that recipient session and the proposal owner can access the conversation. A random browser token is stored locally and SHA-256 hashed before analytics use; raw token values and IP addresses are not stored. Visit counts are limited to one per visitor per 30 minutes, while unique visitors are counted once. This is a privacy-conscious estimate, not identity verification.

Chat attachments and voice notes are uploaded to Cloudinary and their secure URLs are stored in the participant-scoped Firestore chat. Configure the unsigned preset to allow only the formats and maximum sizes the app needs. Unsigned preset identifiers are public by design, so do not put Cloudinary API secrets in frontend environment variables. Cloudinary media uses public delivery URLs; only upload media you intend to share with the proposal recipient or chat participant.

Cloudinary assets are not automatically deleted when a proposal is deleted; remove them from the Cloudinary Media Library if needed.

The three template backgrounds are original, local SVG artwork in `public/templates`, so template previews do not depend on third-party image hosting. Some homepage photography remains served by Unsplash. Social preview metadata is generic and deliberately excludes personalized proposal content; Firebase Hosting's static SPA response cannot generate per-slug server-rendered Open Graph tags.

## Administrator access

The `/admin` platform overview is informational only in the free Firebase-only setup; secure platform-wide administration requires a trusted server backend.

## Pickup-line generator API

The signed-in dashboard's **Pick up lines** page uses a separate Express API. Gemini and Firebase Admin credentials are only used by that server; never put them in Vite variables or commit them.

1. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey). `gemini-3.5-flash-lite` is the recommended faster, free-tier model for this short generation task; confirm it is available to your key because model availability and quotas can change. Review Google's [Gemini API pricing and free-tier terms](https://ai.google.dev/gemini-api/docs/pricing) before use. Google notes that free-tier content may be used to improve its products, so avoid entering personal or sensitive information in the optional context.
2. Create a Firebase Admin service-account key for the same Firebase project. Keep its downloaded JSON private. Encode it locally as base64 (for example, PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("service-account.json"))`) and provide the output to the server as `FIREBASE_SERVICE_ACCOUNT_BASE64`. Do not save or commit the JSON file in this repository.
3. Use Node.js 24.12 or later. In `server`, copy `.env.example` to `.env` and set `GEMINI_API_KEY`, `GEMINI_MODEL`, `FIREBASE_SERVICE_ACCOUNT_BASE64`, and `FRONTEND_ORIGINS`. To test billing locally, also set `PAYSTACK_SECRET_KEY` in this server-only file; never put it in the frontend `.env`. Set the origins to exact origins, comma-separated, without URL paths. `DAILY_GENERATION_LIMIT` defaults to 5; `PORT` defaults to 3000.
4. Install and run the API locally:

   ```sh
   cd server
   npm install
   npm test
   npm start
   ```

   `GET http://localhost:3000/health` should return `{"ok":true,"service":"pickup-line-generator"}`. To allow the local Vite app, include `http://localhost:5173` in `FRONTEND_ORIGINS`.
5. To deploy on Render, push this repository to GitHub, open the Render Dashboard, select **New + → Blueprint**, and connect the repository. Render will read [`render.yaml`](./render.yaml) to create the API service. Enter `GEMINI_API_KEY`, `GEMINI_MODEL`, `FIREBASE_SERVICE_ACCOUNT_BASE64`, and `PAYSTACK_SECRET_KEY` in Render. Keep the generated API URL; the service uses the exact origins listed in the Blueprint.
6. Set `VITE_PICKUP_API_URL` in the frontend environment to the Render API URL, without a trailing slash, then restart/redeploy the frontend. For local development, use `http://localhost:3000`.
7. Deploy `firestore.rules` so browser clients cannot read or alter `aiUsage/{userId}` counters. The trusted Firebase Admin server updates them transactionally; failed generations are refunded. The daily counter resets at midnight UTC. The follow-up generator accepts the message you sent and their reply to create one context-aware response; each follow-up uses one generation from the same daily allowance. Pasted messages are sent to Gemini for generation but are not stored by JustUs, so avoid sharing sensitive or personal details.

The generator accepts only authenticated Firebase ID tokens and one of five supported styles. Gemini API credentials and the selected model must be configured in the server environment before generation is available.

## Subscription plans and Paystack

The app sells fixed-term, one-time plans in Ghana cedis (no automatic renewal): Starter · The Experiences is GH₵30 for one month; Starter · The Rizz Room is GH₵30 for one month; Plus is GH₵50 for one month; and Pro is GH₵500 for one year. Plus and Pro unlock both product areas. Starter unlocks only the selected area. Rizz Room generation remains limited to five generations per day for paid access. A signed-in account also receives one lifetime free use of each experience category and one Rizz Room generation. Existing published links remain viewable after access expires; owner-side creation and editing require an active entitlement or the corresponding unused free allowance. A plan bought during an active subscription is scheduled to start when the current plan expires; only one future plan can be queued at a time.

Paystack checkout, transaction verification, and webhook processing run on the existing Render Express API; the browser never supplies a price or writes subscription state. Add the Paystack **secret key** (not the public key) as `PAYSTACK_SECRET_KEY` in the Render service's environment settings. Never put it in a frontend/Vite variable or share it in chat. Set the Paystack dashboard webhook URL to:

```text
https://justus-pickup-line-api.onrender.com/api/billing/webhook
```

The webhook validates Paystack's HMAC signature against the raw request body and re-verifies successful transactions with Paystack before granting access. The browser return route also verifies the transaction through the API; a redirect alone never activates a plan. The API uses Firebase Admin credentials already configured in Render to store billing intents and entitlements. Include every deployed frontend origin, plus `http://localhost:5173` for local development, in Render's comma-separated `FRONTEND_ORIGINS`.

Configure the Cloudinary parameters separately for the Firebase Function that signs proposal uploads:

```powershell
firebase functions:secrets:set CLOUDINARY_API_SECRET
firebase deploy --only functions
```

Also set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_UPLOAD_PRESET` as Firebase Function parameters when prompted. Payments no longer depend on Firebase Functions, but signed proposal-media uploads still do. Deploy Firestore rules after changes and rebuild/redeploy the frontend after changing its API URL. Restrict the unsigned Cloudinary preset to the required formats and upload size; because chat uploads still use it, consider migrating chat uploads to server-signed uploads before production.

## Limitations before broad production launch

- Administrators do not yet have user/proposal moderation, report review, theme management or platform settings controls.
- Per-proposal server-rendered Open Graph cards and managed default image hosting are not included.
- Analytics identify unique browsers using a local token; visitors can clear or replace it, and unique counts are approximate.
- Billing is one-time and does not auto-renew; there is no automatic renewal reminder or subscription cancellation flow.
- Chat attachments still rely on a public unsigned Cloudinary upload preset and are not yet gated by subscription entitlements.

## Environment

All frontend Firebase values use the `VITE_FIREBASE_*` variables documented in `.env.example`. The Firebase web API key is a public client identifier. Authentication, server-side ownership checks and Firestore/Storage rules enforce access control. Never put Admin SDK credentials, service-account keys or other secrets in frontend variables.
