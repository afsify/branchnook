/**
 * Standalone, fail-closed auth configuration prerequisite.
 *
 * Currently NOT imported by auth.ts. This module is pure: it never reads the
 * process environment, creates an auth instance, generates a credential, logs,
 * or supplies a fallback. The eventual reviewed caller must pass its explicit
 * environment and pass the returned exact value to the auth constructor.
 */
export const REQUIRED_AUTH_SECRET_MIN_LENGTH = 32;
export const REQUIRED_AUTH_SECRET_ENV_NAME = "BETTER_AUTH_SECRET";

export class AuthSecretConfigurationError extends Error {
  constructor() {
    super("Authentication secret configuration is invalid.");
    this.name = "AuthSecretConfigurationError";
    this.code = "AUTH_SECRET_INVALID";
  }
}

/**
 * Length/shape policy, not a claim of entropy. The caller provisioning a real
 * environment must supply an independently generated high-entropy value.
 *
 * @param {unknown} environment explicitly supplied configuration object
 * @returns {string} exact configured value, never normalized or substituted
 * @throws {AuthSecretConfigurationError}
 */
export function readRequiredAuthSecret(environment) {
  if (typeof environment !== "object" || environment === null) {
    throw new AuthSecretConfigurationError();
  }
  let property;
  try {
    // Only an own plain value is accepted; do not traverse prototypes, invoke
    // an accessor, infer alternate keys, or read any ambient configuration.
    property = Object.getOwnPropertyDescriptor(environment, REQUIRED_AUTH_SECRET_ENV_NAME);
  } catch {
    throw new AuthSecretConfigurationError();
  }
  const value = property?.value;
  if (
    typeof value !== "string" ||
    value.length < REQUIRED_AUTH_SECRET_MIN_LENGTH ||
    value.trim() !== value
  ) {
    throw new AuthSecretConfigurationError();
  }
  return value;
}
