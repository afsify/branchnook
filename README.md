# BranchNook

**BranchNook** is a private, multi-tenant family-tree web application and family archive built with **React + Vite + TypeScript** (`apps/web`) and **Node.js + Express + TypeScript + Mongoose** (`apps/api`).

> **Repository Status:** Committed source at this revision contains two distinct builds:
> - **Fictional Public Static Demo (`apps/web/demo/`):** A read-only, client-side demo using fictional data with no database, authentication, or private records (built via `npm run build:demo` and configured for GitHub Pages in `.github/workflows/deploy-demo-pages.yml`).
> - **Private Authenticated Application (`apps/web` + `apps/api`):** Designed for local use with MongoDB replica set `rs0` and a local SMTP catcher. It is **not** hosted or deployed, is not production-ready, and does not include live payments.

## Key Engineering Highlights

- **Canonical Data vs. Derived Layout:** Canonical `people` and `relationships` records are stored cleanly in MongoDB without layout coordinates. At render time, pure deterministic graph derivation (`buildRenderGraph`) generates synthetic in-memory union junction nodes (two-parent, single-parent, partner-only, and multi-partner links with zero duplicate person cards), positioned by `elkjs` and rendered in React Flow (`@xyflow/react`).
- **Standalone Fictional Demo (`apps/web/demo/`):** Client-side static build (`vite.demo.config.ts`) demonstrating `Focused branch` / `Full tree` scope, `Tree | List | Ancestors` views, search, and `Light | Dark | System` themes on fictional records without backend services.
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

- `apps/web` — React 19 + Vite + `@xyflow/react` + `elkjs` frontend (`src/demo/` for static fictional demo)
- `apps/api` — Express 4 + Mongoose 9 + Better Auth + Nodemailer backend
- `.github/workflows/deploy-demo-pages.yml` — manual GitHub Pages deployment workflow for `apps/web/dist-demo` only
- `docs/` — [PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md), [ROADMAP.md](docs/ROADMAP.md), and [HANDOFF.md](docs/HANDOFF.md) (historical checkpoint log)

## Local Development

### Option A — Fictional Static Demo (Zero Database or Email Setup)
1. **Prerequisites:** Node.js `v22+` and npm.
2. **Setup & Build:**
   ```powershell
   npm ci
   npm run build:demo
   ```
   Outputs the static demo bundle to `apps/web/dist-demo`.

### Option B — Private Authenticated App (Local Loopback Only)
1. **Prerequisites:**
   - Node.js `v22+` and npm workspaces
   - A transaction-capable MongoDB instance (e.g., local single-node replica set `rs0` on `127.0.0.1:27018`)
   - A local SMTP test catcher on `127.0.0.1:1025` (e.g., Mailpit) for email OTP verification, password reset, and invite testing
2. **Environment (Windows PowerShell):** Local loopback defaults (`HOST=127.0.0.1`, `PORT=4000`, `MONGODB_URI=mongodb://127.0.0.1:27018/branchnook?replicaSet=rs0`, `APP_ORIGIN=http://127.0.0.1:5173`, `TRUSTED_ORIGINS=http://127.0.0.1:5173`, `BETTER_AUTH_URL=http://127.0.0.1:4000`, `EMAIL_PROVIDER=smtp`, `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`) work without a `.env` file. Note that `apps/api` reads `process.env` directly without `dotenv`—copying `.env.example` to `.env` alone does not load variables unless you set them in PowerShell (`$env:KEY="value"`) or run the built API with Node's `--env-file`:
   ```powershell
   node --env-file=.env apps/api/dist/index.js
   ```
3. **Setup, Checks & Run:**
   ```powershell
   npm ci
   npm run typecheck
   npm run lint
   npm run test --workspace=@branchnook/web
   npm run test --workspace=@branchnook/api -- --no-file-parallelism
   npm run build
   npm run dev
   ```

## Verification Boundary & Limitations

- **Verified Locally:** TypeScript typecheck, ESLint, Vitest unit & integration tests (web UI + local MongoDB `rs0` transactions, concurrency, RBAC, invites, and local/mocked SMTP transport), and production/demo builds.
- **Limitations & Unverified Areas:** The authenticated application is not hosted or production-ready; live external email delivery, hosted cookies/proxies, real-browser recovery checks, physical desktop/phone/TV hardware testing, physical touch pan/pinch-to-zoom, and live payments are unverified. No license file is included in this repository.
