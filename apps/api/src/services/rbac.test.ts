import net from "node:net";
import { Writable } from "node:stream";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createAuth } from "../auth/auth.js";
import { connectToMongo, disconnectFromMongo } from "../db/connection.js";
import {
  ensureCollectionsAndIndexes,
  FamilySpaceModel,
  MembershipModel,
  PersonModel,
  RelationshipModel,
} from "../db/models.js";
import { createRedactedLogger } from "../lib/logger.js";

const TEST_MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://127.0.0.1:27018/branchnook_test?replicaSet=rs0";

function startLoopbackSmtpCapture(): Promise<{
  port: number;
  otps: string[];
  close: () => Promise<void>;
}> {
  const otps: string[] = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let inData = false;
    let dataBuffer = "";
    socket.write("220 branchnook-rbac.test ESMTP\r\n");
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
            if (match?.[1]) otps.push(match[1]);
            dataBuffer = "";
            socket.write("250 OK\r\n");
          } else {
            dataBuffer += line + "\n";
          }
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-branchnook-rbac.test\r\n250 OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 End\r\n");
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
        otps,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

async function signUpAndSignIn(
  app: ReturnType<typeof createApp>,
  otps: string[],
  name: string,
  email: string,
  password: string
): Promise<{ userId: string; cookie: string }> {
  const beforeCount = otps.length;
  const signUp = await request(app)
    .post("/api/auth/sign-up/email")
    .send({ name, email, password });
  expect(signUp.status).toBe(200);
  const otp = otps[beforeCount]!;
  expect(otp).toMatch(/^\d{6}$/);

  const verify = await request(app)
    .post("/api/auth/email-otp/verify-email")
    .send({ email, otp });
  expect(verify.status).toBe(200);

  const signIn = await request(app)
    .post("/api/auth/sign-in/email")
    .send({ email, password });
  expect(signIn.status).toBe(200);
  const rawCookies = signIn.headers["set-cookie"] as
    | string[]
    | string
    | undefined;
  const cookies = Array.isArray(rawCookies)
    ? rawCookies
    : rawCookies
      ? [rawCookies]
      : [];
  return {
    userId: signIn.body.user.id as string,
    cookie: cookies.map((c) => c.split(";")[0]).join("; "),
  };
}

