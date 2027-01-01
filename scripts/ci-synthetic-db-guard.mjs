/**
 * Private proposal for a future synthetic-only BranchNook CI qualification.
 * This module is NOT wired to a workflow or a test. Importing it performs no
 * filesystem/network/database operations. The reviewed CI launcher must create,
 * own and verify a disposable single-node Mongo replica set before using it.
 */
export const SYNTHETIC_TEST_FILES = Object.freeze([
  "src/auth/authSecret.test.ts",
  "src/services/platformStatsService.test.ts",
  "src/services/platformSubscriptionsService.test.ts",
  "src/services/inviteAndMemberService.test.ts",
  "src/services/keepsakeService.test.ts",
]);

const EXPECTED_REPOSITORY = "afsify/branchnook";
const EXPECTED_REF = "refs/heads/ci/full-app-qualification";

function demand(condition, code) {
  if (!condition) throw new Error(`Synthetic qualification refused: ${code}`);
}

function positiveDecimal(value) {
  return typeof value === "string" && /^[1-9][0-9]{0,19}$/.test(value);
}

/**
 * These runner fields are accidental-execution guards, not authentication.
 * The actual workflow must use a GitHub-hosted runner, push-only exact branch
 * trigger and read-only contents permission; a trusted reviewed tree is required.
 */
export function assertSyntheticCiContext(env) {
  demand(env.CI === "true" && env.GITHUB_ACTIONS === "true", "github-ci-only");
  demand(env.RUNNER_ENVIRONMENT === "github-hosted", "hosted-runner-only");
  demand(env.GITHUB_REPOSITORY === EXPECTED_REPOSITORY, "repository-mismatch");
  demand(env.GITHUB_REF === EXPECTED_REF, "branch-mismatch");
  demand(env.GITHUB_EVENT_NAME === "push", "push-only");
  demand(positiveDecimal(env.GITHUB_RUN_ID), "invalid-run-id");
  demand(positiveDecimal(env.GITHUB_RUN_ATTEMPT), "invalid-attempt");
}

/**
 * Reject ambient configured service endpoints/credentials before provisioning.
 * Do NOT echo values or even accept seemingly harmless preexisting URI values.
 */
export function assertNoAmbientServices(env) {
  for (const key of [
    "MONGODB_URI", "TEST_MONGODB_URI", "DATABASE_URL",
    "BETTER_AUTH_SECRET", "BETTER_AUTH_URL",
    "APP_ORIGIN", "TRUSTED_ORIGINS",
    "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD",
    "PLATFORM_OPERATOR_USER_ID",
  ]) {
    demand(env[key] === undefined, "ambient-service-config");
  }
}

/**
 * Port is chosen by the trusted launcher for its own local Mongo container.
 * Nonce is freshly created by crypto.randomBytes(8).toString("hex").
 * No caller-provided URI accepted. No default fallback.
 */
export function deriveDisposableMongoConfig(env, { nonce, port }) {
  assertSyntheticCiContext(env);
  demand(typeof nonce === "string" && /^[a-f0-9]{16}$/.test(nonce), "invalid-nonce");
  demand(Number.isInteger(port) && port >= 49152 && port <= 65535, "invalid-port");
  const runId = env.GITHUB_RUN_ID;
  const attempt = env.GITHUB_RUN_ATTEMPT;
  // Mongo database name <= 63 bytes; run/attempt stay bounded explicitly.
  const dbName = `bnci_${runId}_${attempt}_${nonce}`;
  demand(dbName.length <= 63, "db-name-too-long");
  // Replica set identifier, unlike DB name, deliberately includes no run id.
  const replicaSet = `bnci_${nonce}`;
  const uri = `mongodb://127.0.0.1:${port}/${dbName}?replicaSet=${replicaSet}&directConnection=true`;
  return Object.freeze({ runId, attempt, nonce, port, dbName, replicaSet, uri });
}

/**
 * NO generic env spread. Secret must be a freshly generated 32-byte hex value
 * delivered in-memory by the trusted launcher and never printed or persisted.
 * Nonsecret runner metadata is copied explicitly.
 */
export function buildSyntheticTestEnv(base, config, secret) {
  assertSyntheticCiContext(base);
  assertNoAmbientServices(base);
  const expected = deriveDisposableMongoConfig(base, config);
  demand(config.uri === expected.uri, "uri-mismatch");
  demand(typeof secret === "string" && /^[a-f0-9]{64}$/.test(secret), "invalid-test-secret");
  const child = {};
  for (const key of [
    "PATH", "HOME", "TMPDIR", "LANG", "LC_ALL",
    "CI", "GITHUB_ACTIONS", "RUNNER_ENVIRONMENT", "GITHUB_REPOSITORY",
    "GITHUB_REF", "GITHUB_EVENT_NAME", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT",
  ]) {
    if (typeof base[key] === "string") child[key] = base[key];
  }
  return Object.freeze({
    ...child,
    NODE_ENV: "test",
    TEST_MONGODB_URI: expected.uri,
    MONGODB_URI: expected.uri,
    BETTER_AUTH_SECRET: secret,
    BRANCHNOOK_SYNTHETIC_NONCE: expected.nonce,
    BRANCHNOOK_SYNTHETIC_PORT: String(expected.port),
  });
}

/**
 * Proposed mandatory test-only pre-connect and pre-cleanup guard. Each migrated
 * destructive suite must use its returned URI, never its old default fallback.
 * Verify the connected db namespace and the owned Mongo instance independently
 * in the launcher before any destructive test. This helper does not do so.
 */
export function requireSyntheticMongoUri(env) {
  assertSyntheticCiContext(env);
  demand(env.NODE_ENV === "test", "test-environment-only");
  const rawPort = env.BRANCHNOOK_SYNTHETIC_PORT;
  demand(typeof rawPort === "string" && /^[0-9]{5}$/.test(rawPort), "invalid-port");
  const config = deriveDisposableMongoConfig(env, {
    nonce: env.BRANCHNOOK_SYNTHETIC_NONCE,
    port: Number(rawPort),
  });
  demand(env.TEST_MONGODB_URI === config.uri, "test-uri-mismatch");
  demand(env.MONGODB_URI === config.uri, "app-uri-mismatch");
  demand(typeof env.BETTER_AUTH_SECRET === "string" && /^[a-f0-9]{64}$/.test(env.BETTER_AUTH_SECRET), "test-secret-missing");
  return config.uri;
}

export function assertExactSyntheticFileList(files) {
  demand(Array.isArray(files), "test-list-missing");
  const expected = SYNTHETIC_TEST_FILES;
  demand(files.length === expected.length, "test-list-mismatch");
  demand(files.every((path, index) => path === expected[index]), "test-list-mismatch");
}
