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

The signed-in `/admin` portal is backed by the Render API and Firebase Admin SDK. It provides account controls, payment records, proposal metadata, category totals, user reports, and the Rizz Room line library. The Render Blueprint allowlists only `fotsiemmanuel397@gmail.com` through `ADMIN_EMAILS`; the API requires Firebase to mark that email as verified. `ADMIN_UIDS` is not used for authorization. The matching account gets an **Open admin portal** button on Account settings; the portal is also at `/admin`, but the server rejects every account outside the verified email allowlist. For another deployment, set `ADMIN_EMAILS` to a comma-separated list of verified Firebase account emails; an empty list denies every account.

The public `/surprise-stand` page lists only vendor profiles published through the admin portal. Publishing requires a profile image and explicit verified-business, service-tested, and agreement-on-file checks. Admins can add, edit, and delete vendor profiles from the **Surprise Stand** tab. The Render API exposes the approved directory at `GET /api/surprise-stand/vendors`; vendor reads, writes, and deletes in `/api/admin/surprise-vendors` require the verified admin email allowlist. The directory starts empty until vetted vendor details are added. Vendor profile images use the existing unsigned Cloudinary upload preset, so restrict that preset's formats and maximum upload size as described above.

Normal proposal lists expose metadata only, not proposal text. Admins can reveal the text associated with a submitted user report for review, then take down its public link while preserving the owner's draft. Private chat messages are not exposed. Payment records are read-only in JustUs; issue refunds through Paystack.

For the Rizz Room library, paste lines into the admin portal or upload a plain-text file with one line per row, then choose the style for that batch: `romantic`, `funny`, `smooth`, `flirty`, or `ghanaian-pidgin`. Imports accept up to 2,000 lines per batch, each up to 300 characters. Exact normalized duplicates are skipped. Keep each line original and only upload content you have permission to use.

## Pickup-line generator API

The signed-in dashboard's **Pick up lines** page uses a separate Express API. Firebase Admin credentials and the optional Gemini API key are only used by that server; never put them in Vite variables or commit them. Standard pickup-line generations use the curated Firestore library and do not call Gemini. Gemini is used only for flexible follow-up replies.

1. If you want AI-generated follow-up replies, create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey) and select a model available to that key. Review Google's current [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing), [billing](https://ai.google.dev/gemini-api/docs/billing), and [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). Gemini Developer API usage is separate from consumer Google AI subscriptions: there is a free tier, while paid API usage is billed by model and usage rather than a monthly Gemini subscription. Google's billing documentation currently says the minimum prepaid purchase is usually US$5 (or local equivalent); unused prepay credits expire after 12 months. Paid tiers can still hit model-specific rate limits. Leave both `GEMINI_API_KEY` and `GEMINI_MODEL` empty to run curated line generation without AI replies.
2. Create a Firebase Admin service-account key for the same Firebase project. Keep its downloaded JSON private. Encode it locally as base64 (for example, PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("service-account.json"))`) and provide the output to the server as `FIREBASE_SERVICE_ACCOUNT_BASE64`. Do not save or commit the JSON file in this repository.
3. Use Node.js 24.12 or later. In `server`, copy `.env.example` to `.env` and set `FIREBASE_SERVICE_ACCOUNT_BASE64`, `FRONTEND_ORIGINS`, and `ADMIN_EMAILS`. Admin email addresses must have verified Firebase email claims. To enable Gemini follow-ups, set both Gemini variables. To test billing locally, also set `PAYSTACK_SECRET_KEY` in this server-only file; never put it in the frontend `.env`. Set origins to exact origins, comma-separated, without URL paths. `DAILY_FOLLOW_UP_LIMIT` defaults to 5; `PORT` defaults to 3000.
4. Install and run the API locally:

   ```sh
   cd server
   npm install
   npm test
   npm start
   ```

   `GET http://localhost:3000/health` should return `{"ok":true,"service":"pickup-line-generator"}`. To allow the local Vite app, include `http://localhost:5173` in `FRONTEND_ORIGINS`.
