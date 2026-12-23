import mongoose, { Types } from "mongoose";
import { FamilySpaceModel, MembershipModel } from "../db/models.js";
import type { SpaceRole } from "../middleware/requireAuth.js";
import {
  runWithWriteConflictRetry,
  TreeValidationError,
} from "./treeService.js";

export interface SpaceSummary {
  id: string;
  name: string;
  role: SpaceRole;
}

export async function listSpacesForUser(
  userId: string
): Promise<{ spaces: SpaceSummary[] }> {
  const memberships = await MembershipModel.find({
    userId,
    status: "active",
  })
    .sort({ joinedAt: 1, _id: 1 })
    .lean();

  if (memberships.length === 0) {
    return { spaces: [] };
  }

  const spaceIds = memberships.map((m) => m.familySpaceId);
  const spaces = await FamilySpaceModel.find({ _id: { $in: spaceIds } }).lean();
  const spaceById = new Map(spaces.map((s) => [s._id.toHexString(), s]));

  const summaries: SpaceSummary[] = [];
  for (const m of memberships) {
    const space = spaceById.get(m.familySpaceId.toHexString());
    if (!space) continue;
    summaries.push({
      id: space._id.toHexString(),
      name: space.name,
      role: m.role as SpaceRole,
    });
  }

  return { spaces: summaries };
}

export async function createSpaceAtomic(
  userId: string,
  rawName: string
): Promise<{ space: SpaceSummary }> {
  const name = rawName.trim();
  if (!name) {
    throw new TreeValidationError(
      "Family space name is required.",
      400,
      "VALIDATION_ERROR"
    );
  }

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let created: SpaceSummary | null = null;

    try {
      await session.withTransaction(async () => {
        const spaceId = new Types.ObjectId();
        await FamilySpaceModel.create(
          [
            {
              _id: spaceId,
              name,
              graphVersion: 0,
            },
          ],
          { session }
        );

        await MembershipModel.create(
          [
            {
              _id: new Types.ObjectId(),
              familySpaceId: spaceId,
              userId,
              role: "owner",
              status: "active",
              linkedPersonId: null,
              invitedByUserId: null,
              joinedAt: new Date(),
              revokedAt: null,
            },
          ],
          { session }
        );

        created = {
          id: spaceId.toHexString(),
          name,
          role: "owner",
        };
      });
    } finally {
      await session.endSession();
    }

    if (!created) {
      throw new Error("Transaction did not produce created space.");
    }
    return { space: created };
  });
}

export async function renameSpaceOwnerOnly(
  spaceId: Types.ObjectId,
  rawName: string
): Promise<{ space: { id: string; name: string } }> {
  const name = rawName.trim();
  if (!name) {
    throw new TreeValidationError(
      "Family space name is required.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const updated = await FamilySpaceModel.findByIdAndUpdate(
    spaceId,
    { $set: { name } },
    { returnDocument: "after" }
  ).lean();

  if (!updated) {
    throw new TreeValidationError(
      "Family space not found.",
      404,
      "PERSON_NOT_FOUND"
    );
  }

  return {
    space: {
      id: updated._id.toHexString(),
      name: updated.name,
    },
  };
}

export async function leaveSpace(
  spaceId: Types.ObjectId,
  userId: string
): Promise<{ leftSpaceId: string }> {
  const membership = await MembershipModel.findOne({
    familySpaceId: spaceId,
    userId,
    status: "active",
  }).lean();

  if (!membership) {
    throw new TreeValidationError(
      "Active membership not found.",
      404,
      "PERSON_NOT_FOUND"
    );
  }

  if (membership.role === "owner") {
    throw new TreeValidationError(
      "The sole owner cannot leave their Family Space.",
      409,
      "SOLE_OWNER_CANNOT_LEAVE"
    );
  }

  await MembershipModel.updateOne(
    { _id: membership._id, status: "active" },
    {
      $set: {
        status: "revoked",
        revokedAt: new Date(),
        linkedPersonId: null,
      },
    }
  );

  return { leftSpaceId: spaceId.toHexString() };
}
