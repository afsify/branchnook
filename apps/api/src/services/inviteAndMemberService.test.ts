import crypto from "node:crypto";
import net from "node:net";
import { Writable } from "node:stream";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createAuth } from "../auth/auth.js";
import { connectToMongo, disconnectFromMongo } from "../db/connection.js";
import {
  ensureCollectionsAndIndexes,
  FamilySpaceModel,
  InviteModel,
  MembershipModel,
  PersonModel,
} from "../db/models.js";
import { createRedactedLogger } from "../lib/logger.js";
import { archivePersonAtomic, restorePersonAtomic } from "./treeService.js";

const TEST_MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://127.0.0.1:27018/branchnook_test?replicaSet=rs0";

interface CapturedEmail {
  raw: string;
  otp: string | null;
  inviteToken: string | null;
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
            const decoded = dataBuffer
              .replace(/=\r?\n/g, "")
              .replace(/=3D/gi, "=");
            const otpMatch = decoded.match(/\b(\d{6})\b/);
            const tokenMatch = decoded.match(/\/invite\?token=([A-Za-z0-9_-]+)/);
            emails.push({
              raw: decoded,
              otp: otpMatch?.[1] ?? null,
              inviteToken: tokenMatch?.[1]
                ? decodeURIComponent(tokenMatch[1])
                : null,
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
          socket.write("250 2.1.0 OK\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 2.0.0 Bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Failed to bind SMTP capture server."));
        return;
      }
      resolve({
        port: address.port,
        emails,
        close: () =>
          new Promise<void>((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          }),
      });
    });
  });
}

async function signUpAndVerifyUser(
  app: ReturnType<typeof createApp>,
  emails: CapturedEmail[],
  params: { name: string; email: string; password: string }
): Promise<{ userId: string; cookie: string }> {
  const startIdx = emails.length;
  const signUpRes = await request(app)
    .post("/api/auth/sign-up/email")
    .set("Origin", "http://127.0.0.1:5173")
    .send(params);
  expect(signUpRes.status).toBe(200);

  const otpEmail = emails.slice(startIdx).find((e) => e.otp !== null);
  expect(otpEmail?.otp).toBeTruthy();

  const verifyRes = await request(app)
    .post("/api/auth/email-otp/verify-email")
    .set("Origin", "http://127.0.0.1:5173")
    .send({ email: params.email, otp: otpEmail!.otp });
  expect(verifyRes.status).toBe(200);

  const signInRes = await request(app)
    .post("/api/auth/sign-in/email")
    .set("Origin", "http://127.0.0.1:5173")
    .send({ email: params.email, password: params.password });
  expect(signInRes.status).toBe(200);

  const setCookie = signInRes.headers["set-cookie"] as string[] | undefined;
  expect(setCookie?.length).toBeGreaterThan(0);

  return {
    userId: (signInRes.body as { user: { id: string } }).user.id,
    cookie: setCookie!.map((c) => c.split(";")[0]).join("; "),
  };
}