5. To deploy on Render, push this repository to GitHub, open the Render Dashboard, select **New + → Blueprint**, and connect the repository. Render will read [`render.yaml`](./render.yaml) to create the API service. Enter `FIREBASE_SERVICE_ACCOUNT_BASE64` and `PAYSTACK_SECRET_KEY`; the Blueprint sets the owner email allowlist. If the service already exists, sync the Blueprint and confirm the API service's `ADMIN_EMAILS` environment variable is exactly `fotsiemmanuel397@gmail.com`, then deploy the API. Set both Gemini variables if you want AI follow-ups. Keep the generated API URL; the service uses the exact origins listed in the Blueprint.
6. For a frontend deployed on Render, open the **frontend website** service (not the API service), set its build environment variable `VITE_PICKUP_API_URL` to `https://justus-pickup-line-api.onrender.com`, then save and redeploy the frontend. Vite embeds this value at build time. Production builds also default to this API URL when the variable is omitted. For local development, set `VITE_PICKUP_API_URL=http://localhost:3000` in the frontend `.env`.
7. Deploy `firestore.rules` and `firestore.indexes.json`. Browser clients cannot read or change generation counters, generated-line history, or the curated line library. The trusted API selects three lines per batch and transactionally claims them against each user's full generated-line history. Exact normalized repeats are rejected even for simultaneous requests. A style with fewer than three unused lines returns an explicit error and refunds that attempt; add more entries to the library to restore availability. Active Rizz Room plans allow unlimited curated line batches, with three lines per batch. Gemini follow-up replies are limited to five per day by default (configurable with `DAILY_FOLLOW_UP_LIMIT`) and reset at midnight UTC. Pasted follow-up messages are sent to Gemini when configured but are not stored by JustUs; avoid sharing sensitive or personal details.

The API accepts only authenticated Firebase ID tokens. Library-based line generation works without Gemini; follow-up replies require both Gemini environment variables.

Uploaded lines and each user's used-line hashes are stored in server-only Firestore collections. Used-line history is retained so a user will not receive the same library line again; browser clients cannot read or modify either collection. The user's current Rizz Room page state, including pasted conversation text, is stored only in that browser for up to 24 hours and is replaced when a new set of lines is generated.

## Subscription plans and Paystack

The app sells fixed-term, one-time plans in Ghana cedis (no automatic renewal): Starter · The Experiences is GH₵30 for one month; Starter · The Rizz Room is GH₵30 for one month; Plus is GH₵50 for one month; and Pro is GH₵500 for one year. Plus and Pro unlock both product areas. Starter unlocks only the selected area, and the two distinct Starter plans can run at the same time. Plus and Pro are not concurrent with other plans; a plan bought during active access is scheduled after all current entitlements expire, with only one future plan queued at a time. An active Rizz Room entitlement allows unlimited curated line batches of three; follow-up replies are limited to five per day. A signed-in account also receives one lifetime free use of each experience category and one Rizz Room operation. Existing published links remain viewable after access expires; owner-side creation and editing require an active entitlement or the corresponding unused free allowance.

The app's per-user follow-up reply cap is separate from Gemini API quotas. Google applies model-specific requests-per-minute, input-tokens-per-minute, and requests-per-day limits per Google Cloud project; API daily quotas reset at midnight Pacific time. Check the active model's current limits in the [Google AI Studio rate-limits dashboard](https://aistudio.google.com/rate-limit). Curated lines do not consume Gemini API requests, but follow-up replies still can be rate-limited.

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

## mNotify SMS notifications

The Render API sends transactional SMS for new accounts with a saved phone number, verified successful payments, the first recorded visit to a published experience, and the first recorded “yes” to a proposal. Email/password signup requires a phone number; Google sign-ins and existing accounts can add one in Account settings. Missing phone numbers are skipped. The account phone number receives SMS only; recipient numbers are not collected or messaged.

Set `MNOTIFY_API_KEY` as a secret environment variable and `MNOTIFY_SENDER_ID` to the approved sender ID in the Render API service's environment settings, then redeploy that service. The Blueprint defaults the sender ID to `JUST-US`. Never put the API key in frontend variables or commit it to `.env`. Delivery uses mNotify's Quick SMS endpoint for Ghana numbers; international numbers require an approved international template and are skipped.

## Limitations before broad production launch

- Administrators do not yet have user/proposal moderation, report review, theme management or platform settings controls.
- Per-proposal server-rendered Open Graph cards and managed default image hosting are not included.
- Analytics identify unique browsers using a local token; visitors can clear or replace it, and unique counts are approximate.
- Billing is one-time and does not auto-renew; there is no automatic renewal reminder or subscription cancellation flow.
- Chat attachments still rely on a public unsigned Cloudinary upload preset and are not yet gated by subscription entitlements.

## Environment

All frontend Firebase values use the `VITE_FIREBASE_*` variables documented in `.env.example`. The Firebase web API key is a public client identifier. Authentication, server-side ownership checks and Firestore/Storage rules enforce access control. Never put Admin SDK credentials, service-account keys or other secrets in frontend variables.
