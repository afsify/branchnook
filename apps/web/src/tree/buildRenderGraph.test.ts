import { describe, expect, it } from "vitest";
import { buildRenderGraph } from "./buildRenderGraph";
import { DEMO_FAMILY_TREE } from "./demoFixture";
import type { PersonRenderNode, UnionRenderNode } from "./types";

const OBJECT_ID_REGEX = /^[0-9a-f]{24}$/;

describe("DEMO_FAMILY_TREE fixture integrity", () => {
  it("uses valid 24-hex ObjectId strings for all people and relationships", () => {
    for (const person of DEMO_FAMILY_TREE.people) {
      expect(person.id).toMatch(OBJECT_ID_REGEX);
    }
    for (const rel of DEMO_FAMILY_TREE.relationships) {
      expect(rel.id).toMatch(OBJECT_ID_REGEX);
      if (rel.type === "parent_child") {
        expect(rel.parentId).toMatch(OBJECT_ID_REGEX);
        expect(rel.childId).toMatch(OBJECT_ID_REGEX);
      } else {
        expect(rel.personAId).toMatch(OBJECT_ID_REGEX);
        expect(rel.personBId).toMatch(OBJECT_ID_REGEX);
      }
    }
  });

  it("preserves Malayalam/Latin Unicode names and null unknown years", () => {
    const raghavan = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000101"
    );
    const lakshmi = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000102"
    );
    const kavya = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000105"
    );
    const noah = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000109"
    );

    expect(raghavan?.displayName).toBe("രാഘവൻ നായർ");
    expect(lakshmi?.lifeStatus).toBe("deceased");
    expect(lakshmi?.deathYear).toBeNull();
    expect(kavya?.lifeStatus).toBe("unknown");
    expect(kavya?.birthYear).toBeNull();
    expect(noah?.birthYear).toBeNull();
  });
});

describe("buildRenderGraph", () => {
  it("builds 3-generation graph with two-parent, single-parent, partner-only, and multi-partner unions with zero duplicate person nodes", () => {
    const graph = buildRenderGraph(DEMO_FAMILY_TREE);

    const personNodes = graph.nodes.filter(
      (n): n is PersonRenderNode => n.kind === "person"
    );
    const unionNodes = graph.nodes.filter(
      (n): n is UnionRenderNode => n.kind === "union"
    );

    // Zero duplicate person nodes: exactly 9 unique people
    expect(personNodes).toHaveLength(DEMO_FAMILY_TREE.people.length);
    const personIds = personNodes.map((n) => n.id);
    expect(new Set(personIds).size).toBe(DEMO_FAMILY_TREE.people.length);

    // 4 unions:
    // 1. Raghavan + Lakshmi (2 children: Arun, Priya)
    // 2. Arun + Meera (2 children: Aarav, Diya)
    // 3. Arun + Kavya (partner-only, 0 children)
    // 4. Priya single-parent (1 adoptive child: Noah)
    expect(unionNodes).toHaveLength(4);

    const partnerOnlyUnion = unionNodes.find(
      (u) =>
        u.partnerIds.includes("676910000000000000000103") &&
        u.partnerIds.includes("676910000000000000000105")
    );
    expect(partnerOnlyUnion).toBeDefined();
    expect(partnerOnlyUnion?.childIds).toHaveLength(0);

    const singleParentUnion = unionNodes.find(
      (u) =>
        u.partnerIds.length === 1 &&
        u.partnerIds[0] === "676910000000000000000106"
    );
    expect(singleParentUnion).toBeDefined();
    expect(singleParentUnion?.childIds).toEqual(["676910000000000000000109"]);

    const adoptiveEdge = graph.edges.find(
      (e) =>
        e.kind === "union_to_child" && e.target === "676910000000000000000109"
    );
    expect(adoptiveEdge?.relationshipKind).toBe("adoptive");
  });

  it("supports pure collapse/expand and keeps descendants reachable via another uncollapsed path visible", () => {
    // Collapsing single parent Priya hides her child Noah
    const collapsedPriya = buildRenderGraph(DEMO_FAMILY_TREE, {
      collapsedPersonIds: ["676910000000000000000106"],
    });
    const priyaVisibleIds = new Set(
      collapsedPriya.nodes.filter((n) => n.kind === "person").map((n) => n.id)
    );
    expect(priyaVisibleIds.has("676910000000000000000106")).toBe(true);
    expect(priyaVisibleIds.has("676910000000000000000109")).toBe(false);

    // Collapsing Arun ONLY (while co-parent Meera remains uncollapsed) must NOT hide Aarav or Diya
    const collapsedArunOnly = buildRenderGraph(DEMO_FAMILY_TREE, {
      collapsedPersonIds: ["676910000000000000000103"],
    });
    const arunOnlyIds = new Set(
      collapsedArunOnly.nodes.filter((n) => n.kind === "person").map((n) => n.id)
    );
    expect(arunOnlyIds.has("676910000000000000000107")).toBe(true);
    expect(arunOnlyIds.has("676910000000000000000108")).toBe(true);

    // Collapsing BOTH Arun and Meera hides Aarav and Diya, while keeping Kavya visible
    const collapsedBoth = buildRenderGraph(DEMO_FAMILY_TREE, {
      collapsedPersonIds: [
        "676910000000000000000103",
        "676910000000000000000104",
      ],
    });
    const bothIds = new Set(
      collapsedBoth.nodes.filter((n) => n.kind === "person").map((n) => n.id)
    );
    expect(bothIds.has("676910000000000000000107")).toBe(false);
    expect(bothIds.has("676910000000000000000108")).toBe(false);
    expect(bothIds.has("676910000000000000000105")).toBe(true);

    // Re-expanding returns full graph deterministically
    const expanded = buildRenderGraph(DEMO_FAMILY_TREE);
    expect(expanded.nodes.filter((n) => n.kind === "person")).toHaveLength(9);
  });
});
