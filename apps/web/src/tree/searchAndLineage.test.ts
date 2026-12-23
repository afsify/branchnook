import { describe, expect, it } from "vitest";
import { DEMO_FAMILY_TREE } from "./demoFixture";
import {
  getCollapsedAncestorsToExpand,
  getGenerationGroups,
  getPersonRelationships,
  searchPeople,
} from "./searchAndLineage";

describe("searchPeople", () => {
  it("matches Latin and Malayalam Unicode names case-insensitively with NFC normalization", () => {
    const latin = searchPeople(DEMO_FAMILY_TREE, "lakshmi");
    expect(latin.map((p) => p.id)).toEqual(["676910000000000000000102"]);

    const malayalam = searchPeople(DEMO_FAMILY_TREE, "രാഘവൻ");
    expect(malayalam.map((p) => p.id)).toEqual([
      "676910000000000000000101",
      "676910000000000000000103",
    ]);

    expect(searchPeople(DEMO_FAMILY_TREE, "   ")).toEqual([]);
    expect(searchPeople(DEMO_FAMILY_TREE, "nonexistent-person")).toEqual([]);
  });
});

describe("getGenerationGroups", () => {
  it("groups all 3 generations cleanly in order", () => {
    const groups = getGenerationGroups(DEMO_FAMILY_TREE);
    expect(groups).toHaveLength(3);
    expect(groups[0]?.generation).toBe(1);
    expect(groups[0]?.people.map((p) => p.id)).toEqual([
      "676910000000000000000101",
      "676910000000000000000102",
    ]);
    expect(groups[2]?.generation).toBe(3);
    expect(groups[2]?.people).toHaveLength(3);
  });
});

describe("getCollapsedAncestorsToExpand", () => {
  it("identifies collapsed ancestors needed to reveal a descendant", () => {
    const toExpand = getCollapsedAncestorsToExpand(
      DEMO_FAMILY_TREE,
      "676910000000000000000109",
      ["676910000000000000000106", "676910000000000000000103"]
    );
    expect(toExpand).toEqual(["676910000000000000000106"]);
  });
});

describe("getPersonRelationships", () => {
  it("extracts parents, partners, and adoptive children", () => {
    const priyaRels = getPersonRelationships(
      DEMO_FAMILY_TREE,
      "676910000000000000000106"
    );
    expect(priyaRels.parents).toHaveLength(2);
    expect(priyaRels.partners).toHaveLength(0);
    expect(priyaRels.children).toHaveLength(1);
    expect(priyaRels.children[0]?.kind).toBe("adoptive");
  });
});
