import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SYNTHETIC_TEST_FILES,
  assertSyntheticCiContext,
  assertNoAmbientServices,
  deriveDisposableMongoConfig,
  buildSyntheticTestEnv,
  requireSyntheticMongoUri,
  assertExactSyntheticFileList,
} from "../../scripts/ci-synthetic-db-guard.mjs";

// These are constants in a pure unit test, not current process environment,
// live runner attestations, credentials, connections, or actual disposable DBs.
const context = Object.freeze({
  CI: "true",
  GITHUB_ACTIONS: "true",
  RUNNER_ENVIRONMENT: "github-hosted",
  GITHUB_REPOSITORY: "afsify/branchnook",
  GITHUB_REF: "refs/heads/ci/full-app-qualification",
  GITHUB_EVENT_NAME: "push",
  GITHUB_RUN_ID: "24680",
  GITHUB_RUN_ATTEMPT: "2",
});
const nonce = "0123456789abcdef";
const port = 53001;
const dbName = "bnci_24680_2_0123456789abcdef";
const replicaSet = "bnci_0123456789abcdef";
const uri = "mongodb://127.0.0.1:53001/bnci_24680_2_0123456789abcdef?replicaSet=bnci_0123456789abcdef&directConnection=true";
const fixtureSecret = "a".repeat(64); // Unusable outside this in-memory test.
const exactFiles = Object.freeze([
  "src/auth/authSecret.test.ts",
  "src/services/platformStatsService.test.ts",
  "src/services/platformSubscriptionsService.test.ts",
  "src/services/inviteAndMemberService.test.ts",
  "src/services/keepsakeService.test.ts",
]);

const config = () => deriveDisposableMongoConfig(context, { nonce, port });
const child = () => buildSyntheticTestEnv(context, config(), fixtureSecret);
function refuses(fn, reason) {
  assert.throws(fn, {
    name: "Error",
    message: `Synthetic qualification refused: ${reason}`,
  });
}
function withField(object, key, value) {
  return { ...object, [key]: value };
}

test("accepts only exact synthetic CI context and preserves the input", () => {
  const prior = { ...context };
  assert.doesNotThrow(() => assertSyntheticCiContext(context));
  assert.deepEqual(context, prior);
});

test("rejects missing/wrong CI context and noncanonical run identifiers", () => {
  const denied = [
    ["CI", undefined, "github-ci-only"],
    ["CI", "false", "github-ci-only"],
    ["GITHUB_ACTIONS", undefined, "github-ci-only"],
    ["GITHUB_ACTIONS", "false", "github-ci-only"],
    ["RUNNER_ENVIRONMENT", undefined, "hosted-runner-only"],
    ["RUNNER_ENVIRONMENT", "self-hosted", "hosted-runner-only"],
    ["GITHUB_REPOSITORY", "fictional/example", "repository-mismatch"],
    ["GITHUB_REPOSITORY", undefined, "repository-mismatch"],
    ["GITHUB_REF", "refs/heads/main", "branch-mismatch"],
    ["GITHUB_REF", "refs/heads/ci/synthetic-db-guard", "branch-mismatch"],
    ["GITHUB_REF", undefined, "branch-mismatch"],
    ["GITHUB_EVENT_NAME", "pull_request", "push-only"],
    ["GITHUB_EVENT_NAME", "workflow_dispatch", "push-only"],
    ["GITHUB_EVENT_NAME", undefined, "push-only"],
    ["GITHUB_RUN_ID", "", "invalid-run-id"],
    ["GITHUB_RUN_ID", "0", "invalid-run-id"],
    ["GITHUB_RUN_ID", "024680", "invalid-run-id"],
    ["GITHUB_RUN_ID", "-1", "invalid-run-id"],
    ["GITHUB_RUN_ID", "1".repeat(21), "invalid-run-id"],
    ["GITHUB_RUN_ID", 24680, "invalid-run-id"],
    ["GITHUB_RUN_ATTEMPT", undefined, "invalid-attempt"],
    ["GITHUB_RUN_ATTEMPT", "02", "invalid-attempt"],
    ["GITHUB_RUN_ATTEMPT", "0", "invalid-attempt"],
    ["GITHUB_RUN_ATTEMPT", "1e2", "invalid-attempt"],
  ];
  for (const [key, value, reason] of denied) {
    refuses(() => assertSyntheticCiContext(withField(context, key, value)), reason);
  }
});

