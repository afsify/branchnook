# Fail-closed auth secret configuration prerequisite (unit-only candidate)

**Status:** standalone new parser source and tests only. No integration into existing auth runtime, no real auth instance, OTP, signing, credentials, user/session data, database, dependency installs, app build, Docker, deployment or actual production change. Full-app qualification remains HOLD.

## Source and scope

- Exact public parent: probe-green `0d87e2848125d398ab15c27bc897b5dd84d49301`, tree `a3052d035b0c81dfde3dd3d98e05e7dabbdd0151`.
- Read-only audit of the existing public auth file (blob `1ed81b528159d4a7e580f97cebe01657bd39ac71`) verified it resolves the environment value in an existing resolver and passes that result to the library constructor. Its currently public resolver includes a non-production default and is not a complete length/whitespace fail-closed gate. That file stays unchanged: no original fallback value was retained or used; do not execute it for this qualification.
- [Better Auth installation documentation](https://better-auth.com/docs/installation) calls for a high-entropy secret of at least 32 characters. This candidate enforces a shape/length prerequisite, not entropy and not rotation. No default secret, aliases, or production-mode exception. The parser accepts only an explicit own data property with the exact name `BETTER_AUTH_SECRET`, a string at least 32 UTF-16 code units long and without leading/trailing whitespace. It returns the original value, never normalizes, coerces, caches, logs, or reads process.env. Typed module declaration is for future reviewed integration; typechecking is not part of this unit-only CI.
- Generic stable error code `AUTH_SECRET_INVALID`, message never echoes input or caught descriptor errors. Tests use fixed synthetic placeholder strings entirely in memory, not configured credentials.

## Qualification boundary

Proposed branch `ci/auth-secret-config` only, exact parent and exactly five additions. Hosted push-only workflow with strict branch/repository/event, contents read-only, pinned checkout, preinstalled Node 20+ and no installs. Run only nine deterministic node:test cases of the new standalone parser: boundary and exact return, all runtime modes without fallback, missing/blank/padded/short/nonstring rejection, aliases/inherited properties, accessor not invoked, generic error redaction and uncached/unmutated value. No app imports (except this newly added standalone parser), original auth resolver, prior Mongo probe, SMTP or actual secret access. Actual tests not run before root authorization.

## Future actual-app gate (not completed)

A separately reviewed app candidate must integrate the parser before constructing Better Auth, pass the exact validated value to `secret`, remove the old fallback, and verify startup fails closed across all modes. Explicit fresh test-only signing config must be applied in isolated hosted CI; real environment setup and key rotation require separate review, never use test sentinels. Reconcile the protected earlier correction and fixture privacy/ownership before any actual app source publication or integration CI. Guard/Mongo probe qualification is independent; no existing app fixture, real identity, demo seed, or production credential is used here. This new parser being green would not prove the existing auth implementation is secure or that full-app tests pass.