describe("M3.2 Single-Owner RBAC & Space Isolation (branchnook_test)", () => {
  let smtp: Awaited<ReturnType<typeof startLoopbackSmtpCapture>>;
  let app: ReturnType<typeof createApp>;
  let authDb: NonNullable<
    Awaited<ReturnType<typeof connectToMongo>>["connection"]["db"]
  >;

  beforeAll(async () => {
    const mongooseInstance = await connectToMongo(TEST_MONGODB_URI);
    await ensureCollectionsAndIndexes();
    authDb = mongooseInstance.connection.db!;
    const client = mongooseInstance.connection.getClient();
    smtp = await startLoopbackSmtpCapture();

    const stream = new Writable({
      write(_c, _e, cb) {
        cb();
      },
    });
    const auth = createAuth({
      db: authDb,
      client,
      logger: createRedactedLogger(stream),
      smtpConfig: {
        host: "127.0.0.1",
        port: smtp.port,
        from: "BranchNook <no-reply@branchnook.example.test>",
      },
      otpRateLimitMax: 50,
      relaxAuthRateLimitForTests: true,
    });
    app = createApp(auth);
  });

  beforeEach(async () => {
    smtp.otps.length = 0;
    await Promise.all([
      RelationshipModel.deleteMany({}),
      PersonModel.deleteMany({}),
      MembershipModel.deleteMany({}),
      FamilySpaceModel.deleteMany({}),
    ]);
    for (const col of ["user", "session", "account", "verification", "rateLimit"]) {
      try {
        await authDb.collection(col).deleteMany({});
      } catch {
        // ignore
      }
    }
  });

  afterAll(async () => {
    await smtp.close();
    await disconnectFromMongo();
  });

  it("enforces single-owner partial unique index, cross-space isolation, viewer 403, editor 403 on rename, sole-owner leave block, immediate revocation, and zero email/secret leaks", async () => {
    const owner = await signUpAndSignIn(
      app,
      smtp.otps,
      "Owner User",
      "owner@example.test",
      "StrongPassword!123"
    );
    const otherUser = await signUpAndSignIn(
      app,
      smtp.otps,
      "Other User",
      "other@example.test",
      "StrongPassword!123"
    );

    // Owner creates Space A
    const createSpaceA = await request(app)
      .post("/api/spaces")
      .set("Cookie", owner.cookie)
      .send({ name: "Nair Family", role: "viewer" }); // client-supplied role ignored
    expect(createSpaceA.status).toBe(201);
    expect(createSpaceA.headers["cache-control"]).toBe("no-store, private");
    const spaceAId = createSpaceA.body.space.id as string;
    expect(createSpaceA.body.space.role).toBe("owner");

    // Partial unique index blocks a second active owner in Space A
    await expect(
      MembershipModel.create({
        familySpaceId: new Types.ObjectId(spaceAId),
        userId: otherUser.userId,
        role: "owner",
        status: "active",
      })
    ).rejects.toThrow();

    // Malformed spaceId returns 400 VALIDATION_ERROR (not 500)
    const malformed = await request(app)
      .get("/api/spaces/not-an-objectid/tree")
      .set("Cookie", owner.cookie);
    expect(malformed.status).toBe(400);

    // Cross-space isolation: otherUser (not in Space A) gets 403 FORBIDDEN
    const crossRead = await request(app)
      .get(`/api/spaces/${spaceAId}/tree`)
      .set("Cookie", otherUser.cookie);
    expect(crossRead.status).toBe(403);

    const crossWrite = await request(app)
      .post(`/api/spaces/${spaceAId}/people`)
      .set("Cookie", otherUser.cookie)
      .send({ displayName: "Intruder", lifeStatus: "living" });
    expect(crossWrite.status).toBe(403);

    // Sole owner blocked from leaving (409 SOLE_OWNER_CANNOT_LEAVE)
    const ownerLeave = await request(app)
      .post(`/api/spaces/${spaceAId}/leave`)
      .set("Cookie", owner.cookie);
    expect(ownerLeave.status).toBe(409);
    expect(ownerLeave.body.code).toBe("SOLE_OWNER_CANNOT_LEAVE");

    // Seed otherUser as viewer in Space A
    await MembershipModel.create({
      familySpaceId: new Types.ObjectId(spaceAId),
      userId: otherUser.userId,
      role: "viewer",
      status: "active",
      linkedPersonId: new Types.ObjectId(),
    });

    // Viewer can read tree; payload has ZERO emails or userIds
    const viewerTree = await request(app)
      .get(`/api/spaces/${spaceAId}/tree`)
      .set("Cookie", otherUser.cookie);
    expect(viewerTree.status).toBe(200);
    expect(viewerTree.body.space.myRole).toBe("viewer");
    const serialized = JSON.stringify(viewerTree.body);
    expect(serialized).not.toContain("owner@example.test");
    expect(serialized).not.toContain("other@example.test");
    expect(serialized).not.toContain(owner.userId);
    expect(serialized).not.toContain(otherUser.userId);

    // Viewer receives 403 FORBIDDEN on writes & rename (even if spoofing role in body)
    const viewerWrite = await request(app)
      .post(`/api/spaces/${spaceAId}/people`)
      .set("Cookie", otherUser.cookie)
      .send({
        displayName: "Blocked",
        lifeStatus: "living",
        role: "owner",
        familySpaceId: spaceAId,
      });
    expect(viewerWrite.status).toBe(403);

    const viewerRename = await request(app)
      .patch(`/api/spaces/${spaceAId}`)
      .set("Cookie", otherUser.cookie)
      .send({ name: "Hacked" });
    expect(viewerRename.status).toBe(403);

    // Upgrade otherUser to editor -> can add person, still 403 on owner rename
    await MembershipModel.updateOne(
      { familySpaceId: new Types.ObjectId(spaceAId), userId: otherUser.userId },
      { $set: { role: "editor" } }
    );

    const editorAdd = await request(app)
      .post(`/api/spaces/${spaceAId}/people`)
      .set("Cookie", otherUser.cookie)
      .send({ displayName: "രാഘവൻ നായർ", lifeStatus: "living" });
    expect(editorAdd.status).toBe(201);

    const editorRename = await request(app)
      .patch(`/api/spaces/${spaceAId}`)
      .set("Cookie", otherUser.cookie)
      .send({ name: "Editor Rename Blocked" });
    expect(editorRename.status).toBe(403);

    // Editor leaves -> status becomes revoked, linkedPersonId cleared, next request returns 403 immediately
    const editorLeave = await request(app)
      .post(`/api/spaces/${spaceAId}/leave`)
      .set("Cookie", otherUser.cookie);
    expect(editorLeave.status).toBe(200);

    const revokedMembership = await MembershipModel.findOne({
      familySpaceId: new Types.ObjectId(spaceAId),
      userId: otherUser.userId,
    }).lean();
    expect(revokedMembership?.status).toBe("revoked");
    expect(revokedMembership?.linkedPersonId).toBeNull();

    const revokedRead = await request(app)
      .get(`/api/spaces/${spaceAId}/tree`)
      .set("Cookie", otherUser.cookie);
    expect(revokedRead.status).toBe(403);
  });
});