test("rejects every preconfigured service field including empty strings", () => {
  const forbidden = [
    "MONGODB_URI", "TEST_MONGODB_URI", "DATABASE_URL",
    "BETTER_AUTH_SECRET", "BETTER_AUTH_URL",
    "APP_ORIGIN", "TRUSTED_ORIGINS",
    "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD",
    "PLATFORM_OPERATOR_USER_ID",
  ];
  assert.doesNotThrow(() => assertNoAmbientServices(context));
  for (const key of forbidden) {
    for (const value of ["", "synthetic-placeholder"]) {
      refuses(() => assertNoAmbientServices(withField(context, key, value)), "ambient-service-config");
      refuses(() => buildSyntheticTestEnv(withField(context, key, value), config(), fixtureSecret), "ambient-service-config");
    }
  }
  refuses(
    () => assertNoAmbientServices(withField(context, "TEST_MONGODB_URI", uri)),
    "ambient-service-config",
  );
});

test("derives only the exact bounded loopback replica and database without fallback", () => {
  const result = config();
  assert.deepEqual(result, {
    runId: "24680", attempt: "2", nonce, port, dbName, replicaSet, uri,
  });
  assert.ok(Object.isFrozen(result));
  const maximum = deriveDisposableMongoConfig({
    ...context,
    GITHUB_RUN_ID: "12345678901234567890",
    GITHUB_RUN_ATTEMPT: "98765432109876543210",
  }, { nonce, port: 65535 });
  assert.equal(maximum.dbName, "bnci_12345678901234567890_98765432109876543210_0123456789abcdef");
  assert.equal(maximum.dbName.length, 63);
  assert.equal(maximum.uri,
    "mongodb://127.0.0.1:65535/bnci_12345678901234567890_98765432109876543210_0123456789abcdef?replicaSet=bnci_0123456789abcdef&directConnection=true");
});

test("refuses malformed nonce, wrong type, and out-of-range/ambiguous ports", () => {
  for (const bad of [undefined, null, "", "0".repeat(15), "0".repeat(17), "g".repeat(16), "A".repeat(16), 123]) {
    refuses(() => deriveDisposableMongoConfig(context, { nonce: bad, port }), "invalid-nonce");
  }
  for (const bad of [undefined, null, -1, 0, 27017, 49151, 65536, 53001.5, "53001", NaN, Infinity]) {
    refuses(() => deriveDisposableMongoConfig(context, { nonce, port: bad }), "invalid-port");
  }
  assert.equal(deriveDisposableMongoConfig(context, { nonce, port: 49152 }).port, 49152);
});

test("child environment is explicitly allowlisted, frozen, and cannot inherit arbitrary fields", () => {
  const base = Object.freeze({
    ...context,
    PATH: "/synthetic/bin",
    HOME: "/synthetic/home",
    TMPDIR: "/synthetic/tmp",
    LANG: "C",
    LC_ALL: "C",
    GH_TOKEN: "never-copy-fixture",
    NODE_OPTIONS: "never-copy-fixture",
    BASH_ENV: "never-copy-fixture",
    NPM_CONFIG_USERCONFIG: "never-copy-fixture",
    UNUSED_SETTING: "never-copy-fixture",
  });
  const expected = {
    ...context,
    PATH: "/synthetic/bin",
    HOME: "/synthetic/home",
    TMPDIR: "/synthetic/tmp",
    LANG: "C",
    LC_ALL: "C",
    NODE_ENV: "test",
    TEST_MONGODB_URI: uri,
    MONGODB_URI: uri,
    BETTER_AUTH_SECRET: fixtureSecret,
    BRANCHNOOK_SYNTHETIC_NONCE: nonce,
    BRANCHNOOK_SYNTHETIC_PORT: "53001",
  };
  const prior = { ...base };
  const result = buildSyntheticTestEnv(base, config(), fixtureSecret);
  assert.deepEqual(result, expected);
  assert.ok(Object.isFrozen(result));
  assert.deepEqual(base, prior);
  assert.equal(requireSyntheticMongoUri(result), uri);
});

