import { describe, expect, it } from "vitest";
import { buildAncestorLineage } from "./ancestorLineage";
import { DEMO_FAMILY_TREE } from "./demoFixture";
import type { CanonicalFamilyTree } from "./types";

describe("buildAncestorLineage", () => {
  it("groups both recorded grandparents under Branch A and keeps Branch B Grandparents empty (Not recorded)", () => {
    // Aarav Arun (Gen 0) -> Branch A: Arun Raghavan (Grandparents: Raghavan Nair & Lakshmi Menon), Branch B: Meera Thomas (Grandparents: none)
    const result = buildAncestorLineage(
      DEMO_FAMILY_TREE,
      "676910000000000000000107"
    );
    expect(result).not.toBeNull();
    expect(result!.recordedRootParentCount).toBe(2);
    expect(result!.hasMissingParentsAtRoot).toBe(false);
    expect(result!.generations.map((g) => g.generation)).toEqual([0, 1, 2]);
    expect(result!.maxGeneration).toBe(2);

    expect(result!.branchColumns).toHaveLength(2);
    const branchA = result!.branchColumns[0]!;
    const branchB = result!.branchColumns[1]!;

    expect(branchA.branchLabel).toBe("Branch A");
    expect(branchA.parentNode.person.displayName).toBe("അരുൺ രാഘവൻ");
    expect(
      branchA.generations
        .find((g) => g.generation === 2)!
        .nodes.map((n) => n.person.displayName)
    ).toEqual(["രാഘവൻ നായർ", "Lakshmi Menon"]);

    expect(branchB.branchLabel).toBe("Branch B");
    expect(branchB.parentNode.person.displayName).toBe("Meera Thomas");
    expect(
      branchB.generations.find((g) => g.generation === 2)!.nodes
    ).toHaveLength(0);
  });

  it("handles missing parents without inventing placeholder records", () => {
    // Noah Nair (single-parent branch under Priya Nair, 1 recorded parent)
    const result = buildAncestorLineage(
      DEMO_FAMILY_TREE,
      "676910000000000000000109"
    );
    expect(result).not.toBeNull();
    expect(result!.recordedRootParentCount).toBe(1);
    expect(result!.hasMissingParentsAtRoot).toBe(true);
    expect(result!.branchColumns).toHaveLength(1);
    const gen1 = result!.generations.find((g) => g.generation === 1)!;
    expect(gen1.nodes).toHaveLength(1);
  });

  it("deduplicates shared ancestors across branches without duplicating canonical people", () => {
    const sharedTree: CanonicalFamilyTree = {
      people: [
        {
          id: "g2",
          displayName: "Shared Grandparent",
          birthYear: 1940,
          deathYear: null,
          lifeStatus: "deceased",
          place: null,
        },
        {
          id: "p1",
          displayName: "Parent One",
          birthYear: 1965,
          deathYear: null,
          lifeStatus: "living",
          place: null,
        },
        {
          id: "p2",
          displayName: "Parent Two",
          birthYear: 1967,
          deathYear: null,
          lifeStatus: "living",
          place: null,
        },
        {
          id: "c1",
          displayName: "Child",
          birthYear: 1995,
          deathYear: null,
          lifeStatus: "living",
          place: null,
        },
      ],
      relationships: [
        {
          id: "r1",
          type: "parent_child",
          parentId: "g2",
          childId: "p1",
          kind: "unspecified",
        },
        {
          id: "r2",
          type: "parent_child",
          parentId: "g2",
          childId: "p2",
          kind: "unspecified",
        },
        {
          id: "r3",
          type: "parent_child",
          parentId: "p1",
          childId: "c1",
          kind: "unspecified",
        },
        {
          id: "r4",
          type: "parent_child",
          parentId: "p2",
          childId: "c1",
          kind: "unspecified",
        },
      ],
    };

    const result = buildAncestorLineage(sharedTree, "c1");
    expect(result).not.toBeNull();
    const gen2 = result!.generations.find((g) => g.generation === 2)!;
    expect(gen2.nodes).toHaveLength(1);
    expect(gen2.nodes[0]!.person.id).toBe("g2");
    expect(gen2.nodes[0]!.branchLabels).toEqual(["Branch A", "Branch B"]);
  });
});
