import { Types } from "mongoose";
import { FamilySpaceModel, PersonModel, RelationshipModel } from "./models.js";

export const DEMO_SPACE_ID = new Types.ObjectId("676900000000000000000001");

export function makePairKey(a: Types.ObjectId, b: Types.ObjectId): string {
  const sa = a.toHexString();
  const sb = b.toHexString();
  return sa <= sb ? `${sa}:${sb}` : `${sb}:${sa}`;
}

export async function seedDemoFamilySpaceIfEmpty(): Promise<Types.ObjectId> {
  const existingSpace = await FamilySpaceModel.findById(DEMO_SPACE_ID).lean();
  if (existingSpace) {
    return DEMO_SPACE_ID;
  }

  await FamilySpaceModel.create({
    _id: DEMO_SPACE_ID,
    name: "BranchNook Demo Family (Fictional)",
    graphVersion: 0,
  });

  const p101 = new Types.ObjectId("676910000000000000000101");
  const p102 = new Types.ObjectId("676910000000000000000102");
  const p103 = new Types.ObjectId("676910000000000000000103");
  const p104 = new Types.ObjectId("676910000000000000000104");
  const p105 = new Types.ObjectId("676910000000000000000105");
  const p106 = new Types.ObjectId("676910000000000000000106");
  const p107 = new Types.ObjectId("676910000000000000000107");
  const p108 = new Types.ObjectId("676910000000000000000108");
  const p109 = new Types.ObjectId("676910000000000000000109");

  await PersonModel.insertMany([
    {
      _id: p101,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "രാഘവൻ നായർ",
      birthYear: 1942,
      deathYear: 2018,
      lifeStatus: "deceased",
      place: "Thrissur",
    },
    {
      _id: p102,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "Lakshmi Menon",
      birthYear: 1948,
      deathYear: null,
      lifeStatus: "deceased",
      place: "Palakkad",
    },
    {
      _id: p103,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "അരുൺ രാഘവൻ",
      birthYear: 1974,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      _id: p104,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "Meera Thomas",
      birthYear: 1976,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      _id: p105,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "Kavya Krishnan",
      birthYear: null,
      deathYear: null,
      lifeStatus: "unknown",
      place: null,
    },
    {
      _id: p106,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "Priya Nair",
      birthYear: 1978,
      deathYear: null,
      lifeStatus: "living",
      place: "Bengaluru",
    },
    {
      _id: p107,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "Aarav Arun",
      birthYear: 2004,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      _id: p108,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "ദിയ അരുൺ",
      birthYear: 2008,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      _id: p109,
      familySpaceId: DEMO_SPACE_ID,
      displayName: "Noah Nair",
      birthYear: null,
      deathYear: null,
      lifeStatus: "living",
      place: "Bengaluru",
    },
  ]);

  await RelationshipModel.insertMany([
    {
      _id: new Types.ObjectId("676920000000000000000201"),
      familySpaceId: DEMO_SPACE_ID,
      type: "partner",
      fromPersonId: p101,
      toPersonId: p102,
      pairKey: makePairKey(p101, p102),
      kind: null,
    },
    {
      _id: new Types.ObjectId("676920000000000000000202"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p101,
      toPersonId: p103,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000203"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p102,
      toPersonId: p103,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000204"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p101,
      toPersonId: p106,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000205"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p102,
      toPersonId: p106,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000206"),
      familySpaceId: DEMO_SPACE_ID,
      type: "partner",
      fromPersonId: p103,
      toPersonId: p104,
      pairKey: makePairKey(p103, p104),
      kind: null,
    },
    {
      _id: new Types.ObjectId("676920000000000000000207"),
      familySpaceId: DEMO_SPACE_ID,
      type: "partner",
      fromPersonId: p103,
      toPersonId: p105,
      pairKey: makePairKey(p103, p105),
      kind: null,
    },
    {
      _id: new Types.ObjectId("676920000000000000000208"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p103,
      toPersonId: p107,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000209"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p104,
      toPersonId: p107,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000210"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p103,
      toPersonId: p108,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000211"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p104,
      toPersonId: p108,
      pairKey: null,
      kind: "unspecified",
    },
    {
      _id: new Types.ObjectId("676920000000000000000212"),
      familySpaceId: DEMO_SPACE_ID,
      type: "parent_child",
      fromPersonId: p106,
      toPersonId: p109,
      pairKey: null,
      kind: "adoptive",
    },
  ]);

  return DEMO_SPACE_ID;
}
