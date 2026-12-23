import { describe, expect, it } from "vitest";
import { buildRenderGraph } from "./buildRenderGraph";
import { DEMO_FAMILY_TREE } from "./demoFixture";
import { layoutRenderGraph } from "./layoutTree";

describe("layoutRenderGraph", () => {
  it("computes deterministic, finite ELK coordinates for all visible person and union nodes", async () => {
    const graph = buildRenderGraph(DEMO_FAMILY_TREE);
    const layoutA = await layoutRenderGraph(graph);
    const layoutB = await layoutRenderGraph(graph);

    expect(layoutA.nodes).toHaveLength(graph.nodes.length);
    expect(layoutA.edges).toHaveLength(graph.edges.length);
    expect(Number.isFinite(layoutA.width)).toBe(true);
    expect(Number.isFinite(layoutA.height)).toBe(true);
    expect(layoutA.width).toBeGreaterThan(0);
    expect(layoutA.height).toBeGreaterThan(0);

    for (const node of layoutA.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(Number.isFinite(node.width)).toBe(true);
      expect(Number.isFinite(node.height)).toBe(true);
      expect(node.width).toBeGreaterThan(0);
      expect(node.height).toBeGreaterThan(0);
    }

    // Deterministic across runs
    expect(layoutA.nodes).toEqual(layoutB.nodes);

    // Top-down generation ordering: Gen 1 < Gen 2 < Gen 3
    const byId = new Map(layoutA.nodes.map((n) => [n.id, n]));
    const gen1 = byId.get("676910000000000000000101")!;
    const gen2 = byId.get("676910000000000000000103")!;
    const gen3 = byId.get("676910000000000000000107")!;

    expect(gen1.y).toBeLessThan(gen2.y);
    expect(gen2.y).toBeLessThan(gen3.y);
  });
});
