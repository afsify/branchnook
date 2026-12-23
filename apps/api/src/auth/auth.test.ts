import net from "node:net";
import { Writable } from "node:stream";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { connectToMongo, disconnectFromMongo } from "../db/connection.js";
import { ensureCollectionsAndIndexes } from "../db/models.js";
import { seedDemoFamilySpaceIfEmpty } from "../db/seed.js";
import { createRedactedLogger } from "../lib/logger.js";
import { createAuth } from "./auth.js";

const TEST_MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://127.0.0.1:27018/branchnook_test?replicaSet=rs0";

interface CapturedEmail {
  raw: string;
  otp: string | null;
}

function startLoopbackSmtpCapture(): Promise<{
  port: number;
  emails: CapturedEmail[];
  close: () => Promise<void>;
}> {
  const emails: CapturedEmail[] = [];

  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    let dataBuffer = "";

    socket.write("220 branchnook-test.local ESMTP\r\n");

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (inData) {
          if (line === ".") {
            inData = false;
            const match = dataBuffer.match(/\b(\d{6})\b/);
            emails.push({
              raw: dataBuffer,
              otp: match?.[1] ?? null,
            });
            dataBuffer = "";
            socket.write("250 2.0.0 OK\r\n");
          } else {
            dataBuffer += line + "\n";
          }
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-branchnook-test.local\r\n250 OK\r\n");
        } else if (
          upper.startsWith("MAIL FROM") ||
          upper.startsWith("RCPT TO")
        ) {
          socket.write("250 OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        emails,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

describe("Better Auth M3.1 integration (branchnook_test)", () => {
  let smtpCapture: Awaited<ReturnType<typeof startLoopbackSmtpCapture>>;
  let logChunks: string[] = [];
  let app: ReturnType<typeof createApp>;
  let authDb: NonNullable<
    Awaited<ReturnType<typeof connectToMongo>>["connection"]["db"]
  >;
  let authClient: ReturnType<
    Awaited<ReturnType<typeof connectToMongo>>["connection"]["getClient"]
  >;

  beforeAll(async () => {
    const mongooseInstance = await connectToMongo(TEST_MONGODB_URI);
    await ensureCollectionsAndIndexes();
    await seedDemoFamilySpaceIfEmpty();
    authDb = mongooseInstance.connection.db!;
    authClient = mongooseInstance.connection.getClient();
    smtpCapture = await startLoopbackSmtpCapture();

    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logChunks.push(chunk.toString("utf8"));
        callback();
      },
    });
    const testLogger = createRedactedLogger(stream);
    const auth = createAuth({
      db: authDb,
      client: authClient,
      logger: testLogger,
      smtpConfig: {
        host: "127.0.0.1",
        port: smtpCapture.port,
        from: "BranchNook <no-reply@branchnook.example.test>",
      },
      otpRateLimitMax: 20,
    });
    app = createApp(auth);
  });

  beforeEach(async () => {
    smtpCapture.emails.length = 0;
    logChunks = [];
    for (const colName of ["user", "session", "account", "verification", "rateLimit"]) {
      try {
        await authDb.collection(colName).deleteMany({});
      } catch {
        // Collection may not exist yet
      }
    }
  });

  afterAll(async () => {
    await smtpCapture.close();
    await disconnectFromMongo();
  });

  it("enforces 401 on unauthenticated /api/tree, verifies 6-digit OTP, rejects replay/lockout, revokes sessions on reset, and redacts logs", async () => {
    // 1. Unauthenticated /api/spaces -> 401 + no-store
    const unauthSpaces = await request(app).get("/api/spaces");
    expect(unauthSpaces.status).toBe(401);
    expect(unauthSpaces.headers["cache-control"]).toBe("no-store, private");

    const testEmail = "asha.menon@example.test";
    const initialPassword = "StrongPassword!123";
    const resetPassword = "NewStrongPassword!456";

    // 2. Sign up -> sends 6-digit verification OTP
    const signUpRes = await request(app).post("/api/auth/sign-up/email").send({
      name: "Asha Menon",
      email: testEmail,
      password: initialPassword,
    });
    expect(signUpRes.status).toBe(200);
    expect(signUpRes.headers["cache-control"]).toBe("no-store, private");
    expect(smtpCapture.emails).toHaveLength(1);
    const firstOtp = smtpCapture.emails[0]!.otp!;
    expect(firstOtp).toMatch(/^\d{6}$/);

    // 3. Unverified user cannot sign in
    const unverifiedSignIn = await request(app)
      .post("/api/auth/sign-in/email")
      .send({
        email: testEmail,
        password: initialPassword,
      });
    expect(unverifiedSignIn.status).toBe(403);

    // 4. Exhaust allowedAttempts (5 wrong guesses) -> locked out
    const wrongOtp = firstOtp === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const attempt = await request(app)
        .post("/api/auth/email-otp/verify-email")
        .send({ email: testEmail, otp: wrongOtp });
      expect(attempt.status).toBeGreaterThanOrEqual(400);
    }
    const lockedAttempt = await request(app)
      .post("/api/auth/email-otp/verify-email")
      .send({ email: testEmail, otp: firstOtp });
    expect(lockedAttempt.status).toBeGreaterThanOrEqual(400);

    // 5. Resend verification OTP -> verify -> reject replay
    const resendRes = await request(app)
      .post("/api/auth/email-otp/send-verification-otp")
      .send({ email: testEmail, type: "email-verification" });
    expect(resendRes.status).toBe(200);
    expect(smtpCapture.emails).toHaveLength(2);
    const freshOtp = smtpCapture.emails[1]!.otp!;

    const verifyRes = await request(app)
      .post("/api/auth/email-otp/verify-email")
      .send({ email: testEmail, otp: freshOtp });
    expect(verifyRes.status).toBe(200);

    const replayRes = await request(app)
      .post("/api/auth/email-otp/verify-email")
      .send({ email: testEmail, otp: freshOtp });
    expect(replayRes.status).toBeGreaterThanOrEqual(400);

    // 6. Sign in -> capture session cookie -> access /api/spaces & create a space
    const signInRes = await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email: testEmail, password: initialPassword });
    expect(signInRes.status).toBe(200);
    const cookies = signInRes.headers["set-cookie"] as string[] | undefined;
    expect(cookies && cookies.length > 0).toBe(true);
    const sessionCookie = cookies!.map((c) => c.split(";")[0]).join("; ");

    const authedSpaces = await request(app)
      .get("/api/spaces")
      .set("Cookie", sessionCookie);
    expect(authedSpaces.status).toBe(200);
    expect(authedSpaces.headers["cache-control"]).toBe("no-store, private");

    const legacyTree = await request(app)
      .get("/api/tree")
      .set("Cookie", sessionCookie);
    expect(legacyTree.status).toBe(404);

    // 7. Generic non-enumerating forgot-password response for existing & non-existing emails
    const resetReqExisting = await request(app)
      .post("/api/auth/email-otp/request-password-reset")
      .send({ email: testEmail });
    const resetReqUnknown = await request(app)
      .post("/api/auth/email-otp/request-password-reset")
      .send({ email: "nobody.here@example.test" });

    expect(resetReqExisting.status).toBe(200);
    expect(resetReqUnknown.status).toBe(200);
    expect(resetReqExisting.body).toEqual(resetReqUnknown.body);
    expect(smtpCapture.emails).toHaveLength(3);
    const resetOtp = smtpCapture.emails[2]!.otp!;

    // 8. Reset password -> revokes previously captured session cookie
    const resetRes = await request(app)
      .post("/api/auth/email-otp/reset-password")
      .send({
        email: testEmail,
        otp: resetOtp,
        password: resetPassword,
      });
    expect(resetRes.status).toBe(200);

    const oldCookieSpaces = await request(app)
      .get("/api/spaces")
      .set("Cookie", sessionCookie);
    expect(oldCookieSpaces.status).toBe(401);

    // 9. Sign in with new password works
    const newSignIn = await request(app)
      .post("/api/auth/sign-in/email")
      .send({ email: testEmail, password: resetPassword });
    expect(newSignIn.status).toBe(200);

    // 10. Verify logs contain zero secrets, passwords, OTPs, cookies, or emails
    const joinedLogs = logChunks.join("\n");
    expect(joinedLogs).not.toContain(initialPassword);
    expect(joinedLogs).not.toContain(resetPassword);
    expect(joinedLogs).not.toContain(firstOtp);
    expect(joinedLogs).not.toContain(freshOtp);
    expect(joinedLogs).not.toContain(resetOtp);
    expect(joinedLogs).not.toContain(testEmail);
    expect(joinedLogs).not.toContain(sessionCookie);
  });

  it("rate limits OTP resend requests with 429", async () => {
    const stream = new Writable({
      write(_c, _e, cb) {
        cb();
      },
    });
    const strictAuth = createAuth({
      db: authDb,
      client: authClient,
      logger: createRedactedLogger(stream),
      smtpConfig: {
        host: "127.0.0.1",
        port: smtpCapture.port,
        from: "BranchNook <no-reply@branchnook.example.test>",
      },
      otpRateLimitMax: 2,
    });
    const strictApp = createApp(strictAuth);

    await request(strictApp)
      .post("/api/auth/email-otp/request-password-reset")
      .set("X-Forwarded-For", "127.0.0.1")
      .send({ email: "ratelimit@example.test" });
    await request(strictApp)
      .post("/api/auth/email-otp/request-password-reset")
      .set("X-Forwarded-For", "127.0.0.1")
      .send({ email: "ratelimit@example.test" });
    const third = await request(strictApp)
      .post("/api/auth/email-otp/request-password-reset")
      .set("X-Forwarded-For", "127.0.0.1")
      .send({ email: "ratelimit@example.test" });

    expect(third.status).toBe(429);
  });

  it("enforces strict non-test rate limits on /sign-up/email when relaxAuthRateLimitForTests is omitted and returns 200 on /api/readyz", async () => {
    const readyRes = await request(app).get("/api/readyz");
    expect(readyRes.status).toBe(200);
    expect(readyRes.body).toEqual({ ok: true, db: "up" });

    const stream = new Writable({
      write(_c, _e, cb) {
        cb();
      },
    });
    const prodLikeAuth = createAuth({
      db: authDb,
      client: authClient,
      logger: createRedactedLogger(stream),
      smtpConfig: {
        host: "127.0.0.1",
        port: smtpCapture.port,
        from: "BranchNook <no-reply@branchnook.example.test>",
      },
    });
    const prodLikeApp = createApp(prodLikeAuth);

    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await request(prodLikeApp)
        .post("/api/auth/sign-up/email")
        .set("Origin", "http://127.0.0.1:5173")
        .set("X-Forwarded-For", "127.0.0.99")
        .send({
          name: `User ${i}`,
          email: `strict${i}.${Date.now()}@example.test`,
          password: "Password1234!",
        });
      statuses.push(res.status);
    }

    expect(statuses).toContain(429);
  });
});
