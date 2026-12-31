import type { ElkNode } from "elkjs/lib/elk.bundled.js";
import type { LayoutResult, PositionedRenderNode, RenderGraph } from "./types";

export const PERSON_NODE_WIDTH = 220;
export const PERSON_NODE_HEIGHT = 84;
export const UNION_NODE_SIZE = 18;

export interface ElkLayoutEngine {
  layout: (graph: ElkNode) => Promise<{
    children?: {
      id: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }[];
    width?: number;
    height?: number;
  }>;
}

let elkInstancePromise: Promise<ElkLayoutEngine> | null = null;
let elkLoaderOverride: (() => Promise<ElkLayoutEngine>) | null = null;

/**
 * Test-only hook for verifying shared concurrent loading and recoverable errors.
 */
export function setElkLoaderForTests(
  loader: (() => Promise<ElkLayoutEngine>) | null
): void {
  elkLoaderOverride = loader;
  elkInstancePromise = null;
}

async function getElkInstance(): Promise<ElkLayoutEngine> {
  if (elkInstancePromise) {
    return elkInstancePromise;
  }

  const loader =
    elkLoaderOverride ??
    (async () => {
      const mod = await import("elkjs/lib/elk.bundled.js");
      const ElkConstructor = mod.default;
      return new ElkConstructor() as ElkLayoutEngine;
    });

  const pending = loader().catch((err) => {
    // Clear cached promise on failure so subsequent retries can load ELK cleanly.
    if (elkInstancePromise === pending) {
      elkInstancePromise = null;
    }
    throw err;
  });

  elkInstancePromise = pending;
  return pending;
}

/**
 * Runs deterministic ELK layered layout on a derived RenderGraph, returning
 * positioned nodes and edges without mutating canonical records.
 * Lazily loads ELK on first non-empty tree layout so welcome/landing bundles stay small.
 */
export async function layoutRenderGraph(
  graph: RenderGraph
): Promise<LayoutResult> {
  if (graph.nodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      width: 0,
      height: 0,
    };
  }

  const elk = await getElkInstance();

  const elkGraph: ElkNode = {
    id: "branchnook-root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.spacing.nodeNode": "40",
      "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
    },
    children: graph.nodes.map((node) => ({
      id: node.id,
      width: node.kind === "person" ? PERSON_NODE_WIDTH : UNION_NODE_SIZE,
      height: node.kind === "person" ? PERSON_NODE_HEIGHT : UNION_NODE_SIZE,
    })),
    edges: graph.edges.map((edge) => ({
      id: edge.id,
      sources: [edge.source],
      targets: [edge.target],
    })),
  };

  const laidOut = await elk.layout(elkGraph);

  const coordsById = new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >();
  for (const child of laidOut.children ?? []) {
    coordsById.set(child.id, {
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: child.width ?? 0,
      height: child.height ?? 0,
    });
  }

  const positionedNodes: PositionedRenderNode[] = graph.nodes.map((node) => {
    const box = coordsById.get(node.id);
    if (!box) {
      throw new Error(`Missing ELK layout coordinates for node ${node.id}`);
    }
    return {
      ...node,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    };
  });

  return {
    nodes: positionedNodes,
    edges: graph.edges,
    width: laidOut.width ?? 0,
    height: laidOut.height ?? 0,
  };
}
