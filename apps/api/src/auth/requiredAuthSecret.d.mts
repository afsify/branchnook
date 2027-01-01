export const REQUIRED_AUTH_SECRET_MIN_LENGTH: 32;
export const REQUIRED_AUTH_SECRET_ENV_NAME: "BETTER_AUTH_SECRET";

export class AuthSecretConfigurationError extends Error {
  readonly code: "AUTH_SECRET_INVALID";
  constructor();
}

/** Requires an own, unpadded, nonempty string of at least 32 UTF-16 code units.
 * No fallback; returns the original value exactly, and does not prove entropy. */
export function readRequiredAuthSecret(environment: unknown): string;
