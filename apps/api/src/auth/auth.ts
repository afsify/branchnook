import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import type { Db, MongoClient } from "mongodb";
import type { Logger } from "pino";
import { logger as defaultLogger } from "../lib/logger.js";
import { readRequiredAuthSecret } from "./requiredAuthSecret.mjs";
import {
  getDefaultSmtpConfig,
  sendOtpEmail,
  type SmtpConfig,
} from "../lib/mailer.js";

export interface CreateAuthOptions {
  db: Db;
  client: MongoClient;
  logger?: Logger;
  smtpConfig?: SmtpConfig;
  otpRateLimitMax?: number;
  relaxAuthRateLimitForTests?: boolean;
}

function resolveTrustedOrigins(): string[] {
  const raw =
    process.env.TRUSTED_ORIGINS ??
    process.env.APP_ORIGIN ??
    "http://127.0.0.1:5173";
  const parsed = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : ["http://127.0.0.1:5173"];
}

export function createAuth({
  db,
  client,
  logger = defaultLogger,
  smtpConfig,
  otpRateLimitMax = 5,
  relaxAuthRateLimitForTests = false,
}: CreateAuthOptions) {
  const secret = readRequiredAuthSecret(process.env);
  const resolvedSmtpConfig =
    smtpConfig === undefined ? getDefaultSmtpConfig() : smtpConfig;
  const baseURL = process.env.BETTER_AUTH_URL ?? "http://127.0.0.1:4000";
  const allowRelaxedAuthRateLimit =
    relaxAuthRateLimitForTests && process.env.NODE_ENV !== "production";

  return betterAuth({
    database: mongodbAdapter(db, { client }),
    secret,
    baseURL,
    trustedOrigins: resolveTrustedOrigins(),
    advanced: {
      useSecureCookies:
        process.env.NODE_ENV === "production" ||
        baseURL.startsWith("https://"),
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      revokeSessionsOnPasswordReset: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        ...(allowRelaxedAuthRateLimit
          ? {
              "/sign-up/email": {
                window: 60,
                max: Math.max(otpRateLimitMax, 10),
              },
              "/sign-in/email": {
                window: 60,
                max: Math.max(otpRateLimitMax, 10),
              },
            }
          : {}),
        "/email-otp/send-verification-otp": {
          window: 60,
          max: otpRateLimitMax,
        },
        "/email-otp/request-password-reset": {
          window: 60,
          max: otpRateLimitMax,
        },
        "/email-otp/verify-email": {
          window: 60,
          max: Math.max(otpRateLimitMax, 10),
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: "hashed",
        overrideDefaultEmailVerification: true,
        sendVerificationOTP: async ({ email, otp, type }) => {
          await sendOtpEmail({ to: email, otp, type }, resolvedSmtpConfig, logger);
        },
      }),
    ],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
