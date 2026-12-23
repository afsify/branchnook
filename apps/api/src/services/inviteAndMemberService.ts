import crypto from "node:crypto";
import mongoose, { Types } from "mongoose";
import type { Logger } from "pino";
import {
  FamilySpaceModel,
  InviteModel,
  MembershipModel,
  PersonModel,
  RelationshipModel,
} from "../db/models.js";
import { createRedactedLogger } from "../lib/logger.js";
import {
  getDefaultSmtpConfig,
  sendSpaceInviteEmail,
  type SmtpConfig,
} from "../lib/mailer.js";
import {
  getActiveTree,
  listArchivedPeople,
  runWithWriteConflictRetry,
  type SerializedPerson,
  type SerializedRelationship,
} from "./treeService.js";

export type InviteAndMemberErrorCode =
  | "VALIDATION_ERROR"
  | "ALREADY_MEMBER"
  | "PENDING_INVITE_EXISTS"
  | "INVITE_NOT_FOUND"
  | "INVITE_NOT_PENDING"
  | "INVITE_INVALID"
  | "INVITE_UNAVAILABLE"
  | "INVITE_EMAIL_MISMATCH"
  | "MEMBER_NOT_FOUND"
  | "OWNER_ROLE_IMMUTABLE"
  | "SOLE_OWNER_CANNOT_BE_REVOKED"
  | "PERSON_NOT_FOUND"
  | "PERSON_ALREADY_LINKED"
  | "SPACE_NOT_FOUND"
  | "CONFIRMATION_MISMATCH";

export class InviteAndMemberError extends Error {
  readonly statusCode: number;
  readonly code: InviteAndMemberErrorCode;

