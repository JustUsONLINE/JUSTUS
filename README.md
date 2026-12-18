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

The app's accounts and proposal data use Firebase Authentication and Firestore. Photos, videos, music, and voice notes upload directly to Cloudinary using the unsigned preset; no Cloudinary API secret is placed in the browser. Set the selected Firebase project with `npx firebase-tools use --add`, then deploy the Firestore rules, indexes, and hosting:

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

## Limitations before broad production launch

- Administrators do not yet have user/proposal moderation, report review, theme management or platform settings controls.
- Per-proposal server-rendered Open Graph cards and managed default image hosting are not included.
- Analytics identify unique browsers using a local token; visitors can clear or replace it, and unique counts are approximate.
- No billing, paid plans, custom domains or premium entitlements are wired yet.

## Environment

All frontend Firebase values use the `VITE_FIREBASE_*` variables documented in `.env.example`. The Firebase web API key is a public client identifier. Authentication, server-side ownership checks and Firestore/Storage rules enforce access control. Never put Admin SDK credentials, service-account keys or other secrets in frontend variables.
