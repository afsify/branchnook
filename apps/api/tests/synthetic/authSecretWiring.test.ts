import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateAuthOptions } from "../../src/auth/auth.js";

const doubles = vi.hoisted(() => ({
  createSigningInstance: vi.fn(),
  createAdapter: vi.fn(),
  createOtpPlugin: vi.fn(),
  readDefaultSmtp: vi.fn(),
  sendOtp: vi.fn(),
  adapterMarker: Object.freeze({ kind: "synthetic-adapter" }),
  authMarker: Object.freeze({ kind: "synthetic-auth-instance" }),
  pluginMarker: Object.freeze({ kind: "synthetic-otp-plugin" }),
  logger: {
    trace: vi.fn(), debug: vi.fn(), info: vi.fn(), warn: vi.fn(),
    error: vi.fn(), fatal: vi.fn(),
  },
}));

// These replace all dependency entrypoints with in-memory doubles.
// The compiled auth module and compiled requiredAuthSecret parser are REAL;
// no Better Auth instance, signing operation, Mongo client, or SMTP call exists.
vi.mock("better-auth", () => ({ betterAuth: doubles.createSigningInstance }));
vi.mock("@better-auth/mongo-adapter", () => ({ mongodbAdapter: doubles.createAdapter }));
vi.mock("better-auth/plugins", () => ({ emailOTP: doubles.createOtpPlugin }));
vi.mock("../../dist-auth-wiring-ci/lib/logger.js", () => ({ logger: doubles.logger }));
vi.mock("../../dist-auth-wiring-ci/lib/mailer.js", () => ({
  getDefaultSmtpConfig: doubles.readDefaultSmtp,
  sendOtpEmail: doubles.sendOtp,
}));

import { createAuth } from "../../dist-auth-wiring-ci/auth/auth.js";
import { AuthSecretConfigurationError } from "../../dist-auth-wiring-ci/auth/requiredAuthSecret.mjs";