describe("M3.3 invites, members, 1:1 person link, export, and space deletion", () => {
  let smtp: Awaited<ReturnType<typeof startLoopbackSmtpCapture>>;
  let app: ReturnType<typeof createApp>;
  let capturedLogs: string[] = [];
  let prevSmtpHost: string | undefined;
  let prevSmtpPort: string | undefined;
  let authDb: NonNullable<
    Awaited<ReturnType<typeof connectToMongo>>["connection"]["db"]
  >;
  let authClient: ReturnType<
    Awaited<ReturnType<typeof connectToMongo>>["connection"]["getClient"]
  >;

  beforeAll(async () => {
    const mongooseInstance = await connectToMongo(TEST_MONGODB_URI);
    await ensureCollectionsAndIndexes();
    authDb = mongooseInstance.connection.db!;
    authClient = mongooseInstance.connection.getClient();
    smtp = await startLoopbackSmtpCapture();

    prevSmtpHost = process.env.SMTP_HOST;
    prevSmtpPort = process.env.SMTP_PORT;
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(smtp.port);
  });

  beforeEach(async () => {
    capturedLogs = [];
    smtp.emails.length = 0;

    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        capturedLogs.push(chunk.toString("utf8"));
        callback();
      },
    });
    const logger = createRedactedLogger(logStream);

    const auth = createAuth({
      db: authDb,
      client: authClient,
      logger,
      smtpConfig: {
        host: "127.0.0.1",
        port: smtp.port,
        from: "BranchNook <no-reply@branchnook.example.test>",
      },
      otpRateLimitMax: 50,
      relaxAuthRateLimitForTests: true,
    });

    app = createApp(auth, logger);
    const db = mongoose.connection.db;
    if (db) {
      for (const col of [
        "user",
        "session",
        "account",
        "verification",
        "rateLimit",
        "family_spaces",
        "people",
        "relationships",
        "memberships",
        "invites",
      ]) {
        try {
          await db.collection(col).deleteMany({});
        } catch {
          // Collection may not exist yet.
        }
      }
    }
  });

  afterAll(async () => {
    process.env.SMTP_HOST = prevSmtpHost;
    process.env.SMTP_PORT = prevSmtpPort;
    await smtp.close();
    await disconnectFromMongo();
  });

  it("handles invite creation, tokenHash storage, concurrent acceptance, wrong-email, expired/revoked, and zero extra Person cards", async () => {
    const owner = await signUpAndVerifyUser(app, smtp.emails, {
      name: "Asha Nair",
      email: "asha.owner@example.test",
      password: "Password1234!",
    });
    const bob = await signUpAndVerifyUser(app, smtp.emails, {
      name: "Bob Nair",
      email: "bob.editor@example.test",
      password: "Password1234!",
    });
    const carol = await signUpAndVerifyUser(app, smtp.emails, {
      name: "Carol Nair",
      email: "carol.other@example.test",
      password: "Password1234!",
    });

    const spaceRes = await request(app)
      .post("/api/spaces")
      .set("Cookie", owner.cookie)
      .send({ name: "Nair Family" });
    expect(spaceRes.status).toBe(201);
    const spaceId = (spaceRes.body as { space: { id: string } }).space.id;

    // Create invite for Bob
    const emailStart = smtp.emails.length;
    const inviteRes = await request(app)
      .post(`/api/spaces/${spaceId}/invites`)
      .set("Cookie", owner.cookie)
      .send({ email: "Bob.Editor@example.test", role: "editor" });
    expect(inviteRes.status).toBe(201);
    expect(JSON.stringify(inviteRes.body)).not.toContain("tokenHash");

    const inviteMail = smtp.emails
      .slice(emailStart)
      .find((e) => e.inviteToken !== null);
    expect(inviteMail?.inviteToken).toBeTruthy();
    const rawToken = inviteMail!.inviteToken!;
    const expectedHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    // Verify DB stores tokenHash only, never rawToken
    const storedInvite = await InviteModel.findOne({
      familySpaceId: new Types.ObjectId(spaceId),
      emailNormalized: "bob.editor@example.test",
    }).lean();
    expect(storedInvite?.tokenHash).toBe(expectedHash);
    expect(JSON.stringify(storedInvite)).not.toContain(rawToken);

    // Duplicate pending invite is rejected
    const dupInviteRes = await request(app)
      .post(`/api/spaces/${spaceId}/invites`)
      .set("Cookie", owner.cookie)
      .send({ email: "bob.editor@example.test", role: "viewer" });
    expect(dupInviteRes.status).toBe(409);
    expect((dupInviteRes.body as { code: string }).code).toBe(
      "PENDING_INVITE_EXISTS"
    );

    // Wrong email cannot accept
    const wrongEmailRes = await request(app)
      .post("/api/invites/accept")
      .set("Cookie", carol.cookie)
      .send({ token: rawToken });
    expect(wrongEmailRes.status).toBe(403);
    expect((wrongEmailRes.body as { code: string }).code).toBe(
      "INVITE_EMAIL_MISMATCH"
    );

    // Concurrent acceptance allows exactly 1 winner
    const [accept1, accept2] = await Promise.all([
      request(app)
        .post("/api/invites/accept")
        .set("Cookie", bob.cookie)
        .send({ token: rawToken }),
      request(app)
        .post("/api/invites/accept")
        .set("Cookie", bob.cookie)
        .send({ token: rawToken }),
    ]);
    const statuses = [accept1.status, accept2.status].sort();
    expect(statuses).toEqual([200, 410]);

    // Zero Person cards created on accept
    const personCount = await PersonModel.countDocuments({
      familySpaceId: new Types.ObjectId(spaceId),
    });
    expect(personCount).toBe(0);

    // Replay after acceptance fails with 410
    const replayRes = await request(app)
      .post("/api/invites/accept")
      .set("Cookie", bob.cookie)
      .send({ token: rawToken });
    expect(replayRes.status).toBe(410);

    // Inviting an already active member returns 409 ALREADY_MEMBER
    const alreadyMemberInviteRes = await request(app)
      .post(`/api/spaces/${spaceId}/invites`)
      .set("Cookie", owner.cookie)
      .send({ email: "bob.editor@example.test", role: "viewer" });
    expect(alreadyMemberInviteRes.status).toBe(409);
    expect((alreadyMemberInviteRes.body as { code: string }).code).toBe(
      "ALREADY_MEMBER"
    );

    // Non-owner (editor Bob) gets 403 on owner-only endpoints
    const bobMembersRes = await request(app)
      .get(`/api/spaces/${spaceId}/members`)
      .set("Cookie", bob.cookie);
    expect(bobMembersRes.status).toBe(403);

    const bobInviteRes = await request(app)
      .post(`/api/spaces/${spaceId}/invites`)
      .set("Cookie", bob.cookie)
      .send({ email: "carol.other@example.test", role: "viewer" });
    expect(bobInviteRes.status).toBe(403);

    // Revoking a pending invite prevents acceptance (410)
    const carolStart = smtp.emails.length;
    const carolInviteRes = await request(app)
      .post(`/api/spaces/${spaceId}/invites`)
      .set("Cookie", owner.cookie)
      .send({ email: "carol.other@example.test", role: "viewer" });
    expect(carolInviteRes.status).toBe(201);
    const carolInviteId = (carolInviteRes.body as { invite: { id: string } })
      .invite.id;
    const carolToken = smtp.emails
      .slice(carolStart)
      .find((e) => e.inviteToken !== null)!.inviteToken!;

    const revokeRes = await request(app)
      .post(`/api/spaces/${spaceId}/invites/${carolInviteId}/revoke`)
      .set("Cookie", owner.cookie);
    expect(revokeRes.status).toBe(200);

    const carolAcceptRevoked = await request(app)
      .post("/api/invites/accept")
      .set("Cookie", carol.cookie)
      .send({ token: carolToken });
    expect(carolAcceptRevoked.status).toBe(410);

    // Pino logs must contain zero raw tokens, tokenHash values, or emails
    const allLogs = capturedLogs.join("\n");
    expect(allLogs).not.toContain(rawToken);
    expect(allLogs).not.toContain(expectedHash);
    expect(allLogs).not.toContain("bob.editor@example.test");
    expect(allLogs).not.toContain("asha.owner@example.test");
  });

  it("enforces member role changes, revocation, 1:1 linkedPersonId rules, archive/restore clearing, export, and space deletion", async () => {
    const owner = await signUpAndVerifyUser(app, smtp.emails, {
      name: "Asha Nair",
      email: "owner2@example.test",
      password: "Password1234!",
    });
    const viewerUser = await signUpAndVerifyUser(app, smtp.emails, {
      name: "Rohan Nair",
      email: "viewer2@example.test",
      password: "Password1234!",
    });

    const space1Res = await request(app)
      .post("/api/spaces")
      .set("Cookie", owner.cookie)
      .send({ name: "കുടുംബം" });
    expect(space1Res.status).toBe(201);
    const space1Id = (space1Res.body as { space: { id: string } }).space.id;

    const space2Res = await request(app)
      .post("/api/spaces")
      .set("Cookie", owner.cookie)
      .send({ name: "Second Space" });
    expect(space2Res.status).toBe(201);
    const space2Id = (space2Res.body as { space: { id: string } }).space.id;

    // Add a Person in space1 and another Person in space2
    const p1Res = await request(app)
      .post(`/api/spaces/${space1Id}/people`)
      .set("Cookie", owner.cookie)
      .send({ displayName: "Meera Nair", lifeStatus: "living" });
    expect(p1Res.status).toBe(201);
    const p1Id = (p1Res.body as { person: { id: string; version: number } })
      .person.id;

    const p2Res = await request(app)
      .post(`/api/spaces/${space2Id}/people`)
      .set("Cookie", owner.cookie)
      .send({ displayName: "Other Person", lifeStatus: "living" });
    expect(p2Res.status).toBe(201);
    const p2Id = (p2Res.body as { person: { id: string } }).person.id;

    // Invite viewerUser as viewer and accept
    const mailIdx = smtp.emails.length;
    await request(app)
      .post(`/api/spaces/${space1Id}/invites`)
      .set("Cookie", owner.cookie)
      .send({ email: "viewer2@example.test", role: "viewer" });
    const token = smtp.emails.slice(mailIdx).find((e) => e.inviteToken)!.inviteToken!;

    const acceptRes = await request(app)
      .post("/api/invites/accept")
      .set("Cookie", viewerUser.cookie)
      .send({ token });
    expect(acceptRes.status).toBe(200);

    // List members
    const membersRes = await request(app)
      .get(`/api/spaces/${space1Id}/members`)
      .set("Cookie", owner.cookie);
    expect(membersRes.status).toBe(200);
    const members = (
      membersRes.body as {
        members: { id: string; email: string; role: string }[];
      }
    ).members;
    const ownerMember = members.find((m) => m.role === "owner")!;
    const viewerMember = members.find((m) => m.email === "viewer2@example.test")!;

    // Owner role is immutable & cannot be revoked
    const ownerRoleRes = await request(app)
      .patch(`/api/spaces/${space1Id}/members/${ownerMember.id}`)
      .set("Cookie", owner.cookie)
      .send({ role: "editor" });
    expect(ownerRoleRes.status).toBe(409);

    const revokeOwnerRes = await request(app)
      .delete(`/api/spaces/${space1Id}/members/${ownerMember.id}`)
      .set("Cookie", owner.cookie);
    expect(revokeOwnerRes.status).toBe(409);

    // 1:1 linkedPersonId rejects cross-family person
    const crossLinkRes = await request(app)
      .patch(`/api/spaces/${space1Id}/members/${viewerMember.id}/person-link`)
      .set("Cookie", owner.cookie)
      .send({ personId: p2Id });
    expect(crossLinkRes.status).toBe(404);

    // Link viewerMember to p1Id
    const linkRes = await request(app)
      .patch(`/api/spaces/${space1Id}/members/${viewerMember.id}/person-link`)
      .set("Cookie", owner.cookie)
      .send({ personId: p1Id });
    expect(linkRes.status).toBe(200);

    // Duplicate 1:1 link by ownerMember fails with 409 PERSON_ALREADY_LINKED
    const dupLinkRes = await request(app)
      .patch(`/api/spaces/${space1Id}/members/${ownerMember.id}/person-link`)
      .set("Cookie", owner.cookie)
      .send({ personId: p1Id });
    expect(dupLinkRes.status).toBe(409);
    expect((dupLinkRes.body as { code: string }).code).toBe(
      "PERSON_ALREADY_LINKED"
    );

    // Linked viewer STILL gets 403 when trying to edit their own linked Person card
    const viewerEditOwnCard = await request(app)
      .patch(`/api/spaces/${space1Id}/people/${p1Id}`)
      .set("Cookie", viewerUser.cookie)
      .send({ displayName: "Meera Edited", lifeStatus: "living", version: 1 });
    expect(viewerEditOwnCard.status).toBe(403);

    // Archiving linked Person clears linkedPersonId without revoking access; restore does NOT re-link
    await archivePersonAtomic({
      familySpaceId: new Types.ObjectId(space1Id),
      personId: p1Id,
      version: 1,
    });
    const afterArchiveMember = await MembershipModel.findById(
      viewerMember.id
    ).lean();
    expect(afterArchiveMember?.status).toBe("active");
    expect(afterArchiveMember?.linkedPersonId).toBeNull();

    await restorePersonAtomic({
      familySpaceId: new Types.ObjectId(space1Id),
      personId: p1Id,
      version: 2,
    });
    const afterRestoreMember = await MembershipModel.findById(
      viewerMember.id
    ).lean();
    expect(afterRestoreMember?.linkedPersonId).toBeNull();

    // Role toggle viewer -> editor
    const promoteRes = await request(app)
      .patch(`/api/spaces/${space1Id}/members/${viewerMember.id}`)
      .set("Cookie", owner.cookie)
      .send({ role: "editor" });
    expect(promoteRes.status).toBe(200);

    // Export JSON (Malayalam space name -> safe ASCII filename, zero emails/user IDs/secrets)
    const exportRes = await request(app)
      .get(`/api/spaces/${space1Id}/export`)
      .set("Cookie", owner.cookie);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers["content-disposition"]).toBe(
      'attachment; filename="branchnook-space.json"'
    );
    const exportJsonStr = JSON.stringify(exportRes.body);
    expect(exportJsonStr).not.toContain("owner2@example.test");
    expect(exportJsonStr).not.toContain("viewer2@example.test");
    expect(exportJsonStr).not.toContain("tokenHash");

    // Revoke member -> immediate 403 on next request, Person card stays intact
    const revokeMemberRes = await request(app)
      .delete(`/api/spaces/${space1Id}/members/${viewerMember.id}`)
      .set("Cookie", owner.cookie);
    expect(revokeMemberRes.status).toBe(200);

    const revokedTreeRes = await request(app)
      .get(`/api/spaces/${space1Id}/tree`)
      .set("Cookie", viewerUser.cookie);
    expect(revokedTreeRes.status).toBe(403);

    const personStillExists = await PersonModel.findById(p1Id).lean();
    expect(personStillExists).toBeTruthy();

    // Delete space requires exact confirmName and isolates space2
    const badDeleteRes = await request(app)
      .delete(`/api/spaces/${space1Id}`)
      .set("Cookie", owner.cookie)
      .send({ confirmName: "Wrong" });
    expect(badDeleteRes.status).toBe(400);

    const goodDeleteRes = await request(app)
      .delete(`/api/spaces/${space1Id}`)
      .set("Cookie", owner.cookie)
      .send({ confirmName: "കുടുംബം" });
    expect(goodDeleteRes.status).toBe(200);

    const deletedSpaceDoc = await FamilySpaceModel.findById(space1Id).lean();
    expect(deletedSpaceDoc).toBeNull();

    // space2 remains completely untouched
    const space2TreeRes = await request(app)
      .get(`/api/spaces/${space2Id}/tree`)
      .set("Cookie", owner.cookie);
    expect(space2TreeRes.status).toBe(200);
    expect(
      (space2TreeRes.body as { people: unknown[] }).people.length
    ).toBe(1);
  });
});
