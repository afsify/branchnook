# BranchNook — Antigravity IDE Agent Instructions

## Hard Workspace & Safety Boundaries
1. **Confirm Repo Root First (Read-Only):** The existing dedicated workspace is `Desktop > Projects > BranchNook` (exact folder/brand casing `BranchNook`; lowercase `branchnook` is fine for npm package names). Before proposing or changing anything, verify the exact local path via read-only PowerShell checks—do not assume whether Windows Desktop is OneDrive-redirected. NEVER create a new folder, create a nested `BranchNook` copy, or inspect/edit `EkaVio` or any sibling project.
2. **Source of Truth:** Always read `AGENTS.md`, `docs/PROJECT_BRIEF.md`, `docs/ROADMAP.md`, and `docs/HANDOFF.md` at the start of every session. If any of these four files is missing during preflight, report which file(s) are missing and stop immediately—do not scaffold or improvise.
3. **Strict Approval Gate:** Propose exact files, packages, commands, and pass criteria before making changes. Wait for explicit user approval before writing files, installing dependencies, initializing Git, creating accounts, or deploying.
4. **Zero Spend & No Unauthorized External Actions:** Never provision paid services, purchase domains, create hosted Git repos/cloud accounts, send live email, or deploy without explicit user approval. Do not assume vendor free-tier eligibility.
5. **No Secrets or Real Family Data:** Never commit `.env` files, real tokens, or real family names/emails. Use only fictional people (including Latin and Malayalam Unicode names) and `@example.test` emails in seeds, tests, fixtures, and previews until a separate Go-Live approval is recorded.

## Architecture & Engineering Standards
- **Stack:** React + Vite + TypeScript (`apps/web`) with React Flow + ELK, Node.js + Express + TypeScript + Mongoose (`apps/api`), npm workspaces. Avoid microservices, real-time sync, and unnecessary abstractions.
- **Canonical Data vs. Layout:** Keep source data (`people`, `relationships`) strictly separate from generated layout (`nodes`, `edges`, synthetic in-memory union nodes). Never persist layout coordinates in MVP.
- **Valid Fixtures & Honest Metrics:** Always use valid generated 24-hex-character MongoDB ObjectIds (`new ObjectId()`) in fixtures and seeds. Distinguish performance targets from actual measurements—never claim latency or transaction guarantees before verifying them locally.
- **Transaction & Integrity Verification:** Keep transactions, cycle detection, optimistic concurrency, and MongoDB write-conflict retry logic in M2+, and test them on a transaction-capable MongoDB setup (single-node replica set or isolated test cluster) before claiming they work.
- **Network & Access Safety:** In M2 (before auth exists), bind the local API strictly to loopback (`127.0.0.1`) so no unauthenticated API is network-reachable. In M3+, enforce authentication and single-owner/editor/viewer RBAC server-side on every space-scoped request; never trust client-supplied roles or family IDs; never expose emails, auth secrets, or invite tokens in tree responses.
- **Auth Verification Before Coding (M3):** Better Auth (`emailOTP` + password recovery) is the proposed M3 approach, not hand-rolled auth. Before writing M3 auth code, verify the chosen stable version's supported settings, rate/attempt limits, password-reset session revocation behavior, and MongoDB adapter requirements against official documentation.
- **Proxy & Cookie Verification (M4):** Treat Vercel/Render same-origin `/api/*` proxying and cookie behavior as something to verify in real desktop and mobile browsers—never as an assumed guarantee. Never silently open Atlas IP access to `0.0.0.0/0`.
- **No Guest Links in MVP:** Do not build guest sharing in M0–M4; optional limited guest viewing is strictly post-MVP and disabled until separately approved.
- **Windows Tooling:** Use PowerShell-compatible commands only.

## Mandatory Checkpoint Discipline
After every approved slice or milestone, update `docs/HANDOFF.md` with:
- Date and completed slice
- Confirmed decisions and any deviations requiring review
- Exact list of files created or modified
- Exact commands actually run (typecheck, lint, build, unit/integration/e2e tests) and their observed pass/fail output (never claim tests passed if they were not run)
- Blockers, unverified assumptions, and the exact next proposed slice