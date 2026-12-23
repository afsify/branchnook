import pino, { type DestinationStream, type Logger } from "pino";

const REDACT_PATHS = [
  "authorization",
  "cookie",
  "set-cookie",
  "password",
  "otp",
  "token",
  "secret",
  "email",
  "*.authorization",
  "*.cookie",
  "*.set-cookie",
  "*.password",
  "*.otp",
  "*.token",
  "*.secret",
  "*.email",
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
];

export function createRedactedLogger(destination?: DestinationStream): Logger {
  const options = {
    level: process.env.LOG_LEVEL ?? "info",
    redact: {
      paths: REDACT_PATHS,
      censor: "[REDACTED]",
    },
  };

  return destination ? pino(options, destination) : pino(options);
}

export const logger = createRedactedLogger();
