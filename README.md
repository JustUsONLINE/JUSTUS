# Just us

A romantic proposal experience builder built with React, TypeScript, Vite and Firebase. The creator studio, mobile-friendly wizard, preview and public recipient experience are included. Preview and published pages share the same rendering component.

## Local setup

1. Create a Firebase project and register a **Web app**.
2. Enable **Email/Password** and **Google** sign-in in Firebase Authentication.
3. Create a Cloud Firestore database and a Firebase Storage bucket.
4. Register the web app with Firebase App Check using reCAPTCHA v3. App Check must be enabled because callable functions enforce valid App Check tokens.
5. Copy `.env.example` to `.env` and add the Firebase web app settings and App Check site key. Do not commit `.env`.
6. Install and start the frontend:

   ```sh
   npm install
   npm run dev
   ```

7. Install Cloud Functions dependencies:

   ```sh
   cd functions
   npm install
   cd ..
   ```

The callable functions use Node.js 20 and the `us-central1` region. Deploying Cloud Functions requires a Firebase project on the Blaze plan. Set the selected Firebase project with `npx firebase-tools use --add`, then deploy:

```sh
npm run build
npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage,functions,hosting
```

Add your production domain to Firebase Authentication's authorized domains and to the reCAPTCHA/App Check configuration. Firebase Hosting is configured to serve the Vite build and rewrite app routes to `index.html`.

## Firebase data model

- `users/{uid}` — account display name, email and timestamps; users can read/write only their own profile.
- `proposals/{proposalId}` — creator-owned draft and management record. Clients can read and edit only their own documents. Clients cannot change publishing state, slug or publication timestamp.
- `publicProposals/{slug}` — a server-created, explicitly allowlisted snapshot used by the recipient renderer. Anonymous reads are limited to a single document lookup; collection listing and all client writes are denied.
- `slugReservations/{slug}` — server-only slug ownership map. A transaction checks availability, chooses a numeric alternative when needed, writes the public snapshot and updates the owner's proposal atomically.
- `proposalAnalytics/{proposalId}` — server-maintained view, unique-view, response and timestamp counters. Only the proposal owner can read these counters.
- `proposalVisitors/{proposalId}_{visitorHash}` — server-maintained hashed anonymous visitor key and visit timestamps; used to deduplicate unique visits and rate-limit view counts.
- `proposalResponses/{proposalId}_{visitorHash}` — server-maintained `yes` response and timestamp; duplicate YES submissions from the same anonymous browser token are idempotent.

Callable functions validate ownership, published status, public field lengths and allowed themes. Public snapshots never include owner IDs, email addresses, drafts, or unrelated private proposal fields. Deleting a draft after unpublishing triggers cleanup of its uploaded media, analytics and response records.

## Media and privacy

Creator-uploaded photos are resized to a maximum 1800px edge and encoded as WebP before upload (8 MB source limit). Optional user-supplied audio accepts MP3, M4A, WAV and OGG under 15 MB; recipients can control playback and audio is not auto-played unless the creator opts into playback after YES. Storage writes are scoped to the signed-in user's proposal folder and restricted by MIME type and size.

The public recipient page requires no account. A random browser token is stored locally and SHA-256 hashed server-side before analytics use; raw token values and IP addresses are not stored. Visit counts are limited to one per visitor per 30 minutes, while unique visitors are counted once. This is a privacy-conscious estimate, not identity verification.

Default theme photography is currently delivered by Unsplash image URLs. Replace these with appropriately licensed, project-managed assets before relying on them for production uptime. Social preview metadata is generic and deliberately excludes personalized proposal content; Firebase Hosting's static SPA response cannot generate per-slug server-rendered Open Graph tags.

## Administrator access

`/admin` and the `getAdminOverview` callable require the Firebase Authentication custom claim `admin: true`, checked on the server. Assign claims only from a trusted Admin SDK environment; never set them from the client. The current admin surface is read-only platform counts.

## Limitations before broad production launch

- Administrators do not yet have user/proposal moderation, report review, theme management or platform settings controls.
- Per-proposal server-rendered Open Graph cards and managed default image hosting are not included.
- Analytics identify unique browsers using a local token; visitors can clear or replace it, and unique counts are approximate.
- No billing, paid plans, custom domains or premium entitlements are wired yet.

## Environment

All frontend Firebase values use the `VITE_FIREBASE_*` variables documented in `.env.example`. The Firebase web API key is a public client identifier; Firestore/Storage rules, Authentication and App Check provide access control. Never put Admin SDK credentials, service-account keys or other secrets in frontend variables.
