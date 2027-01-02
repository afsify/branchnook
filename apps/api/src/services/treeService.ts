import mongoose, { Types } from "mongoose";
import {
  FamilySpaceModel,
  MembershipModel,
  PersonModel,
  RelationshipModel,
} from "../db/models.js";
import { makePairKey } from "../db/pairKey.js";

export type LifeStatus = "living" | "deceased" | "unknown";
export type RelativeRelation = "child" | "parent" | "partner" | "sibling";
export type ParentChildKind = "unspecified" | "adoptive";

export type TreeErrorCode =
  | "VALIDATION_ERROR"
  | "PERSON_NOT_FOUND"
  | "RELATIONSHIP_NOT_FOUND"
  | "STALE_VERSION"
  | "SELF_LINK"
  | "DUPLICATE_RELATIONSHIP"
  | "ANCESTRY_CYCLE"
  | "SIBLING_REQUIRES_PARENT"
  | "SOLE_OWNER_CANNOT_LEAVE";

export interface PersonFieldsInput {
  displayName: string;
  lifeStatus: LifeStatus;
  birthYear?: number | null;
  deathYear?: number | null;
  place?: string | null;
}

export interface AddRelativeInput extends PersonFieldsInput {
  familySpaceId: Types.ObjectId;
  anchorPersonId: string;
  relation: RelativeRelation;
  parentChildKind?: ParentChildKind;
  selectedParentIds?: string[];
}

export interface UpdatePersonInput extends PersonFieldsInput {
  familySpaceId: Types.ObjectId;
  personId: string;
  version: number;
}

export interface LinkRelationshipInput {
  familySpaceId: Types.ObjectId;
  type: "parent_child" | "partner";
  fromPersonId: string;
  toPersonId: string;
  kind?: ParentChildKind;
}

export interface AddRelativeInternalHooks {
  onBeforeRelationshipInsert?: () => void | Promise<void>;
}

export class TreeValidationError extends Error {
  readonly statusCode: number;
  readonly code: TreeErrorCode;
  constructor(
    message: string,
    statusCode = 400,
    code: TreeErrorCode = "VALIDATION_ERROR"
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface SerializedPerson {
  id: string;
  displayName: string;
  birthYear: number | null;
  deathYear: number | null;
  lifeStatus: LifeStatus;
  place: string | null;
  version: number;
  archivedAt?: string | null;
}

export type SerializedRelationship =
  | {
      id: string;
      type: "parent_child";
      parentId: string;
      childId: string;
      kind: ParentChildKind;
    }
  | {
      id: string;
      type: "partner";
      personAId: string;
      personBId: string;
    };

function isTransientMongoError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as {
    code?: number;
    hasErrorLabel?: (label: string) => boolean;
    errorLabelSet?: Set<string>;
  };
  if (record.code === 112) return true;
  if (typeof record.hasErrorLabel === "function") {
    if (record.hasErrorLabel("TransientTransactionError")) return true;
  }
  if (record.errorLabelSet instanceof Set) {
    if (record.errorLabelSet.has("TransientTransactionError")) return true;
  }
  return false;
}

export async function runWithWriteConflictRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 5
): Promise<T> {
  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      return await operation();
    } catch (err) {
      if (attempt >= maxAttempts || !isTransientMongoError(err)) {
        throw err;
      }
      const jitterMs = 10 + Math.floor(Math.random() * 25);
      await new Promise((resolve) => setTimeout(resolve, jitterMs));
    }
  }
}

function serializePersonDoc(doc: {
  _id: Types.ObjectId;
  displayName: string;
  birthYear?: number | null;
  deathYear?: number | null;
  lifeStatus: string;
  place?: string | null;
  version?: number;
  archivedAt?: Date | null;
}): SerializedPerson {
  return {
    id: doc._id.toHexString(),
    displayName: doc.displayName,
    birthYear: doc.birthYear ?? null,
    deathYear: doc.deathYear ?? null,
    lifeStatus: doc.lifeStatus as LifeStatus,
    place: doc.place ?? null,
    version: doc.version ?? 1,
    ...(doc.archivedAt !== undefined
      ? { archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : null }
      : {}),
  };
}

