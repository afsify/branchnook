# BranchNook — Phased Roadmap

Each milestone is gated by explicit user approval and a `docs/HANDOFF.md` review in Gemini. Strictly zero spend for local milestones (M0–M3); no paid services, domain purchases, hosted deploys, or real-family access until separately approved.

## Milestone 0: Preflight & Minimal Local Scaffold
- [ ] **M0.1 Read-Only Preflight (No Writes):** Verify exact working directory (`BranchNook`), existing files (including whether Git is initialized), Node, npm, and Git versions. Confirm all four starter docs exist (report if any is missing and stop). Propose exact M0.2 files, packages, commands, and pass criteria, then stop for approval.
- [ ] **M0.2 Minimal Local Scaffold (After Approval):** Create npm workspaces (`apps/web`, `apps/api`), TypeScript/ESLint/Vitest config, `.gitignore`, `.env.example`, a simple warm-ivory styled web shell, and a minimal API `/api/healthz` endpoint. **No database, auth, email, hosted Git repo, or deployment yet.**
- **Exit Gate:** `npm run dev`, `npm run build`, `npm run typecheck`, and `npm run test` pass locally.

## Milestone 1: Polished Local Tree (Fictional Data, No Auth/DB)
- [ ] **1.1 Graph & Layout Engine:** Pure `buildRenderGraph` (synthetic union nodes, two parents, partners, zero duplicate person nodes) + ELK layered layout + unit tests using valid generated MongoDB-format IDs.
- [ ] **1.2 Canvas & Theme:** Warm ivory/forest green/muted amber tokens, Malayalam-safe typography, Person cards, collapse/expand with reduced-motion-safe branch draw, fictional 3-generation seed (Latin + Malayalam).
- [ ] **1.3 Responsive UX & Accessibility:** Desktop Details/Edit side panel, mobile Bottom Sheet, visible 44×44px touch zoom controls, Unicode search + center, viewport/focus preservation, accessible `Tree | List` view, and Empty/Loading/Error/Long-name/Dense states.
- **Exit Gate:** Demo-ready locally on laptop and mobile viewport; unit and browser smoke tests for pan/search/card/reduced-motion/keyboard/list view pass.

## Milestone 2: Local Persistence & Graph Integrity (Loopback Only, Fictional Data)
- [ ] **2.1 Local Loopback API & Data Layer:** Bind Express strictly to `127.0.0.1` (no network exposure before auth). Mongoose models & indexes (`family_spaces`, `people`, `relationships`) with valid generated `ObjectId` fixtures and fictional seed script.
- [ ] **2.2 Transactional Integrity & Safe Archive/Restore:** Year/lifeStatus validation, self-link/cross-family/duplicate guards, optimistic concurrency (`version`), transactional ancestry cycle prevention + MongoDB write-conflict retry semantics verified on a transaction-capable MongoDB setup, and safe archive (incident-edge count preview, unlink-only) + card-only restore.
- [ ] **2.3 Live Tree CRUD (Card-First Data Entry):** Wire web UI to REST API starting with one local add-and-save flow first, using a card-first flow (`Add first person`, `Add relative`, plain-language relationship preview, link existing person, and no invented parents for parentless siblings).
- **Exit Gate:** Three-generation branch survives full refresh; unknown years stay `null`; all transactional cycle, write-conflict retry, concurrency, and archive/restore integration tests pass on a transaction-capable MongoDB setup.

