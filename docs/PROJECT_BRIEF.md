# BranchNook — Project Brief

## Vision
BranchNook is a private, invite-only, interactive family-tree web application built around a calm, legible branching diagram rather than a social feed or dashboard. Each adult signs in with their own email account and can belong to multiple isolated Family Spaces (one tree per space in MVP). People on the tree are plain data records—never login accounts or automatic email recipients.

## Product, Privacy & Access Rules (MVP)
- **Tenant Isolation:** Every tree belongs to one private Family Space. Never link or merge spaces. **No guest links in MVP; optional limited post-MVP guest viewing** (defined below and disabled until separately approved). No public directory or shared family accounts.
- **Single-Owner RBAC (v1):** Exactly one `owner` per Family Space, plus `editor` and `viewer`.
  - `owner`: full tree editing, view/manage members and invites, link/unlink optional person-card associations, rename/export/delete space. The sole owner is blocked from leaving or being revoked. Do not build co-owner or ownership transfer in v1.
  - `editor`: add, edit, archive, and restore people; add and remove relationships. Cannot manage members, invites, or space lifecycle.
  - `viewer`: read-only access to tree, list view, search, and person details.
  - Permissions are enforced server-side on every request and depend strictly on active membership—never on a family-tree record.
- **Person Records (MVP):** Required `displayName` (full Unicode, including Malayalam), optional `birthYear` (`number | null`), optional `deathYear` (`number | null`), explicit `lifeStatus` (`living | deceased | unknown`), optional `place` (town/region only). Never invent dates, coerce unknown years to `0`, or infer deceased status. No exact addresses, maps, photos, uploads, government IDs, medical details, or child accounts in MVP.
- **Relationships (MVP):** Directed `parent_child` (`kind: unspecified | adoptive`) and unique non-directional `partner`. Step-parents are represented implicitly through a parent's `partner` edge; explicit step/guardian/foster edge types are post-MVP. Do not force gender, marriage, or rigid family structures. Enforce no self-links, no duplicate edges, no cross-family links, valid year/status order, and transaction-backed ancestry cycle prevention.
- **Safe Archive & Restore:** Archiving a person sets `isArchived: true` and removes only that person's incident edges (showing the exact number of links to be removed before confirmation). All other records and descendant branches remain intact with no automatic replacement links. An archived card can be restored (`isArchived: false`), restoring only the card itself—it never silently restores previously removed links.
- **Signed-In Invites & Optional Person-Card Association (M3):**
  - Only the `owner` creates an email-bound, expiring, revocable, single-use invite (storing only a SHA-256 token hash).
  - An existing user signs in, or a new adult signs up and verifies the invited email address.
  - Acceptance atomically creates or reactivates the permitted membership, never creates a Person record, and never silently changes an existing active member's role.
  - A member may remain unlinked (`linkedPersonId: null`). After acceptance, the owner can optionally associate the membership with one existing, eligible, non-archived Person record in the same Family Space, or unlink it.
  - Enforce at most one active membership per linked Person within a space in v1. Never guess a match by name or email. Linking grants zero permissions.
  - Lifecycle: revoking a member clears `linkedPersonId` while keeping the Person card intact on the tree; archiving a linked Person clears `linkedPersonId` on the referencing membership (member keeps space access; restoring the card later does not silently re-link the membership).

## Optional Post-MVP Scope: Limited Guest Viewing (NOT M0–M4)
Guest viewing is excluded from M0–M4 and remains disabled until separately approved. When eventually designed and built:
- **Nature:** Unlisted, anonymous, read-only view—not an invite, not a membership, and not a public directory.
- **Owner-Only Creation & Preview:** Only the space `owner` can create a guest link, and only after previewing the exact projected data it will expose.
- **Strict Explicit Allowlist:** Include only explicitly allowlisted **deceased adult** Person records with minimal fields (such as `displayName` and optional `birthYear`/`deathYear`). Exclude all living people, children, records with unknown `lifeStatus` or unknown adulthood, addresses/places beyond approved minimal fields, logins, contact details, notes, and any private metadata.
- **Zero-Leakage Server Projection:** Serve from a dedicated server-side guest projection—never return the private tree payload and filter in the browser. Never return an edge, placeholder node, hidden count, or search result that reveals an omitted person.
- **Controls & Hardening:** Mandatory expiry, immediate revocation for new/fresh requests, and a generic unavailable page for invalid, expired, or revoked tokens. No guest mutations, export, search-engine indexing (`noindex, nofollow`), shared caching (`Cache-Control: no-store`), or third-party tracking. Keep share tokens out of server logs and strip referrers (`Referrer-Policy: no-referrer`). State clearly in the owner UI that copies or screenshots already taken by guests cannot be recalled.

## Visual, UX & Technical Direction
- **Theme:** Warm Ivory (`#FAF7F2`), Deep Forest Green (`#1E3A2F`), Muted Amber (`#C88A3B`), Crisp White cards; include `Noto Sans Malayalam` in the font stack.
- **Tree Engine:** React Flow (`@xyflow/react`) + ELK (`elkjs`) layered layout using synthetic in-memory Union junction nodes to render partners and two-parent families without duplicating Person records.
- **Desktop, Mobile & A11y:** Desktop airy canvas + right Details/Edit panel; mobile touch pan/pinch + visible 44×44px zoom controls + Bottom Sheet; accessible `Tree | List` view toggle; subtle branch-expand animation disabled under `prefers-reduced-motion: reduce`; preserve focus and viewport across edits; explicit Empty, Loading, Error, Long-name, and Dense-tree states.
- **Stack:** Monorepo with npm workspaces (`apps/web`, `apps/api`, `docs/`): React + Vite + TypeScript, Node.js + Express + TypeScript, MongoDB/Mongoose. Proposed M3 auth: Better Auth (`emailOTP` + password recovery, verified against official docs prior to coding) with local Mailpit. Zero spend for local development; live email sender/domain/OTP delivery deferred to pre-M4 preflight.

## Strict Non-Goals (MVP)
No chat, social feed, photos/uploads, maps/exact addresses, government IDs, medical data, child accounts, guest links in M0–M4, co-owners/ownership transfer, real-time sync, microservices, GEDCOM import, Google OAuth, per-login 2FA, or payments.