  constructor(
    message: string,
    statusCode: number,
    code: InviteAndMemberErrorCode
  ) {
    super(message);
    this.name = "InviteAndMemberError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hashInviteToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return code === 11000;
}

export function sanitizeExportSlug(spaceName: string): string {
  const ascii = spaceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ascii || "space";
}

export async function createSpaceInviteOwnerOnly(input: {
  familySpaceId: Types.ObjectId;
  spaceName?: string;
  invitedByUserId: string;
  email: string;
  role: string;
  appOrigin?: string;
  smtpConfig?: SmtpConfig;
  logger?: Logger;
}): Promise<{
  invite: {
    id: string;
    emailNormalized: string;
    role: "editor" | "viewer";
    status: "pending";
    expiresAt: string;
    createdAt: string;
  };
}> {
  const emailNormalized = input.email.trim().toLowerCase();
  if (!emailNormalized || !BASIC_EMAIL_REGEX.test(emailNormalized)) {
    throw new InviteAndMemberError(
      "A valid email address is required.",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (input.role !== "editor" && input.role !== "viewer") {
    throw new InviteAndMemberError(
      "Invite role must be editor or viewer.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const db = mongoose.connection.db;
  if (db) {
    const existingUser = await db
      .collection("user")
      .findOne({ email: emailNormalized });
    if (existingUser) {
      const existingUserId = String(existingUser._id ?? existingUser.id ?? "");
      if (existingUserId) {
        const activeMembership = await MembershipModel.findOne({
          familySpaceId: input.familySpaceId,
          userId: existingUserId,
          status: "active",
        }).lean();
        if (activeMembership) {
          throw new InviteAndMemberError(
            "A user with that email is already an active member of this space.",
            409,
            "ALREADY_MEMBER"
          );
        }
      }
    }
  }

  const now = new Date();
  const existingPendingInvite = await InviteModel.findOne({
    familySpaceId: input.familySpaceId,
    status: "pending",
    emailNormalized,
    expiresAt: { $gt: now },
  }).lean();

  if (existingPendingInvite) {
    throw new InviteAndMemberError(
      "An active pending invite already exists for this email.",
      409,
      "PENDING_INVITE_EXISTS"
    );
  }

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = new Date(now.getTime() + INVITE_EXPIRY_MS);

  const created = await InviteModel.create({
    familySpaceId: input.familySpaceId,
    emailNormalized,
    role: input.role,
    tokenHash,
    status: "pending",
    expiresAt,
    invitedByUserId: input.invitedByUserId,
    acceptedByUserId: null,
    acceptedAt: null,
    revokedAt: null,
    createdAt: now,
  });

  const appOrigin =
    input.appOrigin ??
    process.env.APP_ORIGIN ??
    process.env.WEB_APP_URL ??
    "http://127.0.0.1:5173";
  const inviteUrl = `${appOrigin.replace(/\/$/, "")}/invite?token=${encodeURIComponent(rawToken)}`;
  const logger = input.logger ?? createRedactedLogger();
  const smtpConfig = input.smtpConfig ?? getDefaultSmtpConfig();

  const spaceName =
    input.spaceName ??
    (await FamilySpaceModel.findById(input.familySpaceId)
      .select({ name: 1 })
      .lean())?.name ??
    "Family Space";

  await sendSpaceInviteEmail(
    {
      to: emailNormalized,
      spaceName,
      role: input.role,
      inviteUrl,
    },
    smtpConfig,
    logger
  );

  return {
    invite: {
      id: created._id.toHexString(),
      emailNormalized: created.emailNormalized,
      role: created.role,
      status: "pending",
      expiresAt: created.expiresAt.toISOString(),
      createdAt: created.createdAt.toISOString(),
    },
  };
}

export async function revokeSpaceInviteOwnerOnly(input: {
  familySpaceId: Types.ObjectId;
  inviteId: string;
}): Promise<{
  invite: {
    id: string;
    emailNormalized: string;
    role: "editor" | "viewer";
    status: "revoked";
    revokedAt: string;
  };
}> {
  if (!Types.ObjectId.isValid(input.inviteId)) {
    throw new InviteAndMemberError(
      "Invalid inviteId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const inviteObjectId = new Types.ObjectId(input.inviteId);
  const now = new Date();

  const updated = await InviteModel.findOneAndUpdate(
    {
      _id: inviteObjectId,
      familySpaceId: input.familySpaceId,
      status: "pending",
    },
    {
      $set: { status: "revoked", revokedAt: now },
    },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    const existing = await InviteModel.findOne({
      _id: inviteObjectId,
      familySpaceId: input.familySpaceId,
    }).lean();

    if (!existing) {
      throw new InviteAndMemberError(
        "Invite not found in this space.",
        404,
        "INVITE_NOT_FOUND"
      );
    }

    throw new InviteAndMemberError(
      "Only pending invites can be revoked.",
      409,
      "INVITE_NOT_PENDING"
    );
  }

  return {
    invite: {
      id: updated._id.toHexString(),
      emailNormalized: updated.emailNormalized,
      role: updated.role,
      status: "revoked",
      revokedAt: (updated.revokedAt ?? now).toISOString(),
    },
  };
}

export async function acceptSpaceInviteAtomic(input: {
  token: string;
  userId: string;
  userEmail: string;
}): Promise<{
  space: {
    id: string;
    name: string;
    role: "editor" | "viewer";
  };
}> {
  const trimmedToken = input.token.trim();
  if (!trimmedToken) {
    throw new InviteAndMemberError(
      "Invite token is required.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const tokenHash = hashInviteToken(trimmedToken);
  const userEmailNormalized = input.userEmail.trim().toLowerCase();

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let resultSpace: {
      id: string;
      name: string;
      role: "editor" | "viewer";
    } | null = null;

    try {
      await session.withTransaction(async () => {
        const now = new Date();
        const invite = await InviteModel.findOne({ tokenHash })
          .session(session)
          .lean();

        if (!invite) {
          throw new InviteAndMemberError(
            "This invite link is invalid.",
            404,
            "INVITE_INVALID"
          );
        }

        if (
          invite.status !== "pending" ||
          invite.expiresAt.getTime() <= now.getTime()
        ) {
          throw new InviteAndMemberError(
            "This invite is no longer available.",
            410,
            "INVITE_UNAVAILABLE"
          );
        }

        if (invite.emailNormalized !== userEmailNormalized) {
          throw new InviteAndMemberError(
            "This invite was sent to a different email address.",
            403,
            "INVITE_EMAIL_MISMATCH"
          );
        }

        const existingMembership = await MembershipModel.findOne({
          familySpaceId: invite.familySpaceId,
          userId: input.userId,
        })
          .session(session)
          .lean();

        if (existingMembership && existingMembership.status === "active") {
          throw new InviteAndMemberError(
            "You are already an active member of this family space.",
            409,
            "ALREADY_MEMBER"
          );
        }

        const acceptedInvite = await InviteModel.findOneAndUpdate(
          {
            _id: invite._id,
            status: "pending",
            expiresAt: { $gt: now },
          },
          {
            $set: {
              status: "accepted",
              acceptedByUserId: input.userId,
              acceptedAt: now,
            },
          },
          { returnDocument: "after", session }
        ).lean();

        if (!acceptedInvite) {
          throw new InviteAndMemberError(
            "This invite is no longer available.",
            410,
            "INVITE_UNAVAILABLE"
          );
        }

        if (existingMembership) {
          await MembershipModel.updateOne(
            { _id: existingMembership._id },
            {
              $set: {
                status: "active",
                role: invite.role,
                linkedPersonId: null,
                invitedByUserId: invite.invitedByUserId,
                joinedAt: now,
                revokedAt: null,
              },
            },
            { session }
          );
        } else {
          await MembershipModel.create(
            [
              {
                familySpaceId: invite.familySpaceId,
                userId: input.userId,
                role: invite.role,
                status: "active",
                linkedPersonId: null,
                invitedByUserId: invite.invitedByUserId,
                joinedAt: now,
                revokedAt: null,
              },
            ],
            { session }
          );
        }

        const space = await FamilySpaceModel.findById(invite.familySpaceId)
          .session(session)
          .lean();

        if (!space) {
          throw new InviteAndMemberError(
            "Family space not found.",
            404,
            "SPACE_NOT_FOUND"
          );
        }

        resultSpace = {
          id: space._id.toHexString(),
          name: space.name,
          role: invite.role,
        };
      });
    } finally {
      await session.endSession();
    }

    if (!resultSpace) {
      throw new Error("Failed to accept invite.");
    }
    return { space: resultSpace };
  });
}

export interface SpaceMemberSummary {
  id: string;
  name: string;
  email: string;
  role: "owner" | "editor" | "viewer";
  linkedPersonId: string | null;
  linkedPersonName: string | null;
  joinedAt: string;
}

export interface SpacePendingInviteSummary {
  id: string;
  emailNormalized: string;
  role: "editor" | "viewer";
  expiresAt: string;
  createdAt: string;
}

export async function listSpaceMembersAndInvitesOwnerOnly(
  familySpaceId: Types.ObjectId
): Promise<{
  members: SpaceMemberSummary[];
  pendingInvites: SpacePendingInviteSummary[];
}> {
  const memberships = await MembershipModel.find({
    familySpaceId,
    status: "active",
  })
    .sort({ joinedAt: 1 })
    .lean();

  const userObjectIds = memberships
    .map((m) => m.userId)
    .filter((id) => Types.ObjectId.isValid(id))
    .map((id) => new Types.ObjectId(id));
  const userStringIds = memberships.map((m) => m.userId);

  const userMap = new Map<string, { name: string; email: string }>();
  const db = mongoose.connection.db;
  if (db && memberships.length > 0) {
    const userDocs = await db
      .collection("user")
      .find({
        $or: [
          ...(userObjectIds.length > 0 ? [{ _id: { $in: userObjectIds } }] : []),
          { id: { $in: userStringIds } },
        ],
      })
      .toArray();

    for (const u of userDocs) {
      const uid = String(u._id ?? u.id ?? "");
      const name = typeof u.name === "string" ? u.name : "Member";
      const email = typeof u.email === "string" ? u.email : "";
      if (uid) userMap.set(uid, { name, email });
      if (typeof u.id === "string") userMap.set(u.id, { name, email });
    }
  }

  const linkedPersonIds = memberships
    .map((m) => m.linkedPersonId)
    .filter((id): id is Types.ObjectId => id !== null);

  const personNameMap = new Map<string, string>();
  if (linkedPersonIds.length > 0) {
    const people = await PersonModel.find({
      _id: { $in: linkedPersonIds },
      familySpaceId,
      isArchived: false,
    })
      .select({ _id: 1, displayName: 1 })
      .lean();
    for (const p of people) {
      personNameMap.set(p._id.toHexString(), p.displayName);
    }
  }

  const roleOrder: Record<"owner" | "editor" | "viewer", number> = {
    owner: 0,
    editor: 1,
    viewer: 2,
  };

  const members: SpaceMemberSummary[] = memberships
    .map((m) => {
      const userInfo = userMap.get(m.userId);
      const linkedId = m.linkedPersonId ? m.linkedPersonId.toHexString() : null;
      return {
        id: m._id.toHexString(),
        name: userInfo?.name ?? "Member",
        email: userInfo?.email ?? "",
        role: m.role,
        linkedPersonId: linkedId,
        linkedPersonName: linkedId ? (personNameMap.get(linkedId) ?? null) : null,
        joinedAt: m.joinedAt.toISOString(),
      };
    })
    .sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);

  const now = new Date();
  const pendingDocs = await InviteModel.find({
    familySpaceId,
    status: "pending",
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .select({
      _id: 1,
      emailNormalized: 1,
      role: 1,
      expiresAt: 1,
      createdAt: 1,
    })
    .lean();

  const pendingInvites: SpacePendingInviteSummary[] = pendingDocs.map((inv) => ({
    id: inv._id.toHexString(),
    emailNormalized: inv.emailNormalized,
    role: inv.role,
    expiresAt: inv.expiresAt.toISOString(),
    createdAt: inv.createdAt.toISOString(),
  }));

  return { members, pendingInvites };
}

export async function updateMemberRoleOwnerOnly(input: {
  familySpaceId: Types.ObjectId;
  memberId: string;
  role: string;
}): Promise<{ member: { id: string; role: "editor" | "viewer" } }> {
  if (!Types.ObjectId.isValid(input.memberId)) {
    throw new InviteAndMemberError(
      "Invalid memberId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (input.role !== "editor" && input.role !== "viewer") {
    throw new InviteAndMemberError(
      "Role must be editor or viewer.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const memberObjectId = new Types.ObjectId(input.memberId);
  const existing = await MembershipModel.findOne({
    _id: memberObjectId,
    familySpaceId: input.familySpaceId,
    status: "active",
  }).lean();

  if (!existing) {
    throw new InviteAndMemberError(
      "Active member not found in this space.",
      404,
      "MEMBER_NOT_FOUND"
    );
  }

  if (existing.role === "owner") {
    throw new InviteAndMemberError(
      "The sole owner role cannot be changed.",
      409,
      "OWNER_ROLE_IMMUTABLE"
    );
  }

  await MembershipModel.updateOne(
    { _id: memberObjectId, familySpaceId: input.familySpaceId, status: "active" },
    { $set: { role: input.role } }
  );

  return {
    member: {
      id: input.memberId,
      role: input.role,
    },
  };
}

export async function revokeMemberOwnerOnly(input: {
  familySpaceId: Types.ObjectId;
  memberId: string;
}): Promise<{ revokedMemberId: string }> {
  if (!Types.ObjectId.isValid(input.memberId)) {
    throw new InviteAndMemberError(
      "Invalid memberId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const memberObjectId = new Types.ObjectId(input.memberId);
  const existing = await MembershipModel.findOne({
    _id: memberObjectId,
    familySpaceId: input.familySpaceId,
    status: "active",
  }).lean();

  if (!existing) {
    throw new InviteAndMemberError(
      "Active member not found in this space.",
      404,
      "MEMBER_NOT_FOUND"
    );
  }

  if (existing.role === "owner") {
    throw new InviteAndMemberError(
      "The sole owner cannot be revoked.",
      409,
      "SOLE_OWNER_CANNOT_BE_REVOKED"
    );
  }

  await MembershipModel.updateOne(
    { _id: memberObjectId, familySpaceId: input.familySpaceId, status: "active" },
    {
      $set: {
        status: "revoked",
        revokedAt: new Date(),
        linkedPersonId: null,
      },
    }
  );

  return { revokedMemberId: input.memberId };
}

export async function linkMemberToPersonOwnerOnly(input: {
  familySpaceId: Types.ObjectId;
  memberId: string;
  personId: string | null;
}): Promise<{ memberId: string; linkedPersonId: string | null }> {
  if (!Types.ObjectId.isValid(input.memberId)) {
    throw new InviteAndMemberError(
      "Invalid memberId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const memberObjectId = new Types.ObjectId(input.memberId);

  const member = await MembershipModel.findOne({
    _id: memberObjectId,
    familySpaceId: input.familySpaceId,
    status: "active",
  }).lean();

  if (!member) {
    throw new InviteAndMemberError(
      "Active member not found in this space.",
      404,
      "MEMBER_NOT_FOUND"
    );
  }

  let personObjectId: Types.ObjectId | null = null;
  if (input.personId !== null) {
    if (!Types.ObjectId.isValid(input.personId)) {
      throw new InviteAndMemberError(
        "Invalid personId.",
        400,
        "VALIDATION_ERROR"
      );
    }
    personObjectId = new Types.ObjectId(input.personId);

    const person = await PersonModel.findOne({
      _id: personObjectId,
      familySpaceId: input.familySpaceId,
      isArchived: false,
    }).lean();

    if (!person) {
      throw new InviteAndMemberError(
        "Active person not found in this space.",
        404,
        "PERSON_NOT_FOUND"
      );
    }
  }

  try {
    await MembershipModel.updateOne(
      {
        _id: memberObjectId,
        familySpaceId: input.familySpaceId,
        status: "active",
      },
      { $set: { linkedPersonId: personObjectId } }
    );
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new InviteAndMemberError(
        "This person card is already linked to another active member.",
        409,
        "PERSON_ALREADY_LINKED"
      );
    }
    throw err;
  }

  return {
    memberId: input.memberId,
    linkedPersonId: personObjectId ? personObjectId.toHexString() : null,
  };
}

export async function exportSpaceJsonOwnerOnly(
  familySpaceId: Types.ObjectId
): Promise<{
  filename: string;
  payload: {
    exportedAt: string;
    space: { id: string; name: string };
    people: SerializedPerson[];
    archivedPeople: SerializedPerson[];
    relationships: SerializedRelationship[];
  };
}> {
  const space = await FamilySpaceModel.findById(familySpaceId).lean();
  if (!space) {
    throw new InviteAndMemberError(
      "Family space not found.",
      404,
      "SPACE_NOT_FOUND"
    );
  }

  const [treeData, archivedData] = await Promise.all([
    getActiveTree(familySpaceId),
    listArchivedPeople(familySpaceId),
  ]);

  const slug = sanitizeExportSlug(space.name);
  return {
    filename: `branchnook-${slug}.json`,
    payload: {
      exportedAt: new Date().toISOString(),
      space: {
        id: space._id.toHexString(),
        name: space.name,
      },
      people: treeData.people,
      archivedPeople: archivedData.people,
      relationships: treeData.relationships,
    },
  };
}

export async function deleteSpaceOwnerOnly(input: {
  familySpaceId: Types.ObjectId;
  confirmName: string;
}): Promise<{ deletedSpaceId: string }> {
  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const space = await FamilySpaceModel.findById(input.familySpaceId)
          .session(session)
          .lean();

        if (!space) {
          throw new InviteAndMemberError(
            "Family space not found.",
            404,
            "SPACE_NOT_FOUND"
          );
        }

        if (input.confirmName !== space.name) {
          throw new InviteAndMemberError(
            "Space name confirmation does not match.",
            400,
            "CONFIRMATION_MISMATCH"
          );
        }

        await PersonModel.deleteMany(
          { familySpaceId: input.familySpaceId },
          { session }
        );
        await RelationshipModel.deleteMany(
          { familySpaceId: input.familySpaceId },
          { session }
        );
        await InviteModel.deleteMany(
          { familySpaceId: input.familySpaceId },
          { session }
        );
        await MembershipModel.deleteMany(
          { familySpaceId: input.familySpaceId },
          { session }
        );
        await FamilySpaceModel.deleteOne(
          { _id: input.familySpaceId },
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    return { deletedSpaceId: input.familySpaceId.toHexString() };
  });
}