## Milestone 3: Private Auth, Single-Owner RBAC, Signed-In Invites & Person-Card Association
- [ ] **3.1 Auth Doc Verification & Local Mailpit Setup:** Verify chosen stable Better Auth version against official docs (settings, OTP expiry/attempt/resend limits, password-reset session revocation, MongoDB adapter requirements). Wire `emailOTP` signup verification (email+OTP with no phone numbers), login/logout, and password reset using Mailpit (or local test mailbox) with zero live email.
- [ ] **3.2 Single-Owner RBAC & Isolation:** `memberships` collection, private saved Family Spaces, server-side `requireAuth` and `requireSpaceRole`, block sole owner from leaving/revocation, Space Switcher, strict cross-space denial, `Cache-Control: no-store, private`, redacted logs (no secrets/tokens/OTPs/PII).
- [ ] **3.3 Invites & Optional Person-Card Association:** Owner-only email-bound expiring revocable single-use invites (SHA-256 hash); atomic acceptance creating/reactivating membership without creating a Person record or silently changing an existing member's role; owner-managed 1:1 optional `linkedPersonId` (same space, non-archived, grants no permissions, cleared on member revocation or card archive); space JSON export and safe deletion.
- **Exit Gate:** Integration + browser smoke tests pass for: signup OTP & reset without log leaks; RBAC & cross-family isolation; wrong-email, expired, replayed, and concurrently accepted invites; duplicate memberships; duplicate and cross-family person links; invite acceptance without creating a card; revocation and archive unlink behavior.

## Milestone 4: Separately Approved Hosted Preview (Fictional Data Only)
- [ ] **4.1 Pre-Deploy Preflight & Vendor Verification:** Verify current official free-tier terms and limits for Vercel, Render, MongoDB Atlas (isolated Atlas test option with local fallback), and live email sender/domain/OTP options (Mailpit -> Resend only if separately approved, strict zero spend unless approved). Confirm narrowest workable Atlas network setup (no silent `0.0.0.0/0`). Keep local-only fallback if constraints block safe hosting.
- [ ] **4.2 Separate Preview Environment:** Provision preview-only DB and distinct secrets; configure public homepage with fictional tree preview + signup/login buttons, `/api/readyz`, cold-start UI feedback, `robots.txt` / `noindex`, PWA at hosted preview, and candidate same-origin `/api/*` proxy.
- [ ] **4.3 Real-Browser Verification Gate:** Verify actual cookie/session behavior on both a real desktop browser and a real mobile browser (do not assume cross-site or proxy cookies work without testing). Run full acceptance suite with fictional data only.
- **Exit Gate:** All Go-Live Gate checks verified and signed off in `docs/HANDOFF.md` before any real-family access or live invites are authorized.

## Post-MVP (Excluded from M0–M4; Disabled Until Separately Approved)
- **Future Tree Views:** `Full Tree`, `Direct Line` (through a chosen parent path), and `Line & Siblings` (siblings at each ancestor generation with their descendant branches collapsed until opened), using the same saved people with zero duplicate records and no zoom-based changing of relatives.
- **Preservation & Change History (Post-M3):** Owner-controlled `"Lock verified details"` (no auto-lock by age, server-enforced, editor correction suggestion, owner-only unlock; adding new relatives remains allowed while details/archiving/unlinking are protected) plus change history and export.
- **Limited Guest Viewing:** Owner-created unlisted anonymous revocable read-only link with pre-creation preview, explicit deceased-adult allowlist, separate zero-leakage server projection, expiry/immediate revocation, `noindex`/`no-store`/`no-referrer`, and no-log token handling.
  - **Required Acceptance Tests (when built):** Anonymous view succeeds without login; all write/export endpoints rejected for guest; omitted living/child/unknown people leak zero nodes, edges, placeholders, counts, or search hits; expired link returns generic unavailable page; revoked link immediately returns generic unavailable page on fresh request; non-owners cannot create/view/revoke guest links.
- **Future Multi-Space, Governance & Admin Milestones (Separate Post-MVP Phases):**
  - **My Families & Verified-Email Invites / Review Queue:** Enhanced Family Spaces switcher (`My Families`), verified-email Owner/Editor/Viewer invites, and an owner-moderated correction/review queue for suggested edits.
  - **Account-Level Appearance:** Persist user theme (`Light | Dark | System`) and palette (`Forest | Indigo | Terracotta`) preferences at the account level across devices.
  - **Cross-Family Visibility:** Opt-in, explicitly scoped visibility across connected Family Spaces without duplicating canonical people or leaking private space data.
  - **Aggregate-Only Platform Admin Dashboard:** Read-only aggregate counts (spaces, active members, health metrics) with zero access to private family tree records, personal details, or user emails.