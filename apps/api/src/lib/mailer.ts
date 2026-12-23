import nodemailer from "nodemailer";
import type { Logger } from "pino";

export type EmailProvider = "smtp" | "resend";

export interface SmtpConfig {
  host: string;
  port: number;
  from: string;
  provider?: EmailProvider;
  resendApiKey?: string;
}

export function getDefaultSmtpConfig(): SmtpConfig {
  const parsedPort = Number.parseInt(process.env.SMTP_PORT ?? "1025", 10);
  const rawProvider = (process.env.EMAIL_PROVIDER ?? "smtp")
    .trim()
    .toLowerCase();
  const provider: EmailProvider = rawProvider === "resend" ? "resend" : "smtp";
  const from =
    process.env.EMAIL_FROM ??
    (provider === "smtp"
      ? "BranchNook <no-reply@branchnook.example.test>"
      : "");

  return {
    host: process.env.SMTP_HOST ?? "127.0.0.1",
    port: Number.isNaN(parsedPort) ? 1025 : parsedPort,
    from,
    provider,
    ...(process.env.RESEND_API_KEY
      ? { resendApiKey: process.env.RESEND_API_KEY }
      : {}),
  };
}

async function sendEmail(
  message: { to: string; subject: string; text: string },
  config: SmtpConfig
): Promise<EmailProvider> {
  const provider: EmailProvider = config.provider ?? "smtp";

  if (provider === "resend") {
    const apiKey = (config.resendApiKey ?? process.env.RESEND_API_KEY ?? "").trim();
    const from = config.from.trim();
    if (!apiKey) {
      throw new Error("RESEND_API_KEY is required when EMAIL_PROVIDER=resend.");
    }
    if (!from) {
      throw new Error("EMAIL_FROM is required when EMAIL_PROVIDER=resend.");
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`Resend API request failed with status ${res.status}.`);
    }
    return "resend";
  }

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: false,
    ignoreTLS: true,
  });

  await transport.sendMail({
    from: config.from,
    to: message.to,
    subject: message.subject,
    text: message.text,
  });
  return "smtp";
}

export async function sendOtpEmail(
  params: {
    to: string;
    otp: string;
    type: "sign-in" | "email-verification" | "forget-password" | "change-email";
  },
  smtpConfig: SmtpConfig,
  logger: Logger
): Promise<void> {
  const subject =
    params.type === "forget-password"
      ? "BranchNook — Password Reset Code"
      : "BranchNook — Email Verification Code";

  const actionLabel =
    params.type === "forget-password"
      ? "reset your password"
      : "verify your email address";

  const provider = await sendEmail(
    {
      to: params.to,
      subject,
      text: `Your BranchNook 6-digit code to ${actionLabel} is: ${params.otp}\n\nThis code expires in 10 minutes.`,
    },
    smtpConfig
  );

  logger.info({ event: "auth.otp_dispatched", provider, type: params.type });
}

export async function sendSpaceInviteEmail(
  params: {
    to: string;
    spaceName: string;
    role: "editor" | "viewer";
    inviteUrl: string;
  },
  smtpConfig: SmtpConfig,
  logger: Logger
): Promise<void> {
  const provider = await sendEmail(
    {
      to: params.to,
      subject: `BranchNook — You are invited to ${params.spaceName}`,
      text: `You have been invited to join "${params.spaceName}" on BranchNook as a ${params.role}.\n\nOpen this link to accept your invitation (expires in 7 days):\n${params.inviteUrl}\n\nSign in or create an account with this email address to join.`,
    },
    smtpConfig
  );

  logger.info({ event: "space.invite_dispatched", provider, role: params.role });
}
