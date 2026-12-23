# BranchNook — Handoff & Checkpoint Log

> Living source of truth between this Gemini planning chat and Antigravity IDE (Gemini Hydrogen High). Update this file at every approved milestone/slice checkpoint and paste it back into Gemini for review.

## Current Status
- **Active Phase:** Demo v2 Reference-Matching Polish Completed Locally (Canvas-Focused Tree Layout, Focused Branch/Full Tree Toggle, Concise Line-Grouped `Ancestors`, Scannable `DemoListView`, Compact `DemoPersonInspector` & Mobile Preview Bar); awaiting review before publishing anything
- **Last Updated:** 2026-12-23
- **Workspace Status:** Verified exact `BranchNook` workspace root. Git initialized on `main` (`origin` -> `https://github.com/afsify/branchnook.git`, checkpoint commit `5884cd406d3b45b99ad088ad77d75390675a18c1`).
- **Verified Environment (M0.1):**
  - Node.js: `v22.23.5`
  - npm: `11.4.2`
  - Git: `git version 2.56.1.windows.1`
- **Database / Auth / Hosting:** None (deferred to M2/M3/M4 per roadmap).

## Locked Decisions (Confirmed)
- **Folder & Naming:** Existing `Desktop > Projects > BranchNook` root (`BranchNook` for folder/brand; lowercase `branchnook` acceptable for package names). Never touch `EkaVio` or sibling folders.
- **Core Stack:** React + Vite + TypeScript with React Flow + ELK (`apps/web`), Node.js + Express + TypeScript + Mongoose (`apps/api`), npm workspaces.
- **Budget & Local Email:** Strictly `$0` for local development. Use Mailpit (or another local test mailbox) when auth is built in M3—not now.
- **Roles (v1):** Strictly one `owner` per Family Space + `editor` and `viewer`. Sole owner cannot leave or be revoked. No co-owner or ownership transfer in v1. Server-side permissions are independent of tree records.
- **Safe Archive & Restore:** Archiving removes only incident edges (with pre-confirmation link count), preserves all other records/branches, and never deletes descendants or adds automatic replacement links. Restoring an archived card restores only the card and never silently restores prior links.
- **M3 Invites & Person-Card Association:** Owner-only email-bound, expiring, revocable, single-use invites. Acceptance atomically creates/reactivates membership, never creates a Person record, and never silently changes an existing active member's role. Optional owner-managed 1:1 `linkedPersonId` to an eligible non-archived Person in the same space (never guessed; grants zero permissions; cleared on member revocation or card archive).
- **M2 Network Isolation:** Local unauthenticated API in M2 binds strictly to loopback (`127.0.0.1`).
- **Data Integrity Standards:** Valid generated 24-hex-char MongoDB ObjectIds in all fixtures/seeds; fictional data only until Go-Live sign-off; distinguish performance targets from measured results.
- **Guest Viewing Scope:** No guest links in MVP (M0–M4). Optional limited post-MVP guest viewing planned with explicit deceased-adult allowlist, separate zero-leakage server projection, expiry/revocation, and full redaction acceptance tests; disabled until separately approved.

## Proposed / To Verify Before Implementation (Not Yet Locked)
- **M2 Transactions & Retries:** Verify cycle checks and MongoDB write-conflict retry semantics on a transaction-capable MongoDB setup during M2 before claiming they work.
- **M3 Auth Library:** Better Auth (`emailOTP` + password recovery) is the proposed approach; verify chosen stable version's settings, limits, reset/session revocation behavior, and adapter requirements against official docs before M3 coding.
- **M4 Proxy & Cookies:** Treat Vercel/Render same-origin `/api/*` proxy and cookie handling as a hypothesis to verify on real desktop and mobile browsers in M4.

## Explicitly Deferred
- Live transactional email sender, custom domain, and live OTP delivery path (deferred to pre-M4 preflight; do not assume free-tier eligibility).
- Hosted preview deployment, Atlas network allowlist approval, and real-family access (M4+, separately approved).
- Co-owners / ownership transfer, optional post-MVP Guest Viewing, photos, maps, GEDCOM, Google OAuth, per-login 2FA, and payments.