test("rejects caller-supplied alternate URI and missing or malformed in-memory test secret", () => {
  const altered = [
    undefined,
    "",
    uri.replace("127.0.0.1", "localhost"),
    uri.replace("127.0.0.1", "example.invalid"),
    uri.replace(":53001", ":53002"),
    uri.replace(dbName, "ordinary"),
    uri.replace(replicaSet, "other-set"),
    uri.replace("directConnection=true", "directConnection=false"),
  ];
  for (const candidate of altered) {
    refuses(() => buildSyntheticTestEnv(context, { ...config(), uri: candidate }, fixtureSecret), "uri-mismatch");
  }
  for (const bad of [undefined, null, "", "a".repeat(63), "a".repeat(65), "G".repeat(64), "A".repeat(64), 123]) {
    refuses(() => buildSyntheticTestEnv(context, config(), bad), "invalid-test-secret");
  }
});

test("pre-connect gate refuses missing runtime attestations and non-test environments", () => {
  const good = child();
  assert.equal(requireSyntheticMongoUri(good), uri);
  refuses(() => requireSyntheticMongoUri(withField(good, "NODE_ENV", "production")), "test-environment-only");
  refuses(() => requireSyntheticMongoUri(withField(good, "NODE_ENV", undefined)), "test-environment-only");
  refuses(() => requireSyntheticMongoUri(withField(good, "BRANCHNOOK_SYNTHETIC_NONCE", "not-a-nonce")), "invalid-nonce");
  for (const bad of [undefined, "", "53001.0", "053001", "27017", "65536", "00000"]) {
    refuses(() => requireSyntheticMongoUri(withField(good, "BRANCHNOOK_SYNTHETIC_PORT", bad)), "invalid-port");
  }
  refuses(() => requireSyntheticMongoUri(withField(good, "GITHUB_REF", "refs/heads/main")), "branch-mismatch");
});

test("pre-connect gate refuses every alternate target in either URI field, and malformed secret", () => {
  const good = child();
  const badUris = [
    undefined, "",
    uri.replace("127.0.0.1", "localhost"),
    uri.replace("127.0.0.1", "example.invalid"),
    uri.replace("127.0.0.1", "fixture:placeholder@127.0.0.1"),
    uri.replace("mongodb://", "mongodb+srv://"),
    uri.replace(":53001", ":53002"),
    uri.replace(dbName, "other-db"),
    uri.replace(replicaSet, "other-set"),
    uri.replace("directConnection=true", "directConnection=false"),
    uri + "&extra=1",
  ];
  for (const bad of badUris) {
    refuses(() => requireSyntheticMongoUri(withField(good, "TEST_MONGODB_URI", bad)), "test-uri-mismatch");
    refuses(() => requireSyntheticMongoUri(withField(good, "MONGODB_URI", bad)), "app-uri-mismatch");
  }
  for (const bad of [undefined, "", "a".repeat(63), "A".repeat(64), 123]) {
    refuses(() => requireSyntheticMongoUri(withField(good, "BETTER_AUTH_SECRET", bad)), "test-secret-missing");
  }
});

test("exact ordered allowlist rejects omission, duplication, traversal, reordering and demo suites", () => {
  assert.deepEqual(SYNTHETIC_TEST_FILES, exactFiles);
  assert.ok(Object.isFrozen(SYNTHETIC_TEST_FILES));
  assert.doesNotThrow(() => assertExactSyntheticFileList([...exactFiles]));
  refuses(() => assertExactSyntheticFileList(undefined), "test-list-missing");
  refuses(() => assertExactSyntheticFileList(exactFiles.join(" ")), "test-list-missing");
  for (const bad of [[], exactFiles.slice(1), [...exactFiles, "src/auth/auth.test.ts"]]) {
    refuses(() => assertExactSyntheticFileList(bad), "test-list-mismatch");
  }
  for (const bad of [
    [...exactFiles].reverse(),
    [...exactFiles.slice(0, -1), exactFiles[0]],
    [...exactFiles.slice(0, -1), "src/auth/auth.test.ts"],
    [...exactFiles.slice(0, -1), "src/services/treeService.test.ts"],
    [...exactFiles.slice(0, -1), "../private-fixture.test.ts"],
  ]) {
    refuses(() => assertExactSyntheticFileList(bad), "test-list-mismatch");
  }
});