function validatePersonFields(input: PersonFieldsInput) {
  const displayName = input.displayName.trim();
  if (!displayName) {
    throw new TreeValidationError(
      "displayName is required.",
      400,
      "VALIDATION_ERROR"
    );
  }

  if (
    input.lifeStatus !== "living" &&
    input.lifeStatus !== "deceased" &&
    input.lifeStatus !== "unknown"
  ) {
    throw new TreeValidationError(
      "Invalid lifeStatus.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const birthYear = input.birthYear ?? null;
  const deathYear = input.deathYear ?? null;

  if (birthYear !== null && !Number.isInteger(birthYear)) {
    throw new TreeValidationError(
      "birthYear must be an integer or null.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (deathYear !== null && !Number.isInteger(deathYear)) {
    throw new TreeValidationError(
      "deathYear must be an integer or null.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (input.lifeStatus === "living" && deathYear !== null) {
    throw new TreeValidationError(
      "Living people cannot have a recorded deathYear.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (birthYear !== null && deathYear !== null && birthYear > deathYear) {
    throw new TreeValidationError(
      "birthYear cannot be greater than deathYear.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const trimmedPlace = input.place?.trim() ?? "";
  const place = trimmedPlace.length > 0 ? trimmedPlace : null;

  return {
    displayName,
    lifeStatus: input.lifeStatus,
    birthYear,
    deathYear,
    place,
  };
}

export async function getActiveTree(familySpaceId: Types.ObjectId): Promise<{
  spaceId: string;
  people: SerializedPerson[];
  relationships: SerializedRelationship[];
}> {
  const [peopleDocs, relDocs] = await Promise.all([
    PersonModel.find({ familySpaceId, isArchived: false })
      .sort({ _id: 1 })
      .lean(),
    RelationshipModel.find({ familySpaceId }).sort({ _id: 1 }).lean(),
  ]);

  const people: SerializedPerson[] = peopleDocs.map(serializePersonDoc);

  const relationships: SerializedRelationship[] = relDocs.map((doc) => {
    if (doc.type === "partner") {
      return {
        id: doc._id.toHexString(),
        type: "partner",
        personAId: doc.fromPersonId.toHexString(),
        personBId: doc.toPersonId.toHexString(),
      };
    }
    return {
      id: doc._id.toHexString(),
      type: "parent_child",
      parentId: doc.fromPersonId.toHexString(),
      childId: doc.toPersonId.toHexString(),
      kind: (doc.kind ?? "unspecified") as ParentChildKind,
    };
  });

  return {
    spaceId: familySpaceId.toHexString(),
    people,
    relationships,
  };
}

export async function createFirstPerson(
  familySpaceId: Types.ObjectId,
  input: PersonFieldsInput
): Promise<{ person: SerializedPerson }> {
  const fields = validatePersonFields(input);

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let created: SerializedPerson | null = null;
    try {
      await session.withTransaction(async () => {
        const space = await FamilySpaceModel.findById(familySpaceId)
          .session(session)
          .lean();
        if (!space) {
          throw new TreeValidationError(
            "Family space not found.",
            404,
            "PERSON_NOT_FOUND"
          );
        }

        const newPersonId = new Types.ObjectId();
        await PersonModel.create(
          [
            {
              _id: newPersonId,
              familySpaceId,
              displayName: fields.displayName,
              birthYear: fields.birthYear,
              deathYear: fields.deathYear,
              lifeStatus: fields.lifeStatus,
              place: fields.place,
              isArchived: false,
              version: 1,
            },
          ],
          { session }
        );

        await FamilySpaceModel.updateOne(
          { _id: familySpaceId },
          { $inc: { graphVersion: 1 } },
          { session }
        );

        created = {
          id: newPersonId.toHexString(),
          displayName: fields.displayName,
          birthYear: fields.birthYear,
          deathYear: fields.deathYear,
          lifeStatus: fields.lifeStatus,
          place: fields.place,
          version: 1,
        };
      });
    } finally {
      await session.endSession();
    }

    if (!created) {
      throw new Error("Transaction did not produce created person.");
    }
    return { person: created };
  });
}

export async function updatePersonOptimistic(
  input: UpdatePersonInput
): Promise<{ person: SerializedPerson }> {
  if (!Types.ObjectId.isValid(input.personId)) {
    throw new TreeValidationError(
      "Invalid personId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (!Number.isInteger(input.version) || input.version < 1) {
    throw new TreeValidationError(
      "Valid person version is required.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const fields = validatePersonFields(input);
  const personObjectId = new Types.ObjectId(input.personId);

  const updated = await PersonModel.findOneAndUpdate(
    {
      _id: personObjectId,
      familySpaceId: input.familySpaceId,
      isArchived: false,
      version: input.version,
    },
    {
      $set: {
        displayName: fields.displayName,
        birthYear: fields.birthYear,
        deathYear: fields.deathYear,
        lifeStatus: fields.lifeStatus,
        place: fields.place,
      },
      $inc: { version: 1 },
    },
    { new: true }
  ).lean();

  if (!updated) {
    const existing = await PersonModel.findOne({
      _id: personObjectId,
      familySpaceId: input.familySpaceId,
      isArchived: false,
    }).lean();

    if (!existing) {
      throw new TreeValidationError(
        "Person not found in space.",
        404,
        "PERSON_NOT_FOUND"
      );
    }

    throw new TreeValidationError(
      "This person was updated elsewhere. Refresh to load the latest details.",
      409,
      "STALE_VERSION"
    );
  }

  return { person: serializePersonDoc(updated) };
}

/**
 * Atomically creates a new Person and their Relationship(s) to an existing anchor Person
 * within a MongoDB transaction.
 */
export async function addRelativeAtomic(
  input: AddRelativeInput,
  hooks?: AddRelativeInternalHooks
): Promise<{
  person: SerializedPerson;
  relationship: SerializedRelationship;
  relationships: SerializedRelationship[];
}> {
  const fields = validatePersonFields(input);

  if (
    input.relation !== "child" &&
    input.relation !== "parent" &&
    input.relation !== "partner" &&
    input.relation !== "sibling"
  ) {
    throw new TreeValidationError("Invalid relation.", 400, "VALIDATION_ERROR");
  }

  if (!Types.ObjectId.isValid(input.anchorPersonId)) {
    throw new TreeValidationError(
      "Invalid anchorPersonId.",
      400,
      "VALIDATION_ERROR"
    );
  }

  const parentChildKind: ParentChildKind =
    input.parentChildKind === "adoptive" ? "adoptive" : "unspecified";
  const anchorObjectId = new Types.ObjectId(input.anchorPersonId);

  const uniqueParentHexIds = Array.from(
    new Set(input.selectedParentIds ?? [])
  );
  if (input.relation === "sibling") {
    if (uniqueParentHexIds.length === 0) {
      throw new TreeValidationError(
        "Select at least one existing parent to add a sibling.",
        400,
        "SIBLING_REQUIRES_PARENT"
      );
    }
    for (const pid of uniqueParentHexIds) {
      if (!Types.ObjectId.isValid(pid)) {
        throw new TreeValidationError(
          "Invalid parent ID in selectedParentIds.",
          400,
          "VALIDATION_ERROR"
        );
      }
    }
  }

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let createdPerson: SerializedPerson | null = null;
    let createdRelationships: SerializedRelationship[] = [];

    try {
      await session.withTransaction(async () => {
        await FamilySpaceModel.updateOne(
          { _id: input.familySpaceId },
          { $inc: { graphVersion: 1 } },
          { session }
        );

        const anchor = await PersonModel.findOne({
          _id: anchorObjectId,
          familySpaceId: input.familySpaceId,
          isArchived: false,
        })
          .session(session)
          .lean();

        if (!anchor) {
          throw new TreeValidationError(
            "Anchor person not found in space.",
            404,
            "PERSON_NOT_FOUND"
          );
        }

        const newPersonId = new Types.ObjectId();

        await PersonModel.create(
          [
            {
              _id: newPersonId,
              familySpaceId: input.familySpaceId,
              displayName: fields.displayName,
              birthYear: fields.birthYear,
              deathYear: fields.deathYear,
              lifeStatus: fields.lifeStatus,
              place: fields.place,
              isArchived: false,
              version: 1,
            },
          ],
          { session }
        );

        // Internal-only test hook for proving atomic rollback on mid-transaction failure.
        if (hooks?.onBeforeRelationshipInsert) {
          await hooks.onBeforeRelationshipInsert();
        }

        if (input.relation === "sibling") {
          const selectedParentObjectIds = uniqueParentHexIds.map(
            (id) => new Types.ObjectId(id)
          );

          const validParentEdges = await RelationshipModel.find({
            familySpaceId: input.familySpaceId,
            type: "parent_child",
            fromPersonId: { $in: selectedParentObjectIds },
            toPersonId: anchorObjectId,
          })
            .session(session)
            .lean();

          const validParentDocs = await PersonModel.find({
            _id: { $in: selectedParentObjectIds },
            familySpaceId: input.familySpaceId,
            isArchived: false,
          })
            .session(session)
            .lean();

          if (
            validParentEdges.length !== selectedParentObjectIds.length ||
            validParentDocs.length !== selectedParentObjectIds.length
          ) {
            throw new TreeValidationError(
              "Every selected parent must be an active parent of the anchor person in this space.",
              400,
              "VALIDATION_ERROR"
            );
          }

          const relDocsToInsert = selectedParentObjectIds.map((parentObjId) => ({
            _id: new Types.ObjectId(),
            familySpaceId: input.familySpaceId,
            type: "parent_child" as const,
            fromPersonId: parentObjId,
            toPersonId: newPersonId,
            pairKey: null,
            kind: parentChildKind,
          }));

          await RelationshipModel.create(relDocsToInsert, {
            session,
            ordered: true,
          });

          createdRelationships = relDocsToInsert.map((rel) => ({
            id: rel._id.toHexString(),
            type: "parent_child",
            parentId: rel.fromPersonId.toHexString(),
            childId: rel.toPersonId.toHexString(),
            kind: rel.kind,
          }));
        } else {
          const newRelId = new Types.ObjectId();
          let relPayload: {
            _id: Types.ObjectId;
            familySpaceId: Types.ObjectId;
            type: "parent_child" | "partner";
            fromPersonId: Types.ObjectId;
            toPersonId: Types.ObjectId;
            pairKey: string | null;
            kind: ParentChildKind | null;
          };

          if (input.relation === "partner") {
            const minId =
              anchorObjectId.toHexString() <= newPersonId.toHexString()
                ? anchorObjectId
                : newPersonId;
            const maxId =
              anchorObjectId.toHexString() <= newPersonId.toHexString()
                ? newPersonId
                : anchorObjectId;
            relPayload = {
              _id: newRelId,
              familySpaceId: input.familySpaceId,
              type: "partner",
              fromPersonId: minId,
              toPersonId: maxId,
              pairKey: makePairKey(minId, maxId),
              kind: null,
            };
          } else if (input.relation === "child") {
            relPayload = {
              _id: newRelId,
              familySpaceId: input.familySpaceId,
              type: "parent_child",
              fromPersonId: anchorObjectId,
              toPersonId: newPersonId,
              pairKey: null,
              kind: parentChildKind,
            };
          } else {
            relPayload = {
              _id: newRelId,
              familySpaceId: input.familySpaceId,
              type: "parent_child",
              fromPersonId: newPersonId,
              toPersonId: anchorObjectId,
              pairKey: null,
              kind: parentChildKind,
            };
          }

          await RelationshipModel.create([relPayload], { session });

          createdRelationships = [
            relPayload.type === "partner"
              ? {
                  id: newRelId.toHexString(),
                  type: "partner",
                  personAId: relPayload.fromPersonId.toHexString(),
                  personBId: relPayload.toPersonId.toHexString(),
                }
              : {
                  id: newRelId.toHexString(),
                  type: "parent_child",
                  parentId: relPayload.fromPersonId.toHexString(),
                  childId: relPayload.toPersonId.toHexString(),
                  kind: relPayload.kind ?? "unspecified",
                },
          ];
        }

        createdPerson = {
          id: newPersonId.toHexString(),
          displayName: fields.displayName,
          birthYear: fields.birthYear,
          deathYear: fields.deathYear,
          lifeStatus: fields.lifeStatus,
          place: fields.place,
          version: 1,
        };
      });
    } finally {
      await session.endSession();
    }

    if (!createdPerson || createdRelationships.length === 0) {
      throw new Error("Transaction did not produce created records.");
    }

    return {
      person: createdPerson,
      relationship: createdRelationships[0]!,
      relationships: createdRelationships,
    };
  });
}

/**
 * Links two existing non-archived people in the same Family Space inside a transaction
 * with graphVersion serialization, duplicate checks, BFS cycle prevention, and
 * bounded write-conflict retries.
 */
export async function linkExistingRelationshipAtomic(
  input: LinkRelationshipInput
): Promise<{ relationship: SerializedRelationship }> {
  if (
    !Types.ObjectId.isValid(input.fromPersonId) ||
    !Types.ObjectId.isValid(input.toPersonId)
  ) {
    throw new TreeValidationError(
      "Invalid person ID.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (input.type !== "parent_child" && input.type !== "partner") {
    throw new TreeValidationError(
      "Invalid relationship type.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (input.fromPersonId === input.toPersonId) {
    throw new TreeValidationError(
      "A person cannot be linked to themselves.",
      400,
      "SELF_LINK"
    );
  }

  const fromId = new Types.ObjectId(input.fromPersonId);
  const toId = new Types.ObjectId(input.toPersonId);
  const kind: ParentChildKind =
    input.kind === "adoptive" ? "adoptive" : "unspecified";

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let created: SerializedRelationship | null = null;

    try {
      await session.withTransaction(async () => {
        // Bump graphVersion first to serialize concurrent edge writes in this space.
        await FamilySpaceModel.updateOne(
          { _id: input.familySpaceId },
          { $inc: { graphVersion: 1 } },
          { session }
        );

        const activePeople = await PersonModel.find({
          _id: { $in: [fromId, toId] },
          familySpaceId: input.familySpaceId,
          isArchived: false,
        })
          .session(session)
          .lean();

        if (activePeople.length !== 2) {
          throw new TreeValidationError(
            "Both people must exist and be active in this family space.",
            404,
            "PERSON_NOT_FOUND"
          );
        }

        const newRelId = new Types.ObjectId();

        if (input.type === "partner") {
          const minId =
            fromId.toHexString() <= toId.toHexString() ? fromId : toId;
          const maxId =
            fromId.toHexString() <= toId.toHexString() ? toId : fromId;
          const pairKey = makePairKey(minId, maxId);

          const existingPartner = await RelationshipModel.findOne({
            familySpaceId: input.familySpaceId,
            type: "partner",
            pairKey,
          })
            .session(session)
            .lean();

          if (existingPartner) {
            throw new TreeValidationError(
              "These two people are already linked as partners.",
              409,
              "DUPLICATE_RELATIONSHIP"
            );
          }

          await RelationshipModel.create(
            [
              {
                _id: newRelId,
                familySpaceId: input.familySpaceId,
                type: "partner",
                fromPersonId: minId,
                toPersonId: maxId,
                pairKey,
                kind: null,
              },
            ],
            { session }
          );

          created = {
            id: newRelId.toHexString(),
            type: "partner",
            personAId: minId.toHexString(),
            personBId: maxId.toHexString(),
          };
        } else {
          const existingEdge = await RelationshipModel.findOne({
            familySpaceId: input.familySpaceId,
            type: "parent_child",
            fromPersonId: fromId,
            toPersonId: toId,
          })
            .session(session)
            .lean();

          if (existingEdge) {
            throw new TreeValidationError(
              "This parent-child relationship already exists.",
              409,
              "DUPLICATE_RELATIONSHIP"
            );
          }

          // BFS cycle detection: adding parent(fromId) -> child(toId) creates a cycle
          // if fromId is reachable as a descendant of toId.
          const allParentChild = await RelationshipModel.find({
            familySpaceId: input.familySpaceId,
            type: "parent_child",
          })
            .session(session)
            .lean();

          const childrenByParent = new Map<string, string[]>();
          for (const rel of allParentChild) {
            const p = rel.fromPersonId.toHexString();
            const c = rel.toPersonId.toHexString();
            const list = childrenByParent.get(p) ?? [];
            list.push(c);
            childrenByParent.set(p, list);
          }

          const targetParentHex = fromId.toHexString();
          const startChildHex = toId.toHexString();
          const visited = new Set<string>([startChildHex]);
          const queue: string[] = [startChildHex];

          while (queue.length > 0) {
            const curr = queue.shift()!;
            if (curr === targetParentHex) {
              throw new TreeValidationError(
                "This relationship would create an ancestry cycle.",
                409,
                "ANCESTRY_CYCLE"
              );
            }
            for (const nextChild of childrenByParent.get(curr) ?? []) {
              if (!visited.has(nextChild)) {
                visited.add(nextChild);
                queue.push(nextChild);
              }
            }
          }

          await RelationshipModel.create(
            [
              {
                _id: newRelId,
                familySpaceId: input.familySpaceId,
                type: "parent_child",
                fromPersonId: fromId,
                toPersonId: toId,
                pairKey: null,
                kind,
              },
            ],
            { session }
          );

          created = {
            id: newRelId.toHexString(),
            type: "parent_child",
            parentId: fromId.toHexString(),
            childId: toId.toHexString(),
            kind,
          };
        }
      });
    } finally {
      await session.endSession();
    }

    if (!created) {
      throw new Error("Transaction did not produce created relationship.");
    }

    return { relationship: created };
  });
}

/**
 * Deletes a single relationship edge in the given family space while leaving both people intact.
 */
export async function unlinkRelationshipAtomic(
  familySpaceId: Types.ObjectId,
  relationshipId: string
): Promise<{ deletedRelationshipId: string }> {
  if (!Types.ObjectId.isValid(relationshipId)) {
    throw new TreeValidationError(
      "Invalid relationshipId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const relObjectId = new Types.ObjectId(relationshipId);

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await FamilySpaceModel.updateOne(
          { _id: familySpaceId },
          { $inc: { graphVersion: 1 } },
          { session }
        );

        const deleted = await RelationshipModel.findOneAndDelete(
          { _id: relObjectId, familySpaceId },
          { session }
        ).lean();

        if (!deleted) {
          throw new TreeValidationError(
            "Relationship not found in space.",
            404,
            "RELATIONSHIP_NOT_FOUND"
          );
        }
      });
    } finally {
      await session.endSession();
    }

    return { deletedRelationshipId: relationshipId };
  });
}

/**
 * Safely archives a person (requires optimistic version) and removes ONLY their incident edges.
 * Never deletes parents, partners, or descendants, and never creates replacement links.
 */
export async function archivePersonAtomic(input: {
  familySpaceId: Types.ObjectId;
  personId: string;
  version: number;
}): Promise<{ archivedPersonId: string; unlinkedCount: number }> {
  if (!Types.ObjectId.isValid(input.personId)) {
    throw new TreeValidationError(
      "Invalid personId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (!Number.isInteger(input.version) || input.version < 1) {
    throw new TreeValidationError(
      "Valid person version is required.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const personObjectId = new Types.ObjectId(input.personId);

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let unlinkedCount = 0;

    try {
      await session.withTransaction(async () => {
        await FamilySpaceModel.updateOne(
          { _id: input.familySpaceId },
          { $inc: { graphVersion: 1 } },
          { session }
        );

        const archived = await PersonModel.findOneAndUpdate(
          {
            _id: personObjectId,
            familySpaceId: input.familySpaceId,
            isArchived: false,
            version: input.version,
          },
          {
            $set: { isArchived: true, archivedAt: new Date() },
            $inc: { version: 1 },
          },
          { returnDocument: "after", session }
        ).lean();

        if (!archived) {
          const existing = await PersonModel.findOne({
            _id: personObjectId,
            familySpaceId: input.familySpaceId,
            isArchived: false,
          })
            .session(session)
            .lean();

          if (!existing) {
            throw new TreeValidationError(
              "Active person not found in space.",
              404,
              "PERSON_NOT_FOUND"
            );
          }

          throw new TreeValidationError(
            "This person was updated elsewhere. Refresh to load the latest details.",
            409,
            "STALE_VERSION"
          );
        }

        const deleteRes = await RelationshipModel.deleteMany(
          {
            familySpaceId: input.familySpaceId,
            $or: [
              { fromPersonId: personObjectId },
              { toPersonId: personObjectId },
            ],
          },
          { session }
        );
        unlinkedCount = deleteRes.deletedCount ?? 0;

        await MembershipModel.updateMany(
          {
            familySpaceId: input.familySpaceId,
            linkedPersonId: personObjectId,
            status: "active",
          },
          {
            $set: { linkedPersonId: null },
          },
          { session }
        );
      });
    } finally {
      await session.endSession();
    }

    return {
      archivedPersonId: input.personId,
      unlinkedCount,
    };
  });
}

export async function listArchivedPeople(
  familySpaceId: Types.ObjectId
): Promise<{ people: SerializedPerson[] }> {
  const docs = await PersonModel.find({ familySpaceId, isArchived: true })
    .sort({ archivedAt: -1, _id: -1 })
    .lean();

  return {
    people: docs.map(serializePersonDoc),
  };
}

/**
 * Restores ONLY the archived person card itself; never silently restores previously removed links.
 */
export async function restorePersonAtomic(input: {
  familySpaceId: Types.ObjectId;
  personId: string;
  version: number;
}): Promise<{ person: SerializedPerson }> {
  if (!Types.ObjectId.isValid(input.personId)) {
    throw new TreeValidationError(
      "Invalid personId.",
      400,
      "VALIDATION_ERROR"
    );
  }
  if (!Number.isInteger(input.version) || input.version < 1) {
    throw new TreeValidationError(
      "Valid person version is required.",
      400,
      "VALIDATION_ERROR"
    );
  }
  const personObjectId = new Types.ObjectId(input.personId);

  return runWithWriteConflictRetry(async () => {
    const session = await mongoose.startSession();
    let restored: SerializedPerson | null = null;

    try {
      await session.withTransaction(async () => {
        await FamilySpaceModel.updateOne(
          { _id: input.familySpaceId },
          { $inc: { graphVersion: 1 } },
          { session }
        );

        const doc = await PersonModel.findOneAndUpdate(
          {
            _id: personObjectId,
            familySpaceId: input.familySpaceId,
            isArchived: true,
            version: input.version,
          },
          {
            $set: { isArchived: false, archivedAt: null },
            $inc: { version: 1 },
          },
          { returnDocument: "after", session }
        ).lean();

        if (!doc) {
          const existing = await PersonModel.findOne({
            _id: personObjectId,
            familySpaceId: input.familySpaceId,
            isArchived: true,
          })
            .session(session)
            .lean();

          if (!existing) {
            throw new TreeValidationError(
              "Archived person not found in space.",
              404,
              "PERSON_NOT_FOUND"
            );
          }

          throw new TreeValidationError(
            "This archived person was updated elsewhere. Refresh to load the latest details.",
            409,
            "STALE_VERSION"
          );
        }

        restored = serializePersonDoc(doc);
      });
    } finally {
      await session.endSession();
    }

    if (!restored) {
      throw new Error("Transaction did not produce restored person.");
    }

    return { person: restored };
  });
}