## Latest Checkpoint Log
- **Completed Slice:** BranchNook Demo v2 Reference-Matching Polish (Local Only — Zero New Dependencies, Zero Edits to Shared App/Theme/Global CSS/Workflow, No Commit/Push/Deploy)
- **Files Created / Modified (Demo v2 Total):**
  - **Created:** `apps/web/public/demo-icon.svg`, `apps/web/src/demo/BrandMark.tsx`, `apps/web/src/demo/useDemoPalette.ts`, `apps/web/src/demo/demo.css`, `apps/web/src/demo/demoUtils.ts`, `apps/web/src/demo/DemoPersonNode.tsx`, `apps/web/src/demo/DemoTreeCanvas.tsx`, `apps/web/src/demo/AncestorsView.tsx`, `apps/web/src/demo/AncestorsView.test.tsx`, `apps/web/src/demo/DemoListView.tsx`, `apps/web/src/demo/DemoListView.test.tsx`, `apps/web/src/demo/DemoPersonInspector.tsx`, `apps/web/src/demo/DemoPersonInspector.test.tsx`, `apps/web/src/tree/ancestorLineage.ts`, `apps/web/src/tree/ancestorLineage.test.ts`
  - **Modified:** `apps/web/demo/index.html`, `apps/web/src/demo/demoMain.tsx`, `apps/web/src/demo/DemoApp.tsx`, `apps/web/src/demo/DemoApp.test.tsx`, `docs/ROADMAP.md`, `docs/HANDOFF.md`
- **Locally Verified (Demo v2 Final Mobile UX & Accessibility Pass):**
  - `npm run typecheck` -> exited `0` (`@branchnook/api` and `@branchnook/web`)
  - `npm run lint` -> exited `0` (`eslint .`, `0` errors, `0` warnings)
  - `npm run test --workspace=@branchnook/web` -> exited `0` (`43/43` passed across `19` test files, including collapse button independence and `Expand tree` modal focus containment / `inert` background / `Escape` / focus-restore tests in `DemoApp.test.tsx`)
  - `npm run build` -> exited `0` (regular build unchanged)
  - `npm run build:demo` -> exited `0` (`apps/web/dist-demo`)
  - **Headless Chrome CDP Verification (`1440×900`, `768×900`, `390×844` Light/Dark, `360×780` Light/Dark):**
    - Verified desktop, Ancestors, List, Dark mode, normal mobile, expanded-tree, and expanded-profile views with zero horizontal overflow, zero `/api` requests, zero failed assets, and zero console/page errors.
    - Verified `Expand tree` dialog semantics (`role="dialog"`, `aria-modal="true"`), `inert` + `aria-hidden` on covered background regions, background scroll lock, bidirectional `Tab`/`Shift+Tab` focus containment (both with and without the person inspector open), preserved pan/zoom/selection across open/close, and focus restoration to `Expand tree` on exit.
- **Physical Device Verification (Android Phone):**
  - Real Android phone check passed over temporary same-Wi-Fi LAN preview (stopped / no public tunnel): `Expand tree`, physical touch pan and multi-touch pinch-to-zoom, selecting a person, and closing expanded view without losing selection or zoom.

## Previous Checkpoint Log (M4.3 Local-Prep)
- **Files Created / Modified (M4.3 Local-Prep):**
  - **Created:** `README.md` (recruiter-facing overview distinguishing public source repo from undeployed app and local checks from unverified hosted/device checks; fictional data only)
  - **Modified (Web):** `apps/web/src/App.tsx` (request-scoping guards `activeSpaceIdRef`, `archivedRequestIdRef`, and `membersRequestIdRef` preventing delayed `Members` or `Archived` responses from overwriting state or clearing loading flags after switching spaces), `apps/web/src/App.test.tsx` (reproduced and verified regression test covering delayed stale success, stale error, and loading-state isolation across space switches)
  - **Docs:** `docs/HANDOFF.md`
- **Locally Verified (M4.3 Local-Prep):**
  - `npm run typecheck` -> exited `0` (`@branchnook/api` and `@branchnook/web`)
  - `npm run lint` -> exited `0` (`eslint .`)
  - `npm run test --workspace=@branchnook/web` -> exited `0` (`33/33` passed across 14 test files, including independent delayed `Members` and delayed `Archived` space-switch regression tests)
  - `npm run test --workspace=@branchnook/api -- --no-file-parallelism` (against `127.0.0.1:27018/branchnook_test?replicaSet=rs0`) -> exited `0` (`19/19` passed across 6 test files)
  - `npm run build` -> exited `0` (`@branchnook/api` `tsc -p tsconfig.json`; `@branchnook/web` `vite build`)
