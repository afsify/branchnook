import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRenderGraph } from "./buildRenderGraph";
import { DEMO_FAMILY_TREE } from "./demoFixture";
import {
  layoutRenderGraph,
  setElkLoaderForTests,
  type ElkLayoutEngine,
} from "./layoutTree";

afterEach(() => {
  setElkLoaderForTests(null);
});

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

  it("shares a single concurrent ELK load across simultaneous calls and recovers cleanly after a load failure", async () => {
    const graph = buildRenderGraph(DEMO_FAMILY_TREE);

    let resolveEngine!: (engine: ElkLayoutEngine) => void;
    const loaderSpy = vi
      .fn<() => Promise<ElkLayoutEngine>>()
      .mockImplementationOnce(
        () =>
          new Promise<ElkLayoutEngine>((resolve) => {
            resolveEngine = resolve;
          })
      );

    setElkLoaderForTests(loaderSpy);

    const p1 = layoutRenderGraph(graph);
    const p2 = layoutRenderGraph(graph);
    expect(loaderSpy).toHaveBeenCalledTimes(1);

    resolveEngine({
      layout: async (elkGraph) => ({
        width: 300,
        height: 200,
        children: (elkGraph.children ?? []).map((c, idx) => ({
          id: c.id,
          x: idx * 20,
          y: idx * 10,
          width: c.width ?? 220,
          height: c.height ?? 84,
        })),
      }),
    });

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1.nodes).toEqual(res2.nodes);
    expect(loaderSpy).toHaveBeenCalledTimes(1);

    // Simulate failed chunk load followed by clean retry recovery
    const failingThenRecovering = vi
      .fn<() => Promise<ElkLayoutEngine>>()
      .mockRejectedValueOnce(new Error("Transient ELK chunk error"))
      .mockResolvedValueOnce({
        layout: async (elkGraph) => ({
          width: 400,
          height: 250,
          children: (elkGraph.children ?? []).map((c) => ({
            id: c.id,
            x: 10,
            y: 20,
            width: c.width ?? 220,
            height: c.height ?? 84,
          })),
        }),
      });

    setElkLoaderForTests(failingThenRecovering);
    await expect(layoutRenderGraph(graph)).rejects.toThrow(
      "Transient ELK chunk error"
    );

    const recovered = await layoutRenderGraph(graph);
    expect(recovered.width).toBe(400);
    expect(failingThenRecovering).toHaveBeenCalledTimes(2);
  });
});