// Deliberately public, synthetic sentinel only; never configured on any service.
const valid = "0123456789abcdef0123456789abcdef";
const otherValid = "synthetic-config-fixture-" + "b".repeat(32);
const fixtureSmtp = Object.freeze({
  host: "127.0.0.1", port: 2525, from: "Fixture <fixture@example.test>",
});
const fakeDb = Object.freeze({ kind: "synthetic-db-sentinel" });
const fakeClient = Object.freeze({ kind: "synthetic-client-sentinel" });
function options(): CreateAuthOptions {
  return {
    db: fakeDb as unknown as CreateAuthOptions["db"],
    client: fakeClient as unknown as CreateAuthOptions["client"],
  };
}
function expectNoEffects() {
  expect(doubles.createAdapter).not.toHaveBeenCalled();
  expect(doubles.createSigningInstance).not.toHaveBeenCalled();
  expect(doubles.createOtpPlugin).not.toHaveBeenCalled();
  expect(doubles.readDefaultSmtp).not.toHaveBeenCalled();
  expect(doubles.sendOtp).not.toHaveBeenCalled();
  for (const mock of Object.values(doubles.logger)) expect(mock).not.toHaveBeenCalled();
}
function expectSanitizedRejection(value?: string) {
  try {
    createAuth(options());
    throw new Error("expected auth config rejection");
  } catch (error) {
    expect(error).toBeInstanceOf(AuthSecretConfigurationError);
    expect(error).toMatchObject({
      name: "AuthSecretConfigurationError",
      code: "AUTH_SECRET_INVALID",
      message: "Authentication secret configuration is invalid.",
    });
    if (value) expect(String(error)).not.toContain(value);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  doubles.createAdapter.mockReturnValue(doubles.adapterMarker);
  doubles.createSigningInstance.mockReturnValue(doubles.authMarker);
  doubles.createOtpPlugin.mockReturnValue(doubles.pluginMarker);
  doubles.readDefaultSmtp.mockReturnValue(fixtureSmtp);
  vi.stubEnv("BETTER_AUTH_SECRET", undefined);
  vi.stubEnv("AUTH_SECRET", undefined);
  vi.stubEnv("BETTER_AUTH_SECRETS", undefined);
  vi.stubEnv("BETTER_AUTH_URL", "https://example.invalid");
  vi.stubEnv("TRUSTED_ORIGINS", "https://example.invalid");
  vi.stubEnv("APP_ORIGIN", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("emitted auth.ts required-secret wiring (synthetic doubles only)", () => {
  it("rejects missing configuration in every mode before adapter, signing, OTP, mailer or logger", () => {
    for (const mode of ["production", "development", "test", undefined]) {
      vi.stubEnv("NODE_ENV", mode);
      expectSanitizedRejection();
      expectNoEffects();
    }
  });

  it("rejects invalid configured shape without logging or evaluating default SMTP", () => {
    for (const value of ["", " ".repeat(40), valid.slice(0, 31), " " + valid, valid + "\n"]) {
      vi.stubEnv("BETTER_AUTH_SECRET", value);
      // New Error's standard string contains spaces, so do not substring-check
      // whitespace-only data in this test; generic message is checked above.
      expectSanitizedRejection(value.trim() ? value.trim() : undefined);
      expectNoEffects();
    }
  });

  it("passes exact validated value only to the mocked auth constructor, never to loggers or SMTP", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("BETTER_AUTH_SECRET", valid);
    expect(createAuth(options())).toBe(doubles.authMarker);
    expect(doubles.createAdapter).toHaveBeenCalledExactlyOnceWith(fakeDb, { client: fakeClient });
    expect(doubles.createSigningInstance).toHaveBeenCalledTimes(1);
    const supplied = doubles.createSigningInstance.mock.calls[0]![0] as {
      secret: string; database: unknown; plugins: unknown[];
    };
    expect(supplied.secret).toBe(valid);
    expect(supplied.database).toBe(doubles.adapterMarker);
    expect(supplied.plugins).toEqual([doubles.pluginMarker]);
    expect(doubles.readDefaultSmtp).toHaveBeenCalledTimes(1);
    expect(doubles.createOtpPlugin).toHaveBeenCalledTimes(1);
    expect(doubles.sendOtp).not.toHaveBeenCalled();
    for (const mock of Object.values(doubles.logger)) expect(mock).not.toHaveBeenCalled();
  });

  it("preserves explicit SMTP override and existing production cookie, verification, and OTP policy", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_SECRET", otherValid);
    expect(createAuth({ ...options(), smtpConfig: fixtureSmtp })).toBe(doubles.authMarker);
    expect(doubles.readDefaultSmtp).not.toHaveBeenCalled();
    expect(doubles.createSigningInstance).toHaveBeenCalledWith(expect.objectContaining({
      secret: otherValid,
      baseURL: "https://example.invalid",
      trustedOrigins: ["https://example.invalid"],
      advanced: { useSecureCookies: true },
      emailAndPassword: {
        enabled: true, requireEmailVerification: true, minPasswordLength: 10,
        revokeSessionsOnPasswordReset: true,
      },
    }));
    expect(doubles.createOtpPlugin).toHaveBeenCalledWith(expect.objectContaining({
      otpLength: 6, expiresIn: 600, allowedAttempts: 5, storeOTP: "hashed",
      overrideDefaultEmailVerification: true,
    }));
    expect(doubles.sendOtp).not.toHaveBeenCalled();
    for (const mock of Object.values(doubles.logger)) expect(mock).not.toHaveBeenCalled();
  });

  it("cannot fall back to a prior or alternate configured value after a successful synthetic call", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", valid);
    expect(createAuth(options())).toBe(doubles.authMarker);
    vi.clearAllMocks();
    vi.stubEnv("BETTER_AUTH_SECRET", undefined);
    vi.stubEnv("AUTH_SECRET", otherValid);
    vi.stubEnv("BETTER_AUTH_SECRETS", otherValid);
    expectSanitizedRejection(otherValid);
    expectNoEffects();
  });
});
