# BranchNook

**BranchNook** is a private, multi-tenant family tree web application built with **React + Vite + TypeScript** (`apps/web`) and **Node.js + Express + TypeScript + Mongoose** (`apps/api`).

> **Repository Status:** This repository is a **public source checkpoint** (M4.2 + M4.3 local prep). The application is **not deployed** to hosted infrastructure yet; all verification to date has been executed locally against fictional `@example.test` data and a local MongoDB 8.0 single-node replica set.

## Key Engineering Highlights

- **Canonical Data vs. Derived Layout:** Canonical `people` and `relationships` records are stored cleanly in MongoDB without layout coordinates. At render time, pure deterministic graph derivation (`buildRenderGraph`) generates synthetic in-memory union junction nodes (two-parent, single-parent, partner-only, and multi-partner links with zero duplicate person cards), positioned by `elkjs` and rendered in React Flow (`@xyflow/react`).
- **Transactional Integrity & Concurrency:**
  - Multi-document mutations (`addRelativeAtomic`, `linkExistingRelationshipAtomic`, `unlinkRelationshipAtomic`, `archivePersonAtomic`, `restorePersonAtomic`, `acceptSpaceInviteAtomic`, `deleteSpaceOwnerOnly`) run inside MongoDB transactions with `family_spaces.graphVersion` serialization and bounded `WriteConflict` retries.
  - Ancestry cycle detection (`409 ANCESTRY_CYCLE`) and optimistic concurrency (`409 STALE_VERSION` on person updates) are enforced server-side.
  - Explicit sibling creation (`0` parents shows an inline prompt rather than inventing placeholder parents) and safe archiving (removes only incident edges, preserves descendant branches as independent roots, and card-only restore never silently re-links).
- **Authentication, Single-Owner RBAC & Privacy:**
  - Better Auth (`emailOTP` + email/password + 6-digit OTP verification and password reset with session revocation), `HttpOnly; SameSite=Lax` cookies, redacted Pino logging, and `Cache-Control: no-store, private`.
  - Strict tenant isolation on `/api/spaces/:spaceId/*` with one active `owner` per space (enforced via MongoDB partial unique index) plus `editor` and `viewer` roles.
  - Owner-only expiring, revocable, single-use SHA-256 hashed invites, optional 1:1 `linkedPersonId` display links (granting zero permissions), sanitized JSON export, and exact-name space deletion.
- **Accessible & Multilingual UI:** Latin + Malayalam (`Noto Sans Malayalam`) support, `Tree | List` views, NFC-normalized search, branch collapse/expand without unexpected zoom resets, keyboard focus restoration, `prefers-reduced-motion` support, and `Light | Dark | System` themes.

## Monorepo Structure

- `apps/web` — React 19 + Vite + `@xyflow/react` + `elkjs` frontend
- `apps/api` — Express 4 + Mongoose 9 + Better Auth + Nodemailer/Resend backend
- `docs/` — [PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md), [ROADMAP.md](docs/ROADMAP.md), and [HANDOFF.md](docs/HANDOFF.md)

## Local Development

1. **Prerequisites:** Node.js `v22+`, npm workspaces, and a transaction-capable MongoDB instance (e.g., local single-node replica set `rs0` on `127.0.0.1:27018`).
2. **Environment (Windows PowerShell):** Local loopback defaults (`HOST=127.0.0.1`, `PORT=4000`, `MONGODB_URI=mongodb://127.0.0.1:27018/branchnook?replicaSet=rs0`, `EMAIL_PROVIDER=smtp`, `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`) work without a `.env` file. Note that `apps/api` reads `process.env` directly without `dotenv`—copying `.env.example` to `.env` alone does not load variables unless you set them in PowerShell (`$env:KEY="value"`) or run the built API with Node's `--env-file`:
   ```powershell
   node --env-file=.env apps/api/dist/index.js
   ```
3. **Commands:**
   ```powershell
   npm ci
   npm run typecheck
   npm run lint
   npm run test --workspace=@branchnook/web
   npm run test --workspace=@branchnook/api -- --no-file-parallelism
   npm run build
   npm run dev
   ```

## Verification Boundary (Local vs. Unverified)

- **Verified Locally:** TypeScript typecheck, ESLint, Vitest unit & integration tests (web UI + real MongoDB `rs0` transactions, concurrency, RBAC, invites, and mocked Resend transport), production builds, and headless Chrome CDP smoke tests at emulated viewports.
- **Not Yet Verified:** Hosted Atlas/Render/Vercel deployment, live external Resend email delivery, real desktop/phone/TV hardware testing, and physical touch pan/pinch-to-zoom. See [docs/HANDOFF.md](docs/HANDOFF.md) for the exact checkpoint log and open preview gates.
