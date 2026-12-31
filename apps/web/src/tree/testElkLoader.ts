import {
  setElkLoaderForTests,
  type ElkLayoutEngine,
} from "./layoutTree";

/**
 * Lightweight deterministic ELK stub for component/integration tests so parallel
 * jsdom test workers do not stall importing the 1.45 MB elk.bundled.js chunk.
 * Real ELK layout behavior stays tested in layoutTree.test.ts.
 */
export function createDeterministicElkEngine(): ElkLayoutEngine {
  return {
    layout: async (elkGraph) => {
      const children = (elkGraph.children ?? []).map((child, idx) => ({
        id: child.id,
        x: (idx % 4) * 260,
        y: Math.floor(idx / 4) * 140,
        width: child.width ?? 220,
        height: child.height ?? 84,
      }));
      return {
        width: Math.max(400, children.length * 260),
        height: Math.max(240, Math.ceil(children.length / 4) * 140),
        children,
      };
    },
  };
}

export function installDeterministicElkForTests(): void {
  setElkLoaderForTests(async () => createDeterministicElkEngine());
}
