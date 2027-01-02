/**
 * Synthetic hosted-CI-only fixture. The reviewed launcher must
 * create and verify an owned loopback-only Mongo replica set and execute
 * this exact file in its network namespace. Never run locally.
 */
import { randomBytes } from "node:crypto";
import { createServer, type Socket } from "node:net";
import { networkInterfaces } from "node:os";
import { Writable } from "node:stream";
import { once } from "node:events";

function check(condition: unknown, code: string): asserts condition {
  if (!condition) throw new Error("Synthetic session invariant: " + code);
}
const env = process.env;
const branch = "refs/heads/ci/auth-synthetic-session";
const run = env.GITHUB_RUN_ID;
const attempt = env.GITHUB_RUN_ATTEMPT;
const nonce = env.BRANCHNOOK_SESSION_NONCE;
check(env.CI === "true" && env.GITHUB_ACTIONS === "true" &&
  env.RUNNER_ENVIRONMENT === "github-hosted" && env.GITHUB_REPOSITORY === "afsify/branchnook" &&
  env.GITHUB_REF === branch && env.GITHUB_EVENT_NAME === "push" && env.NODE_ENV === "test",
  "runner");
check(process.platform === "linux" && process.arch === "x64" &&
  Object.keys(networkInterfaces()).every(key => key === "lo"), "network-namespace");
check(run && /^[1-9][0-9]{0,19}$/.test(run) && attempt && /^[1-9][0-9]{0,19}$/.test(attempt) &&
  nonce && /^[0-9a-f]{16}$/.test(nonce), "nonce");
for (const key of ["MONGODB_URI", "TEST_MONGODB_URI", "DATABASE_URL", "BETTER_AUTH_SECRET",
  "BETTER_AUTH_SECRETS", "AUTH_SECRET", "BETTER_AUTH_URL", "TRUSTED_ORIGINS", "APP_ORIGIN",
  "EMAIL_PROVIDER", "EMAIL_FROM", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD",
  "RESEND_API_KEY", "PLATFORM_OPERATOR_USER_ID", "NPM_TOKEN", "NODE_AUTH_TOKEN"]) {
  check(env[key] === undefined, "ambient-service");
}
const dbName = `bnci_${run}_${attempt}_${nonce}`;
check(dbName.length <= 63, "namespace-length");
const replica = `bnci_${nonce}`;
const member = "localhost:53001";
const uri = `mongodb://127.0.0.1:53001/${dbName}?replicaSet=${replica}&directConnection=true&serverSelectionTimeoutMS=2000`;
const origin = "http://127.0.0.1:53002";
const signingSecret = randomBytes(32).toString("hex");
env.BETTER_AUTH_SECRET = signingSecret;
env.BETTER_AUTH_URL = origin;
env.TRUSTED_ORIGINS = origin;
const names = (id: number) => "Fictional Person " + (1000 + id);
const email = (id: number) => "fixture-s00100-p" + String(id).padStart(4, "0") + "@example.test";
const password = () => randomBytes(24).toString("hex");

type Delivery = { to: string; otp: string };
const deliveries: Delivery[] = [];
const sockets = new Set<Socket>();
const smtp = createServer(socket => {
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
  socket.setTimeout(5000, () => socket.destroy());
  socket.on("error", () => {});
  let buffer = "", recipient = "", message = "";
  let reading = false;
  socket.write("220 fictional.invalid ESMTP\r\n");
  socket.on("data", chunk => {
    buffer += chunk.toString("utf8");
    if (buffer.length + message.length > 32768) { socket.destroy(); return; }
    let end: number;
    while ((end = buffer.indexOf("\r\n")) !== -1) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (reading) {
        if (line !== ".") { message += line + "\n"; continue; }
        reading = false;
        const code = message.match(/\b(\d{6})\b/);
        if (!recipient || !code) { socket.write("554 synthetic fixture rejected\r\n"); continue; }
        deliveries.push({ to: recipient, otp: code[1]! });
        socket.write("250 accepted\r\n"); recipient = ""; message = "";
      } else if (/^(EHLO|HELO) /i.test(line)) socket.write("250 fictional.invalid\r\n");
      else if (/^MAIL FROM:/i.test(line)) { recipient = ""; message = ""; socket.write("250 accepted\r\n"); }
      else if (/^RCPT TO:/i.test(line)) {
        const m = line.match(/^RCPT TO:<([^>]+)>$/i);
        if (!m || !/^fixture-s00100-p\d{4}@example\.test$/.test(m[1]!) || recipient) {
          socket.write("550 rejected\r\n"); continue;
        }
        recipient = m[1]!; socket.write("250 accepted\r\n");
      } else if (/^DATA$/i.test(line) && recipient) { reading = true; message = ""; socket.write("354 end with dot\r\n"); }
      else if (/^QUIT$/i.test(line)) { socket.end("221 closing\r\n"); }
      else if (/^RSET$/i.test(line)) { recipient = ""; message = ""; socket.write("250 reset\r\n"); }
      else socket.write("500 unsupported\r\n");
    }
  });
});

