import mongoose, {
  Schema,
  type InferSchemaType,
  type Model,
  type Types,
} from "mongoose";

const familySpaceSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    graphVersion: { type: Number, required: true, default: 0 },
  },
  { collection: "family_spaces", timestamps: true }
);

const personSchema = new Schema(
  {
    familySpaceId: {
      type: Schema.Types.ObjectId,
      ref: "FamilySpace",
      required: true,
      index: true,
    },
    displayName: { type: String, required: true, trim: true },
    birthYear: { type: Number, default: null },
    deathYear: { type: Number, default: null },
    lifeStatus: {
      type: String,
      enum: ["living", "deceased", "unknown"],
      required: true,
    },
    place: { type: String, default: null },
    isArchived: { type: Boolean, required: true, default: false },
    archivedAt: { type: Date, default: null },
    version: { type: Number, required: true, default: 1 },
  },
  { collection: "people", timestamps: true }
);

const relationshipSchema = new Schema(
  {
    familySpaceId: {
      type: Schema.Types.ObjectId,
      ref: "FamilySpace",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["parent_child", "partner"],
      required: true,
    },
    fromPersonId: {
      type: Schema.Types.ObjectId,
      ref: "Person",
      required: true,
    },
    toPersonId: {
      type: Schema.Types.ObjectId,
      ref: "Person",
      required: true,
    },
    pairKey: { type: String, default: null },
    kind: {
      type: String,
      enum: ["unspecified", "adoptive", null],
      default: null,
    },
  },
  { collection: "relationships", timestamps: true }
);

relationshipSchema.index(
  { familySpaceId: 1, type: 1, fromPersonId: 1, toPersonId: 1 },
  {
    unique: true,
    partialFilterExpression: { type: "parent_child" },
    name: "uniq_parent_child_edge",
  }
);

relationshipSchema.index(
  { familySpaceId: 1, pairKey: 1 },
  {
    unique: true,
    partialFilterExpression: { type: "partner" },
    name: "uniq_partner_pair",
  }
);

const membershipSchema = new Schema(
  {
    familySpaceId: {
      type: Schema.Types.ObjectId,
      ref: "FamilySpace",
      required: true,
    },
    userId: { type: String, required: true },
    role: {
      type: String,
      enum: ["owner", "editor", "viewer"],
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "revoked"],
      required: true,
      default: "active",
    },
    linkedPersonId: {
      type: Schema.Types.ObjectId,
      ref: "Person",
      default: null,
    },
    invitedByUserId: { type: String, default: null },
    joinedAt: { type: Date, required: true, default: Date.now },
    revokedAt: { type: Date, default: null },
  },
  { collection: "memberships", timestamps: true }
);

membershipSchema.index(
  { familySpaceId: 1, userId: 1 },
  { unique: true, name: "uniq_space_user_membership" }
);

membershipSchema.index(
  { userId: 1, status: 1 },
  { name: "idx_user_active_memberships" }
);

membershipSchema.index(
  { familySpaceId: 1 },
  {
    unique: true,
    partialFilterExpression: { role: "owner", status: "active" },
    name: "uniq_active_owner_per_space",
  }
);

membershipSchema.index(
  { familySpaceId: 1, linkedPersonId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "active",
      linkedPersonId: { $type: "objectId" },
    },
    name: "uniq_active_linked_person_per_space",
  }
);

const inviteSchema = new Schema(
  {
    familySpaceId: {
      type: Schema.Types.ObjectId,
      ref: "FamilySpace",
      required: true,
    },
    emailNormalized: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    role: {
      type: String,
      enum: ["editor", "viewer"],
      required: true,
    },
    tokenHash: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "accepted", "revoked"],
      required: true,
      default: "pending",
    },
    expiresAt: { type: Date, required: true },
    invitedByUserId: { type: String, required: true },
    acceptedByUserId: { type: String, default: null },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { collection: "invites" }
);

inviteSchema.index(
  { tokenHash: 1 },
  { unique: true, name: "uniq_invite_token_hash" }
);

inviteSchema.index(
  { familySpaceId: 1, status: 1, emailNormalized: 1 },
  { name: "idx_space_status_email" }
);

export type FamilySpaceDoc = InferSchemaType<typeof familySpaceSchema> & {
  _id: Types.ObjectId;
};
export type PersonDoc = InferSchemaType<typeof personSchema> & {
  _id: Types.ObjectId;
};
export type RelationshipDoc = InferSchemaType<typeof relationshipSchema> & {
  _id: Types.ObjectId;
};
export type MembershipDoc = InferSchemaType<typeof membershipSchema> & {
  _id: Types.ObjectId;
};
export type InviteDoc = InferSchemaType<typeof inviteSchema> & {
  _id: Types.ObjectId;
};

export const FamilySpaceModel: Model<FamilySpaceDoc> =
  (mongoose.models.FamilySpace as Model<FamilySpaceDoc> | undefined) ??
  mongoose.model<FamilySpaceDoc>("FamilySpace", familySpaceSchema);

export const PersonModel: Model<PersonDoc> =
  (mongoose.models.Person as Model<PersonDoc> | undefined) ??
  mongoose.model<PersonDoc>("Person", personSchema);

export const RelationshipModel: Model<RelationshipDoc> =
  (mongoose.models.Relationship as Model<RelationshipDoc> | undefined) ??
  mongoose.model<RelationshipDoc>("Relationship", relationshipSchema);

export const MembershipModel: Model<MembershipDoc> =
  (mongoose.models.Membership as Model<MembershipDoc> | undefined) ??
  mongoose.model<MembershipDoc>("Membership", membershipSchema);

export const InviteModel: Model<InviteDoc> =
  (mongoose.models.Invite as Model<InviteDoc> | undefined) ??
  mongoose.model<InviteDoc>("Invite", inviteSchema);

/**
 * Ensures collections and indexes exist before running multi-document transactions.
 */
export async function ensureCollectionsAndIndexes(): Promise<void> {
  const models = [
    FamilySpaceModel,
    PersonModel,
    RelationshipModel,
    MembershipModel,
    InviteModel,
  ];
  for (const model of models) {
    try {
      await model.createCollection();
    } catch {
      // Collection may already exist; syncIndexes below ensures indexes are current.
    }
    await model.syncIndexes();
  }
}
