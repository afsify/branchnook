# Synthetic database guard: isolated unit qualification

**Scope:** This addition-only candidate tests a new pure safety guard in isolation. No full-app qualification, application runtime changes, user data, private fixtures, existing source migration, Docker, Mongo, SMTP, credentials, dependency installs, browser tests or deployment. All previous full-app/privacy/runtime HOLDs remain.

- Parent: `64e66ad5647096410f5c2a86a278f8bfe5202d0f` (public main).
- Intended branch: `ci/synthetic-db-guard`, not main, demo candidate or full-app qualification.
- Workflow: push only on this branch, repository/event/branch job guard, hosted Ubuntu runner, contents read only, pinned checkout v4.2.2 with credentials not persisted. It requires exactly one commit and exactly four new files atop the parent. It runs **only** dependency-free `node --test tests/synthetic/ci-synthetic-db-guard.test.mjs` using preinstalled Node 20+; no setup or install and no broad suite.
- Ten deterministic unit cases use explicit in-memory synthetic environment objects, fixed nonsecret sentinel strings, and independent expected URI/namespace/path outputs. They do not inspect current service environment or contact any service. The unit-only runner branch is intentionally not accepted by the guard's future runtime context validator; the tests pass a separate fictional context object.

## Negative-case coverage
Wrong/missing CI/runner/repository/ref/event, malformed run/attempt, inherited configured service fields (including blank and loopback URI), invalid nonce/port and namespace boundaries, alternate URI/host/database/replica or extra query, missing/malformed test secret, disallowed runtime mode, conflicting app/test URI, arbitrary inherited environment fields, and missing/reordered/extra/duplicate/traversing test paths. Outputs must match explicit values and objects must be frozen.

## Future full-app prerequisite, NOT qualified by this unit suite
The guard does not create or verify a Docker container, connect to a database, prove runner authenticity, or prevent arbitrary application code from bypassing it. A separately reviewed, hermetic hosted launcher must provision and independently verify ownership, pinned image digest, random replica set, primary readiness, loopback URI and exact disposable database namespace before each destructive suite; it must pass generated test-only secret in memory, reject ambient config and clean only its own verified container. Test-only pre-connect and pre-cleanup integration must remove old unsafe fallbacks. Actual app auth fix, broader synthetic fixture provenance, demo dependency, browser and PDF/modal qualification remain HOLD.

**Current status before authorization:** New files source-reviewed and manifest-verified only. Actual tests NOT RUN. No branch/CI submission, no changes to original Windows checkout, main, deployment or spending. One exact parent/additions-only candidate and one CI run require root authorization.
