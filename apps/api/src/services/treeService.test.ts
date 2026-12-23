import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connectToMongo, disconnectFromMongo } from "../db/connection.js";
import {
  ensureCollectionsAndIndexes,
  FamilySpaceModel,
  PersonModel,
  RelationshipModel,
} from "../db/models.js";
import { DEMO_SPACE_ID, seedDemoFamilySpaceIfEmpty } from "../db/seed.js";
import {
  addRelativeAtomic,
  archivePersonAtomic,
  createFirstPerson,
  getActiveTree,
  linkExistingRelationshipAtomic,
  listArchivedPeople,
  restorePersonAtomic,
  TreeValidationError,
  unlinkRelationshipAtomic,
  updatePersonOptimistic,
} from "./treeService.js";

const TEST_MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  "mongodb://127.0.0.1:27018/branchnook_test?replicaSet=rs0";

describe("treeService atomic persistence, concurrency & integrity (branchnook_test)", () => {
  beforeAll(async () => {
    await connectToMongo(TEST_MONGODB_URI);
    await ensureCollectionsAndIndexes();
  });

  beforeEach(async () => {
    await Promise.all([
      RelationshipModel.deleteMany({}),
      PersonModel.deleteMany({}),
      FamilySpaceModel.deleteMany({}),
    ]);
    await seedDemoFamilySpaceIfEmpty();
  });

  afterAll(async () => {
    await disconnectFromMongo();
  });

  it("atomically persists both Person and Relationship with valid 24-hex ObjectIds and preserved null years", async () => {
    const beforeTree = await getActiveTree(DEMO_SPACE_ID);
    const initialPeopleCount = beforeTree.people.length;
    const initialRelCount = beforeTree.relationships.length;

    const result = await addRelativeAtomic({
      familySpaceId: DEMO_SPACE_ID,
      anchorPersonId: "676910000000000000000106",
      relation: "child",
      parentChildKind: "unspecified",
      displayName: "മീനു പ്രിയ",
      lifeStatus: "living",
      birthYear: null,
      deathYear: null,
      place: "Bengaluru",
    });

    expect(Types.ObjectId.isValid(result.person.id)).toBe(true);
    expect(Types.ObjectId.isValid(result.relationship.id)).toBe(true);
    expect(result.person.version).toBe(1);
    expect(result.person.displayName).toBe("മീനു പ്രിയ");
    expect(result.person.birthYear).toBeNull();
    expect(result.person.deathYear).toBeNull();

    const afterTree = await getActiveTree(DEMO_SPACE_ID);
    expect(afterTree.people).toHaveLength(initialPeopleCount + 1);
    expect(afterTree.relationships).toHaveLength(initialRelCount + 1);
  });

  it("rolls back both Person and Relationship if a mid-transaction failure occurs", async () => {
    const beforePeopleCount = await PersonModel.countDocuments({
      familySpaceId: DEMO_SPACE_ID,
    });
    const beforeRelCount = await RelationshipModel.countDocuments({
      familySpaceId: DEMO_SPACE_ID,
    });

    await expect(
      addRelativeAtomic(
        {
          familySpaceId: DEMO_SPACE_ID,
          anchorPersonId: "676910000000000000000106",
          relation: "partner",
          displayName: "Rollback Test Person",
          lifeStatus: "unknown",
          birthYear: null,
          deathYear: null,
          place: null,
        },
        {
          onBeforeRelationshipInsert: () => {
            throw new Error("Simulated mid-transaction failure");
          },
        }
      )
    ).rejects.toThrow("Simulated mid-transaction failure");

    expect(
      await PersonModel.countDocuments({ familySpaceId: DEMO_SPACE_ID })
    ).toBe(beforePeopleCount);
    expect(
      await RelationshipModel.countDocuments({ familySpaceId: DEMO_SPACE_ID })
    ).toBe(beforeRelCount);
  });

  it("enforces year/lifeStatus validation and allows deceased with deathYear: null", async () => {
    await expect(
      addRelativeAtomic({
        familySpaceId: DEMO_SPACE_ID,
        anchorPersonId: "676910000000000000000106",
        relation: "child",
        displayName: "Bad Years",
        lifeStatus: "deceased",
        birthYear: 2005,
        deathYear: 1999,
      })
    ).rejects.toThrow(TreeValidationError);

    await expect(
      addRelativeAtomic({
        familySpaceId: DEMO_SPACE_ID,
        anchorPersonId: "676910000000000000000106",
        relation: "child",
        displayName: "Living With Death Year",
        lifeStatus: "living",
        birthYear: 2000,
        deathYear: 2020,
      })
    ).rejects.toThrow(TreeValidationError);

    const deceasedNoDeathYear = await addRelativeAtomic({
      familySpaceId: DEMO_SPACE_ID,
      anchorPersonId: "676910000000000000000106",
      relation: "parent",
      displayName: "Deceased Unknown Death",
      lifeStatus: "deceased",
      birthYear: 1950,
      deathYear: null,
    });
    expect(deceasedNoDeathYear.person.deathYear).toBeNull();
  });

  it("creates first person in an empty space and enforces optimistic concurrency on PATCH", async () => {
    const emptySpaceId = new Types.ObjectId();
    await FamilySpaceModel.create({
      _id: emptySpaceId,
      name: "Empty Space",
      graphVersion: 0,
    });

    const created = await createFirstPerson(emptySpaceId, {
      displayName: "First Person",
      lifeStatus: "living",
      birthYear: null,
      deathYear: null,
      place: "Kochi",
    });
    expect(created.person.version).toBe(1);

    const updated = await updatePersonOptimistic({
      familySpaceId: emptySpaceId,
      personId: created.person.id,
      version: 1,
      displayName: "First Person Updated",
      lifeStatus: "living",
      birthYear: 1990,
      deathYear: null,
      place: "Thrissur",
    });
    expect(updated.person.version).toBe(2);

    // Stale version fails with 409 STALE_VERSION
    await expect(
      updatePersonOptimistic({
        familySpaceId: emptySpaceId,
        personId: created.person.id,
        version: 1,
        displayName: "Stale Edit",
        lifeStatus: "living",
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "STALE_VERSION",
    });
  });

  it("enforces self-link, cross-family, reversed duplicate partner, and cycle guards", async () => {
    // Self-link
    await expect(
      linkExistingRelationshipAtomic({
        familySpaceId: DEMO_SPACE_ID,
        type: "partner",
        fromPersonId: "676910000000000000000101",
        toPersonId: "676910000000000000000101",
      })
    ).rejects.toMatchObject({ statusCode: 400, code: "SELF_LINK" });

    // Cross-family link
    const otherSpaceId = new Types.ObjectId();
    await FamilySpaceModel.create({
      _id: otherSpaceId,
      name: "Other Space",
      graphVersion: 0,
    });
    const otherPerson = await createFirstPerson(otherSpaceId, {
      displayName: "Outsider",
      lifeStatus: "living",
    });
    await expect(
      linkExistingRelationshipAtomic({
        familySpaceId: DEMO_SPACE_ID,
        type: "partner",
        fromPersonId: "676910000000000000000101",
        toPersonId: otherPerson.person.id,
      })
    ).rejects.toMatchObject({ statusCode: 404, code: "PERSON_NOT_FOUND" });

    // Reversed-order duplicate partner (102 <-> 101 when 101 <-> 102 exists)
    await expect(
      linkExistingRelationshipAtomic({
        familySpaceId: DEMO_SPACE_ID,
        type: "partner",
        fromPersonId: "676910000000000000000102",
        toPersonId: "676910000000000000000101",
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "DUPLICATE_RELATIONSHIP",
    });

    // Multi-hop ancestry cycle: 107 (Aarav) -> 101 (Raghavan) when 101 -> 103 -> 107 exists
    await expect(
      linkExistingRelationshipAtomic({
        familySpaceId: DEMO_SPACE_ID,
        type: "parent_child",
        fromPersonId: "676910000000000000000107",
        toPersonId: "676910000000000000000101",
      })
    ).rejects.toMatchObject({ statusCode: 409, code: "ANCESTRY_CYCLE" });
  });

  it("serializes concurrent conflicting edge writes A->B and B->A so exactly one succeeds and the other returns 409 ANCESTRY_CYCLE", async () => {
    const spaceId = new Types.ObjectId();
    await FamilySpaceModel.create({
      _id: spaceId,
      name: "Concurrency Space",
      graphVersion: 0,
    });
    const a = await createFirstPerson(spaceId, {
      displayName: "Person A",
      lifeStatus: "living",
    });
    const b = await createFirstPerson(spaceId, {
      displayName: "Person B",
      lifeStatus: "living",
    });

    const settled = await Promise.allSettled([
      linkExistingRelationshipAtomic({
        familySpaceId: spaceId,
        type: "parent_child",
        fromPersonId: a.person.id,
        toPersonId: b.person.id,
      }),
      linkExistingRelationshipAtomic({
        familySpaceId: spaceId,
        type: "parent_child",
        fromPersonId: b.person.id,
        toPersonId: a.person.id,
      }),
    ]);

    const fulfilled = settled.filter((r) => r.status === "fulfilled");
    const rejected = settled.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected"
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({
      statusCode: 409,
      code: "ANCESTRY_CYCLE",
    });

    const edges = await RelationshipModel.find({
      familySpaceId: spaceId,
      type: "parent_child",
    }).lean();
    expect(edges).toHaveLength(1);
  });

  it("handles explicit sibling creation without inventing parents", async () => {
    // 0 parents -> 400 SIBLING_REQUIRES_PARENT and zero new people
    const beforeCount = await PersonModel.countDocuments({
      familySpaceId: DEMO_SPACE_ID,
    });
    await expect(
      addRelativeAtomic({
        familySpaceId: DEMO_SPACE_ID,
        anchorPersonId: "676910000000000000000101",
        relation: "sibling",
        selectedParentIds: [],
        displayName: "Should Not Exist",
        lifeStatus: "living",
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "SIBLING_REQUIRES_PARENT",
    });
    expect(
      await PersonModel.countDocuments({ familySpaceId: DEMO_SPACE_ID })
    ).toBe(beforeCount);

    // 2 selected parents for Aarav (107): parents 103 & 104
    const fullSibling = await addRelativeAtomic({
      familySpaceId: DEMO_SPACE_ID,
      anchorPersonId: "676910000000000000000107",
      relation: "sibling",
      selectedParentIds: [
        "676910000000000000000103",
        "676910000000000000000104",
      ],
      displayName: "Kiran Arun",
      lifeStatus: "living",
    });
    expect(fullSibling.relationships).toHaveLength(2);
  });

  it("unlinks a single relationship while keeping both people intact and rejects cross-family 404", async () => {
    const beforeTree = await getActiveTree(DEMO_SPACE_ID);
    const relId = "676920000000000000000212"; // Priya -> Noah

    const res = await unlinkRelationshipAtomic(DEMO_SPACE_ID, relId);
    expect(res.deletedRelationshipId).toBe(relId);

    const afterTree = await getActiveTree(DEMO_SPACE_ID);
    expect(afterTree.people).toHaveLength(beforeTree.people.length);
    expect(afterTree.relationships).toHaveLength(
      beforeTree.relationships.length - 1
    );

    // Cross-family unlink returns 404 RELATIONSHIP_NOT_FOUND
    const otherSpaceId = new Types.ObjectId();
    await FamilySpaceModel.create({
      _id: otherSpaceId,
      name: "Other Space",
      graphVersion: 0,
    });
    await expect(
      unlinkRelationshipAtomic(otherSpaceId, "676920000000000000000201")
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "RELATIONSHIP_NOT_FOUND",
    });
  });

  it("safely archives a person (exact unlinkedCount, descendants intact, stale/cross-family checks) and restores card-only without auto-restoring links", async () => {
    const beforeTree = await getActiveTree(DEMO_SPACE_ID);
    // Priya Nair (106) has 3 incident edges: 204 (Raghavan->Priya), 205 (Lakshmi->Priya), 212 (Priya->Noah)
    const priyaId = "676910000000000000000106";

    // Stale version rejected
    await expect(
      archivePersonAtomic({
        familySpaceId: DEMO_SPACE_ID,
        personId: priyaId,
        version: 99,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    // Cross-family rejected
    const otherSpaceId = new Types.ObjectId();
    await FamilySpaceModel.create({
      _id: otherSpaceId,
      name: "Other Space",
      graphVersion: 0,
    });
    await expect(
      archivePersonAtomic({
        familySpaceId: otherSpaceId,
        personId: priyaId,
        version: 1,
      })
    ).rejects.toMatchObject({ statusCode: 404, code: "PERSON_NOT_FOUND" });

    // Valid archive
    const archived = await archivePersonAtomic({
      familySpaceId: DEMO_SPACE_ID,
      personId: priyaId,
      version: 1,
    });
    expect(archived).toEqual({
      archivedPersonId: priyaId,
      unlinkedCount: 3,
    });

    const afterArchiveTree = await getActiveTree(DEMO_SPACE_ID);
    // Priya excluded; descendant Noah Nair (109) and all other 7 people remain intact
    expect(afterArchiveTree.people).toHaveLength(beforeTree.people.length - 1);
    expect(
      afterArchiveTree.people.some((p) => p.id === "676910000000000000000109")
    ).toBe(true);
    expect(afterArchiveTree.relationships).toHaveLength(
      beforeTree.relationships.length - 3
    );

    const archivedList = await listArchivedPeople(DEMO_SPACE_ID);
    expect(archivedList.people).toHaveLength(1);
    expect(archivedList.people[0]?.id).toBe(priyaId);
    expect(archivedList.people[0]?.version).toBe(2);
    expect(archivedList.people[0]?.archivedAt).toBeTruthy();

    // Stale version on restore rejected
    await expect(
      restorePersonAtomic({
        familySpaceId: DEMO_SPACE_ID,
        personId: priyaId,
        version: 1,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });

    // Cross-family restore rejected
    await expect(
      restorePersonAtomic({
        familySpaceId: otherSpaceId,
        personId: priyaId,
        version: 2,
      })
    ).rejects.toMatchObject({ statusCode: 404, code: "PERSON_NOT_FOUND" });

    // Card-only restore: Priya returns, ZERO links restored
    const restored = await restorePersonAtomic({
      familySpaceId: DEMO_SPACE_ID,
      personId: priyaId,
      version: 2,
    });
    expect(restored.person.id).toBe(priyaId);
    expect(restored.person.version).toBe(3);
    expect(restored.person.archivedAt).toBeNull();

    const afterRestoreTree = await getActiveTree(DEMO_SPACE_ID);
    expect(afterRestoreTree.people).toHaveLength(beforeTree.people.length);
    expect(afterRestoreTree.relationships).toHaveLength(
      afterArchiveTree.relationships.length
    );
  });
});