- **Open Gates (Required Before Hosted Preview Provisioning / Live Email):**
  - **Preview Access Restriction Gate:** Enforceable preview access control plan (beyond `noindex` / `robots.txt`, which are not access control) must be approved before opening a hosted preview.
  - **Outbound Email Recipient Restriction Gate:** Enforceable Resend sender/domain and test-recipient restriction plan (zero-budget domain constraint: `onboarding@resend.dev` only delivers to the Resend account owner's email without a verified domain) must be approved before sending live external email.
  - **Atlas Network Allowlist:** Must use narrow Render regional outbound CIDR blocks (never `0.0.0.0/0`) and a dedicated `branchnook_preview` user.
- **Still Unverified (Hosted & Hardware Checks):**
  - Hosted Atlas M0 + Render + Vercel `/api/*` rewrite and same-origin `Secure` cookie behavior
  - Live Resend HTTPS email delivery (OTP & invites)
  - Real desktop & real phone verification checklist (fictional data only): auth cookies across reload, OTP/invites, roles & cross-space isolation, `>3s` Render cold-start `"Waking up server..."` notice, and physical touch pan/pinch-to-zoom
  - Separate real-TV presentation viewport verification (if claiming TV support)

## Previous Checkpoint Log (M4.2)
- **Dependencies Added:** None (zero new packages; uses Node `v22.23.5` built-in `fetch` for Resend HTTPS transport).
- **Files Created / Modified (M4.2):**
  - **Modified (Root):** `.gitignore` (added `*.log`, `logs/`), `.env.example` (added `APP_ORIGIN`, `TRUSTED_ORIGINS`, `EMAIL_PROVIDER=smtp`, `RESEND_API_KEY=replace-with-resend-api-key`)
  - **Modified (API):** `apps/api/src/auth/auth.ts` (strict non-test rate limits on `/sign-up/email` & `/sign-in/email`, `relaxAuthRateLimitForTests` ignored when `NODE_ENV === "production"`, `TRUSTED_ORIGINS`/`APP_ORIGIN`, `useSecureCookies`), `apps/api/src/app.ts` (`trust proxy`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, `GET /api/readyz`), `apps/api/src/lib/mailer.ts` (`EMAIL_PROVIDER=smtp | resend` with `AbortSignal.timeout(10000)` & redacted logging), `apps/api/src/services/inviteAndMemberService.ts` (`APP_ORIGIN`), `apps/api/src/app.test.ts`, `apps/api/src/auth/auth.test.ts`, `apps/api/src/services/rbac.test.ts`, `apps/api/src/services/inviteAndMemberService.test.ts`
  - **Created (API):** `apps/api/src/lib/mailer.test.ts`
  - **Created (Web):** `apps/web/public/robots.txt`, `apps/web/public/manifest.webmanifest`, `apps/web/public/icon.svg`, `apps/web/vercel.json`
  - **Modified (Web):** `apps/web/index.html` (`noindex, nofollow`, `no-referrer`, manifest/icon links), `apps/web/src/App.tsx` (`>3000ms` `"Waking up server..."` cold-start feedback), `apps/web/src/App.test.tsx`
  - **Docs:** `docs/HANDOFF.md`
- **Commands Run & Observed Outputs:**
  - `npm run typecheck` -> exited `0` (`@branchnook/api` and `@branchnook/web`)
  - `npm run lint` -> exited `0` (`eslint .`)
  - `npm run test --workspace=@branchnook/web` -> exited `0` (`31/31` passed across 14 test files, including `>3000ms` `"Waking up server..."` cold-start test in `App.test.tsx`)
  - `npm run test --workspace=@branchnook/api -- --no-file-parallelism` (against `127.0.0.1:27018/branchnook_test?replicaSet=rs0`) -> exited `0` (`19/19` passed across 6 test files, proving: `/api/readyz` `503` disconnected / `200` connected, strict non-test `429` rate limit on `/sign-up/email`, `X-Robots-Tag`/`Referrer-Policy` headers, and mocked Resend HTTPS payload/missing-key/non-2xx handling with zero API key/OTP/token/email leaks in Pino logs)
  - `npm run build` -> exited `0` (`@branchnook/api` `tsc -p tsconfig.json`; `@branchnook/web` `vite build`)
  - Verified `apps/web/dist/` contains `robots.txt`, `manifest.webmanifest`, `icon.svg`, and `<meta name="robots" content="noindex, nofollow" />` in `apps/web/dist/index.html`.
  - Stopped local `mongod` and verified port `27018` has no `Listen` sockets.
- **Unverified Hardware Checks:**
  - Physical touch pan, multi-touch pinch-to-zoom, and real-phone / real-TV testing remain **unverified**.
- **Next Proposed Task:** Milestone 4.3 — Hosted Preview Provisioning & Deployment Preflight (Git init, Atlas, Render, Vercel, Resend, and cross-browser/mobile preview verification). Awaiting explicit user approval.

## Previous Checkpoint Log (M3.3)
- **Dependencies Added:** None (zero new packages). `verify-m31.mjs`, `verify-m32.mjs`, and `verify-m33.mjs` remain outside the repo in scratch.
- **Files Created / Modified (M3.3):**
  - **Created (API):** `apps/api/src/services/inviteAndMemberService.ts`, `apps/api/src/routes/inviteRoutes.ts`, `apps/api/src/services/inviteAndMemberService.test.ts`
  - **Modified (API):** `apps/api/src/db/models.ts` (`InviteModel` + `memberships` 1:1 `linkedPersonId` partial unique index), `apps/api/src/lib/mailer.ts` (`sendSpaceInviteEmail`), `apps/api/src/services/treeService.ts` (`archivePersonAtomic` clears `linkedPersonId: null`), `apps/api/src/middleware/requireAuth.ts`, `apps/api/src/auth/auth.ts`, `apps/api/src/routes/spaceRoutes.ts`, `apps/api/src/app.ts`
  - **Created (Web):** `apps/web/src/components/MembersAndInvitesDrawer.tsx`, `apps/web/src/components/MembersAndInvitesDrawer.test.tsx`, `apps/web/src/components/InviteAcceptBanner.tsx`, `apps/web/src/components/InviteAcceptBanner.test.tsx`
  - **Modified (Web):** `apps/web/src/App.tsx`, `apps/web/src/index.css`
  - **Docs:** `docs/HANDOFF.md`
- **Commands Run & Observed Outputs:**
  - `npm run typecheck` -> exited `0` (`@branchnook/api` and `@branchnook/web`)
  - `npm run lint` -> exited `0` (`eslint .`)
  - `npm run test --workspace=@branchnook/web` -> exited `0` (`30/30` passed across 14 test files, including `MembersAndInvitesDrawer.test.tsx` and `InviteAcceptBanner.test.tsx`)
  - `npm run test --workspace=@branchnook/api -- --no-file-parallelism` (against `127.0.0.1:27018/branchnook_test?replicaSet=rs0`) -> exited `0` (`15/15` passed across 5 test files, proving: owner-only RBAC on invites/members/export/delete, `tokenHash`-only DB storage, `409 ALREADY_MEMBER` / `409 PENDING_INVITE_EXISTS`, wrong-email `403`, expired/revoked/replayed `410`, concurrent `Promise.all` invite acceptance allowing 1 winner, zero `Person` cards created on accept, role toggle & sole-owner protection, member revocation immediate `403` with linked `Person` intact, 1:1 `linkedPersonId` rejecting cross-family/duplicate links & linked `viewer` still getting `403` on editing own card, `archivePersonAtomic` clearing `linkedPersonId` without revoking access + `restorePersonAtomic` not re-linking, owner-only JSON export with zero emails/user IDs/secrets & safe ASCII filename for Malayalam space name, `DELETE /api/spaces/:spaceId` requiring exact `confirmName` & isolating other spaces, and Pino logs containing zero raw tokens, `tokenHash` values, or emails)
  - `npm run build` -> exited `0` (`@branchnook/api` `tsc -p tsconfig.json`; `@branchnook/web` `vite build`)
- **Live Browser Verification (Headless Chrome CDP against `127.0.0.1:27018` `rs0`, loopback SMTP `127.0.0.1:1025`, `127.0.0.1:4000`, & `127.0.0.1:5173`):**
  - Owner signed up + verified 6-digit OTP (`@example.test`), created `"M3.3 Family Space"`, added `"Asha Nair"`, opened `Members & Invites`, sent an `editor` invite to a second `@example.test` user, and triggered `Export JSON`.
  - Second user opened `/invite?token=...` (verified `?token=` immediately stripped from URL), signed up + verified 6-digit OTP, accepted the invitation, landed directly in `"M3.3 Family Space"`, and saw `"Asha Nair"` with zero extra Person cards (`cardCount: 1`).
  - Owner linked/unlinked the editor to `"Asha Nair"` and revoked the member -> second user immediately lost access (`SpaceHub` with 0 spaces).
  - Owner created a disposable second space (`"Disposable Space"`) and deleted it by typing its exact name -> cleanly switched back to `"M3.3 Family Space"`.
  - `0` console errors, `0` page exceptions; stopped `mongod`, SMTP, API, and web processes and verified no `Listen` sockets on `27018`, `1025`, `4000`, `5173`.
- **Unverified Hardware Checks:**
  - Physical touch pan, multi-touch pinch-to-zoom, and real-phone / real-TV testing remain **unverified**.
- **Next Proposed Task:** Milestone 4 — Hosted Preview & Pre-M4 Live Email / Deployment Preflight. Awaiting explicit user approval.

## Previous Checkpoint Log (M3.2)
- **Dependencies Added:** None (zero new packages). `verify-m31.mjs` and `verify-m32.mjs` remain outside the repo in scratch.
- **Files Created / Modified / Removed (M3.2):**
  - **Removed:** `apps/api/src/routes/treeRoutes.ts` (legacy un-scoped `/api/tree*` routes removed)
  - **Modified (API):** `apps/api/src/db/models.ts` (`memberships` collection + single-owner partial unique index), `apps/api/src/middleware/requireAuth.ts`, `apps/api/src/services/treeService.ts`, `apps/api/src/app.ts`, `apps/api/src/index.ts`, `apps/api/src/auth/auth.test.ts`
  - **Created (API):** `apps/api/src/middleware/requireSpaceRole.ts`, `apps/api/src/services/spaceService.ts`, `apps/api/src/routes/spaceRoutes.ts`, `apps/api/src/services/rbac.test.ts`
  - **Created (Web):** `apps/web/src/components/SpaceHub.tsx`, `apps/web/src/components/SpaceHub.test.tsx`, `apps/web/src/components/SpaceSwitcher.tsx`
  - **Modified (Web):** `apps/web/src/components/PersonDetailsPanel.tsx`, `apps/web/src/components/PersonDetailsPanel.test.tsx`, `apps/web/src/App.tsx`, `apps/web/src/App.test.tsx`, `apps/web/src/index.css`
  - **Docs:** `docs/HANDOFF.md`
- **Commands Run & Observed Outputs:**
  - `npm run typecheck` -> exited `0` (`@branchnook/api` and `@branchnook/web`)
  - `npm run lint` -> exited `0` (`eslint .`)
  - `npm run test --workspace=@branchnook/web` -> exited `0` (`26/26` passed across 12 test files, including `SpaceHub` and read-only `viewer` role UI)
  - `npm run test --workspace=@branchnook/api` (against `127.0.0.1:27018/branchnook_test?replicaSet=rs0`) -> exited `0` (`13/13` passed across 4 test files, proving: single-owner partial unique index, cross-space `403`, `viewer` `403` on writes, `editor` `403` on rename, client-supplied role spoofing ignored, sole-owner leave blocked `409 SOLE_OWNER_CANNOT_LEAVE`, `editor`/`viewer` leave sets `revoked` + clears `linkedPersonId` + immediate `403`, `Cache-Control: no-store, private`, legacy `/api/tree` `404`, and zero email/auth-ID/secret keys in tree payloads)
  - `npm run build` -> exited `0` (`@branchnook/api` `tsc -p tsconfig.json`; `@branchnook/web` `vite build`)
- **Live Browser Verification (`Chrome/159.0.8154.108` headless CDP against `127.0.0.1:27018` `rs0`, loopback SMTP `127.0.0.1:1025`, `127.0.0.1:4000`, & `127.0.0.1:5173`):**
  - Signed up + verified 6-digit OTP (`@example.test`) -> landed on `0`-space `SpaceHub` -> created Space 1 (`"Nair Family"`) -> added Gen 1 (`"രാഘവൻ നായർ"`), Gen 2 (`"അരുൺ രാഘവൻ"`), and Gen 3 (`"Aarav Arun"`).
  - Executed full `Page.reload()` -> all 3 generations survived reload.
  - Created Space 2 (`"Menon Family"`) via `SpaceSwitcher` -> verified Space 2 started empty (`Add first person`) -> switched back to Space 1 -> confirmed all 3 generations reappeared cleanly.
  - `0` console errors, `0` page exceptions; stopped `mongod`, SMTP, API, and web processes and verified no `Listen` sockets on `27018`, `1025`, `4000`, `5173`.
- **Unverified Hardware Checks:**
  - Physical touch pan, multi-touch pinch-to-zoom, and real-phone / real-TV testing remain **unverified**.
- **Next Proposed Task:** Milestone 3.3 — Signed-In Invites, Members Management, Optional 1:1 `linkedPersonId` Association, Space JSON Export, and Safe Space Deletion. Awaiting explicit user approval.
