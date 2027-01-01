import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REQUIRED_AUTH_SECRET_MIN_LENGTH, REQUIRED_AUTH_SECRET_ENV_NAME,
  AuthSecretConfigurationError, readRequiredAuthSecret,
} from "../../apps/api/src/auth/requiredAuthSecret.mjs";

// Public synthetic sentinel strings are used only for this pure test.
// Do not use either as a configured credential in any environment.
const min = "0123456789abcdef0123456789abcdef";
const long = "synthetic-fixture-not-a-real-secret-" + "x".repeat(32);
const message = "Authentication secret configuration is invalid.";
function rejects(fn) {
  assert.throws(fn, error => {
    assert.ok(error instanceof AuthSecretConfigurationError);
    assert.equal(error.name, "AuthSecretConfigurationError");
    assert.equal(error.code, "AUTH_SECRET_INVALID");
    assert.equal(error.message, message);
    return true;
  });
}

test("explicit config accepts the exact inclusive 32-character boundary without substitution", () => {
  assert.equal(REQUIRED_AUTH_SECRET_ENV_NAME, "BETTER_AUTH_SECRET");
  assert.equal(REQUIRED_AUTH_SECRET_MIN_LENGTH, 32);
  assert.equal(min.length, 32);
  assert.equal(readRequiredAuthSecret({ BETTER_AUTH_SECRET: min }), min);
  assert.equal(readRequiredAuthSecret({ BETTER_AUTH_SECRET: min + "x" }), min + "x");
  assert.equal(readRequiredAuthSecret({ BETTER_AUTH_SECRET: long }), long);
});

test("requires the same explicit value in production, development, test and missing modes", () => {
  for (const mode of ["production", "development", "test", "", undefined]) {
    const missing = { NODE_ENV: mode };
    rejects(() => readRequiredAuthSecret(missing));
    const env = { NODE_ENV: mode, BETTER_AUTH_SECRET: min };
    assert.equal(readRequiredAuthSecret(env), min);
  }
});

test("rejects absent, empty, whitespace-only, padded and short configured value", () => {
  for (const value of [
    undefined, "", " ", " ".repeat(40), "\t".repeat(32), "\n".repeat(32),
    min.slice(0, 31), " " + min, min + " ", "\t" + min, min + "\n",
    "\u00a0" + min, min + "\u00a0", "\ufeff" + min,
  ]) {
    rejects(() => readRequiredAuthSecret({ BETTER_AUTH_SECRET: value }));
  }
});

test("does not coerce nonstrings or accept malformed configuration inputs", () => {
  const wrongTypes = [
    null, 42, true, 123n, Symbol("fixture"), [], {},
    new String(min), Buffer.from(min), { toString: () => min },
  ];
  for (const value of wrongTypes) {
    rejects(() => readRequiredAuthSecret({ BETTER_AUTH_SECRET: value }));
  }
  for (const input of [undefined, null, true, 42, min, () => {}]) {
    rejects(() => readRequiredAuthSecret(input));
  }
});

test("only an own exact config name is accepted; alternate or inherited names are not fallbacks", () => {
  const alternatives = [
    { AUTH_SECRET: min },
    { BETTER_AUTH_SECRETS: min },
    { better_auth_secret: min },
    { authSecret: min },
    Object.create({ BETTER_AUTH_SECRET: min }),
    { BETTER_AUTH_SECRET: undefined, AUTH_SECRET: min },
  ];
  for (const env of alternatives) rejects(() => readRequiredAuthSecret(env));
  const withoutPrototype = Object.assign(Object.create(null), { BETTER_AUTH_SECRET: min });
  assert.equal(readRequiredAuthSecret(withoutPrototype), min);
});

test("a config accessor is refused without invoking or exposing it", () => {
  let getterCalls = 0;
  const accessor = Object.defineProperty({}, "BETTER_AUTH_SECRET", {
    get() { getterCalls += 1; return min; },
  });
  rejects(() => readRequiredAuthSecret(accessor));
  assert.equal(getterCalls, 0);
});

test("descriptor errors are converted to generic config errors, not leaked", () => {
  let trapCalls = 0;
  const fixtureText = "synthetic-private-error-marker";
  const inaccessible = new Proxy({}, {
    getOwnPropertyDescriptor() {
      trapCalls += 1;
      throw new Error(fixtureText);
    },
  });
  assert.throws(() => readRequiredAuthSecret(inaccessible), error => {
    assert.ok(error instanceof AuthSecretConfigurationError);
    assert.equal(error.code, "AUTH_SECRET_INVALID");
    assert.equal(error.message, message);
    assert.ok(!String(error).includes(fixtureText));
    assert.ok(!JSON.stringify(error).includes(fixtureText));
    assert.ok(!Object.hasOwn(error, "cause"));
    return true;
  });
  assert.equal(trapCalls, 1);
});

test("generic errors never echo malformed configured sentinel values", () => {
  const invalid = "synthetic-invalid-marker";
  assert.throws(() => readRequiredAuthSecret({ BETTER_AUTH_SECRET: invalid }), error => {
    assert.ok(error instanceof AuthSecretConfigurationError);
    assert.equal(error.message, message);
    assert.equal(error.code, "AUTH_SECRET_INVALID");
    assert.ok(!String(error).includes(invalid));
    assert.ok(!JSON.stringify(error).includes(invalid));
    assert.ok(!Object.hasOwn(error, "value"));
    assert.ok(!Object.hasOwn(error, "cause"));
    return true;
  });
});

test("returns original bytes without normalization, without mutation, and never caches a previous value", () => {
  const composed = "synthetic-internal space-and-unicode-e\u0301-" + "z".repeat(20);
  const env = Object.freeze({ NODE_ENV: "test", BETTER_AUTH_SECRET: composed });
  const before = { ...env };
  assert.equal(readRequiredAuthSecret(env), composed);
  assert.deepEqual(env, before);
  rejects(() => readRequiredAuthSecret({ NODE_ENV: "test" }));
  assert.equal(readRequiredAuthSecret({ BETTER_AUTH_SECRET: min }), min);
  rejects(() => readRequiredAuthSecret({ BETTER_AUTH_SECRET: "short" }));
});
