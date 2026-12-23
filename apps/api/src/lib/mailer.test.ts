import { Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRedactedLogger } from "./logger.js";
import { sendOtpEmail, sendSpaceInviteEmail } from "./mailer.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("mailer Resend HTTPS transport and redaction", () => {
  it("sends OTP and invite emails via Resend HTTPS API and redacts sensitive fields from logs", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const chunks: string[] = [];
    const logger = createRedactedLogger(
      new Writable({
        write(chunk, _enc, cb) {
          chunks.push(chunk.toString("utf8"));
          cb();
        },
      })
    );

    const config = {
      host: "127.0.0.1",
      port: 1025,
      from: "BranchNook <no-reply@branchnook.example.test>",
      provider: "resend" as const,
      resendApiKey: "re_test_secret_key_12345",
    };

    await sendOtpEmail(
      {
        to: "asha.test@example.test",
        otp: "654321",
        type: "email-verification",
      },
      config,
      logger
    );

    await sendSpaceInviteEmail(
      {
        to: "rohan.test@example.test",
        spaceName: "Nair Family",
        role: "editor",
        inviteUrl: "https://preview.example.test/invite?token=raw_secret_tok_999",
      },
      config,
      logger
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer re_test_secret_key_12345"
    );
    const body = JSON.parse(init.body as string) as {
      from: string;
      to: string[];
      subject: string;
      text: string;
    };
    expect(body.to).toEqual(["asha.test@example.test"]);
    expect(body.text).toContain("654321");

    const logs = chunks.join("\n");
    expect(logs).not.toContain("re_test_secret_key_12345");
    expect(logs).not.toContain("654321");
    expect(logs).not.toContain("raw_secret_tok_999");
    expect(logs).not.toContain("asha.test@example.test");
    expect(logs).not.toContain("rohan.test@example.test");
  });

  it("fails fast when RESEND_API_KEY is missing and throws sanitized error on non-2xx", async () => {
    const logger = createRedactedLogger(
      new Writable({
        write(_chunk, _enc, cb) {
          cb();
        },
      })
    );

    await expect(
      sendOtpEmail(
        {
          to: "asha.test@example.test",
          otp: "111222",
          type: "forget-password",
        },
        {
          host: "127.0.0.1",
          port: 1025,
          from: "BranchNook <no-reply@branchnook.example.test>",
          provider: "resend",
          resendApiKey: "",
        },
        logger
      )
    ).rejects.toThrow("RESEND_API_KEY is required");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 502,
      }))
    );

    await expect(
      sendOtpEmail(
        {
          to: "asha.test@example.test",
          otp: "111222",
          type: "forget-password",
        },
        {
          host: "127.0.0.1",
          port: 1025,
          from: "BranchNook <no-reply@branchnook.example.test>",
          provider: "resend",
          resendApiKey: "re_test_secret_key_12345",
        },
        logger
      )
    ).rejects.toThrow("Resend API request failed with status 502.");
  });
});