async function main() {
  const { MongoClient } = await import("mongodb");
  const { createAuth } = await import("../../src/auth/auth.js");
  const { createRedactedLogger } = await import("../../src/lib/logger.js");
  const { requireAuth } = await import("../../src/middleware/requireAuth.js");
  const { noStoreCacheControl } = await import("../../src/middleware/cacheControl.js");
  const { toNodeHandler } = await import("better-auth/node");
  const { default: express } = await import("express");
  const client = new MongoClient(uri);
  const db = client.db(dbName);
  let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;
  let activeAuth: ReturnType<typeof createAuth>;
  const logs: string[] = [];
  const logger = createRedactedLogger(new Writable({
    write(chunk, _encoding, callback) { logs.push(String(chunk)); callback(); },
  }));
  try {
    await client.connect();
    const hello = await db.admin().command({ hello: 1 });
    const info = await db.admin().command({ buildInfo: 1 });
    const before = await db.admin().listDatabases({ nameOnly: true });
    check(hello.ok === 1 && hello.isWritablePrimary === true && hello.setName === replica &&
      hello.hosts.length === 1 && hello.hosts[0] === member && hello.primary === member &&
      hello.me === member && info.version === "8.0.40" && db.databaseName === dbName, "mongo-identity");
    check(before.databases.every(x => ["admin", "config", "local"].includes(x.name)) &&
      (await db.listCollections().toArray()).length === 0, "mongo-empty");
    smtp.listen(53003, "127.0.0.1"); await once(smtp, "listening");
    const makeAuth = (limit = 20, relaxed = true) => createAuth({ db, client, logger,
      smtpConfig: { host: "127.0.0.1", port: 53003, from: "synthetic@example.test", provider: "smtp" },
      otpRateLimitMax: limit, relaxAuthRateLimitForTests: relaxed });
    activeAuth = makeAuth();
    const app = express();
    app.set("trust proxy", 1);
    app.use("/api/auth", noStoreCacheControl);
    app.all("/api/auth/*", (req, res) => toNodeHandler(activeAuth)(req, res));
    // Synthetic endpoint using actual middleware, NOT the actual spaces route.
    app.get("/api/synthetic/session", noStoreCacheControl, (req, res, next) => requireAuth(activeAuth)(req, res, next),
      (_req, res) => res.status(200).json({ authenticated: true }));
    server = app.listen(53002, "127.0.0.1");
    await once(server, "listening");

    async function call(path: string, body?: object, cookie?: string, forwarding = "192.0.2.10") {
      const res = await fetch(origin + path, { method: body ? "POST" : "GET",
        headers: { origin, "x-forwarded-for": forwarding, ...(body ? { "content-type": "application/json" } : {}),
          ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: "error", signal: AbortSignal.timeout(10000) });
      const payload = await res.json();
      return { status: res.status, cache: res.headers.get("cache-control"), payload,
        cookies: res.headers.getSetCookie() };
    }
    const protectedPath = "/api/synthetic/session", authPath = "/api/auth/";
    const post = (path: string, body: object, ip?: string) => call(authPath + path, body, undefined, ip);
    const person = email(1), initial = password(), changed = password();
    const forbidden = await call(protectedPath);
    check(forbidden.status === 401 && forbidden.cache === "no-store, private", "unauthenticated");
    const signup = await post("sign-up/email", { name: names(1), email: person, password: initial });
    check(signup.status === 200 && signup.cache === "no-store, private" && deliveries.length === 1, "signup");
    const first = deliveries[0]!;
    check(first.to === person && /^\d{6}$/.test(first.otp), "first-otp");
    check((await post("sign-in/email", { email: person, password: initial })).status === 403, "unverified-signin");
    const wrong = String((Number(first.otp[0]) + 1) % 10) + first.otp.slice(1);
    for (let i = 0; i < 5; i++) check((await post("email-otp/verify-email", { email: person, otp: wrong })).status >= 400, "wrong-otp");
    check((await post("email-otp/verify-email", { email: person, otp: first.otp })).status >= 400, "attempt-lock");
    check((await post("email-otp/send-verification-otp", { email: person, type: "email-verification" })).status === 200, "resend");
    check(Number(deliveries.length) === 2, "resend-count");
    const fresh = deliveries[1]!;
    check(fresh.to === person && /^\d{6}$/.test(fresh.otp), "fresh-otp");
    check((await post("email-otp/verify-email", { email: person, otp: fresh.otp })).status === 200, "verify");
    check((await post("email-otp/verify-email", { email: person, otp: fresh.otp })).status >= 400, "replay");
    const signed = await post("sign-in/email", { email: person, password: initial });
    check(signed.status === 200 && signed.cookies.length > 0, "signin");
    const session = signed.cookies.map(c => c.split(";")[0]).join("; ");
    const allowed = await call(protectedPath, undefined, session);
    check(allowed.status === 200 && allowed.cache === "no-store, private" && typeof allowed.payload === "object" && allowed.payload !== null && "authenticated" in allowed.payload && allowed.payload.authenticated === true, "authenticated");
    console.log("SYNTHETIC_AUTH_OTP_AND_SESSION_OK");
    const known = await post("email-otp/request-password-reset", { email: person });
    const unknown = await post("email-otp/request-password-reset", { email: email(2) });
    check(known.status === 200 && unknown.status === 200 &&
      JSON.stringify(known.payload) === JSON.stringify(unknown.payload) && Number(deliveries.length) === 3, "reset-enumeration");
    const reset = deliveries[2]!;
    check(reset.to === person && /^\d{6}$/.test(reset.otp), "reset-otp");
    check((await post("email-otp/reset-password", { email: person, otp: reset.otp, password: changed })).status === 200, "reset");
    check((await call(protectedPath, undefined, session)).status === 401, "old-session-revoked");
    check((await post("sign-in/email", { email: person, password: changed })).status === 200, "new-password");
    check((await post("sign-in/email", { email: person, password: initial })).status >= 400, "old-password");
    const joined = logs.join("");
    for (const value of [initial, changed, signingSecret, first.otp, fresh.otp, reset.otp, person, session]) {
      check(!joined.includes(value), "app-log-redaction");
    }
    console.log("SYNTHETIC_AUTH_RESET_AND_REDACTION_OK");
    activeAuth = makeAuth(2, false);
    const throttleIp = "192.0.2.20";
    for (let i = 0; i < 2; i++) check((await post("email-otp/request-password-reset", { email: email(3) }, throttleIp)).status === 200, "reset-rate-before-limit");
    check((await post("email-otp/request-password-reset", { email: email(3) }, throttleIp)).status === 429, "reset-rate-limit");
    const statuses: number[] = [];
    for (let id = 10; id < 15; id++) {
      statuses.push((await post("sign-up/email", { name: names(id), email: email(id), password: password() }, "192.0.2.30")).status);
    }
    check(statuses.includes(429), "signup-rate-limit");
    console.log("SYNTHETIC_AUTH_STRICT_RATE_LIMITS_OK");
    const after = await db.admin().listDatabases({ nameOnly: true });
    check(after.databases.filter(x => !["admin", "config", "local"].includes(x.name)).map(x => x.name).join() === dbName, "final-namespace");
  } finally {
    // No dropDatabase/deleteMany; cleanup only via separately verified container removal.
    for (const socket of sockets) socket.destroy();
    if (smtp.listening) { smtp.close(); await once(smtp, "close"); }
    if (server?.listening) { server.closeAllConnections(); server.close(); await once(server, "close"); }
    await client.close();
    delete env.BETTER_AUTH_SECRET; delete env.BETTER_AUTH_URL; delete env.TRUSTED_ORIGINS;
  }
}
try {
  await main();
  console.log("SYNTHETIC_AUTH_SESSION_FIXTURE_COMPLETE");
} catch (error) {
  // Do not emit arbitrary errors, payloads, stack traces, DB/mail output or secrets.
  const safe = error instanceof Error && /^Synthetic session invariant: [a-z0-9-]+$/.test(error.message)
    ? error.message : "Synthetic session fixture failed: unexpected-error";
  console.log(safe);
  process.exitCode = 1;
}
