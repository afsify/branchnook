import type { CanonicalFamilyTree } from "./types";

/**
 * Fictional three-generation demo family tree using valid 24-hex ObjectId strings.
 * Includes Latin and Malayalam Unicode names, explicit lifeStatus values,
 * preserved null unknown years (including deceased with deathYear: null),
 * two-parent, single-parent, partner-only, and multi-partner relationships.
 */
export const DEMO_FAMILY_TREE: CanonicalFamilyTree = {
  people: [
    {
      id: "676910000000000000000101",
      displayName: "രാഘവൻ നായർ",
      birthYear: 1942,
      deathYear: 2018,
      lifeStatus: "deceased",
      place: "Thrissur",
    },
    {
      id: "676910000000000000000102",
      displayName: "Lakshmi Menon",
      birthYear: 1948,
      deathYear: null,
      lifeStatus: "deceased",
      place: "Palakkad",
    },
    {
      id: "676910000000000000000103",
      displayName: "അരുൺ രാഘവൻ",
      birthYear: 1974,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      id: "676910000000000000000104",
      displayName: "Meera Thomas",
      birthYear: 1976,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      id: "676910000000000000000105",
      displayName: "Kavya Krishnan",
      birthYear: null,
      deathYear: null,
      lifeStatus: "unknown",
      place: null,
    },
    {
      id: "676910000000000000000106",
      displayName: "Priya Nair",
      birthYear: 1978,
      deathYear: null,
      lifeStatus: "living",
      place: "Bengaluru",
    },
    {
      id: "676910000000000000000107",
      displayName: "Aarav Arun",
      birthYear: 2004,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      id: "676910000000000000000108",
      displayName: "ദിയ അരുൺ",
      birthYear: 2008,
      deathYear: null,
      lifeStatus: "living",
      place: "Kochi",
    },
    {
      id: "676910000000000000000109",
      displayName: "Noah Nair",
      birthYear: null,
      deathYear: null,
      lifeStatus: "living",
      place: "Bengaluru",
    },
  ],
  relationships: [
    // Gen 1 partners: Raghavan Nair + Lakshmi Menon
    {
      id: "676920000000000000000201",
      type: "partner",
      personAId: "676910000000000000000101",
      personBId: "676910000000000000000102",
    },
    // Gen 1 -> Gen 2: Arun Raghavan
    {
      id: "676920000000000000000202",
      type: "parent_child",
      parentId: "676910000000000000000101",
      childId: "676910000000000000000103",
      kind: "unspecified",
    },
    {
      id: "676920000000000000000203",
      type: "parent_child",
      parentId: "676910000000000000000102",
      childId: "676910000000000000000103",
      kind: "unspecified",
    },
    // Gen 1 -> Gen 2: Priya Nair
    {
      id: "676920000000000000000204",
      type: "parent_child",
      parentId: "676910000000000000000101",
      childId: "676910000000000000000106",
      kind: "unspecified",
    },
    {
      id: "676920000000000000000205",
      type: "parent_child",
      parentId: "676910000000000000000102",
      childId: "676910000000000000000106",
      kind: "unspecified",
    },
    // Gen 2 multi-partner: Arun + Meera (with children), Arun + Kavya (partner-only)
    {
      id: "676920000000000000000206",
      type: "partner",
      personAId: "676910000000000000000103",
      personBId: "676910000000000000000104",
    },
    {
      id: "676920000000000000000207",
      type: "partner",
      personAId: "676910000000000000000103",
      personBId: "676910000000000000000105",
    },
    // Gen 2 -> Gen 3: Aarav Arun (Arun + Meera)
    {
      id: "676920000000000000000208",
      type: "parent_child",
      parentId: "676910000000000000000103",
      childId: "676910000000000000000107",
      kind: "unspecified",
    },
    {
      id: "676920000000000000000209",
      type: "parent_child",
      parentId: "676910000000000000000104",
      childId: "676910000000000000000107",
      kind: "unspecified",
    },
    // Gen 2 -> Gen 3: Diya Arun (Arun + Meera)
    {
      id: "676920000000000000000210",
      type: "parent_child",
      parentId: "676910000000000000000103",
      childId: "676910000000000000000108",
      kind: "unspecified",
    },
    {
      id: "676920000000000000000211",
      type: "parent_child",
      parentId: "676910000000000000000104",
      childId: "676910000000000000000108",
      kind: "unspecified",
    },
    // Single-parent adoptive branch: Priya Nair -> Noah Nair
    {
      id: "676920000000000000000212",
      type: "parent_child",
      parentId: "676910000000000000000106",
      childId: "676910000000000000000109",
      kind: "adoptive",
    },
  ],
};
