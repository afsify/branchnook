import type {
  CanonicalFamilyTree,
  CanonicalPerson,
  ParentChildKind,
} from "./types";

export interface AncestorNodeItem {
  person: CanonicalPerson;
  generation: number; // 0 = selected, 1 = parents, 2 = grandparents, ...
  branchLabels: string[];
  relationKinds: ParentChildKind[];
  parentIds: string[];
}

export interface AncestorGenerationGroup {
  generation: number;
  label: string;
  nodes: AncestorNodeItem[];
}

export interface AncestorBranchGenerationSlot {
  generation: number;
  label: string;
  nodes: AncestorNodeItem[];
}

export interface AncestorBranchColumn {
  branchLabel: string;
  parentNode: AncestorNodeItem;
  generations: AncestorBranchGenerationSlot[];
}

export interface AncestorLineageResult {
  rootPerson: CanonicalPerson;
  generations: AncestorGenerationGroup[];
  branchColumns: AncestorBranchColumn[];
  maxGeneration: number;
  lineagePersonIds: string[];
  hasMissingParentsAtRoot: boolean;
  recordedRootParentCount: number;
}

const BRANCH_NAMES = ["Branch A", "Branch B", "Branch C", "Branch D"] as const;

export function formatAncestorGenerationLabel(generation: number): string {
  if (generation === 0) return "Selected person";
  if (generation === 1) return "Parents";
  if (generation === 2) return "Grandparents";
  return `Generation ${generation}`;
}

/**
 * Derives recorded ancestor generations and branch-grouped columns for `rootPersonId`.
 * Never infers missing parents, never implies links across unrecorded gaps,
 * and never duplicates canonical person records within a generation.
 */
export function buildAncestorLineage(
  tree: CanonicalFamilyTree,
  rootPersonId: string
): AncestorLineageResult | null {
  const personById = new Map(tree.people.map((p) => [p.id, p]));
  const rootPerson = personById.get(rootPersonId);
  if (!rootPerson) return null;

  const parentsByChild = new Map<
    string,
    { parentId: string; kind: ParentChildKind }[]
  >();

  for (const rel of tree.relationships) {
    if (rel.type !== "parent_child") continue;
    if (!personById.has(rel.parentId) || !personById.has(rel.childId)) continue;
    const list = parentsByChild.get(rel.childId) ?? [];
    if (!list.some((item) => item.parentId === rel.parentId)) {
      list.push({ parentId: rel.parentId, kind: rel.kind });
      parentsByChild.set(rel.childId, list);
    }
  }

  const rootParents = parentsByChild.get(rootPerson.id) ?? [];
  const generationMap = new Map<number, Map<string, AncestorNodeItem>>();
  const branchGenMap = new Map<string, Map<number, Map<string, AncestorNodeItem>>>();
  const lineagePersonIds = new Set<string>([rootPerson.id]);

  const ensureGenMap = (gen: number) => {
    let map = generationMap.get(gen);
    if (!map) {
      map = new Map<string, AncestorNodeItem>();
      generationMap.set(gen, map);
    }
    return map;
  };

  const ensureBranchGenMap = (branchLabel: string, gen: number) => {
    let branchMap = branchGenMap.get(branchLabel);
    if (!branchMap) {
      branchMap = new Map<number, Map<string, AncestorNodeItem>>();
      branchGenMap.set(branchLabel, branchMap);
    }
    let genMap = branchMap.get(gen);
    if (!genMap) {
      genMap = new Map<string, AncestorNodeItem>();
      branchMap.set(gen, genMap);
    }
    return genMap;
  };

  ensureGenMap(0).set(rootPerson.id, {
    person: rootPerson,
    generation: 0,
    branchLabels: ["Selected"],
    relationKinds: [],
    parentIds: rootParents.map((p) => p.parentId),
  });

  interface QueueEntry {
    personId: string;
    generation: number;
    branchLabel: string;
    kind: ParentChildKind;
  }

  const queue: QueueEntry[] = rootParents.map((p, idx) => ({
    personId: p.parentId,
    generation: 1,
    branchLabel: BRANCH_NAMES[idx] ?? `Branch ${idx + 1}`,
    kind: p.kind,
  }));

  const visitedWithBranch = new Set<string>();
  let maxGeneration = 0;

  while (queue.length > 0) {
    const current = queue.shift()!;
    const visitKey = `${current.generation}:${current.personId}:${current.branchLabel}`;
    if (visitedWithBranch.has(visitKey)) continue;
    visitedWithBranch.add(visitKey);

    const person = personById.get(current.personId);
    if (!person) continue;

    if (current.generation > maxGeneration) {
      maxGeneration = current.generation;
    }

    lineagePersonIds.add(person.id);
    const parentEdges = parentsByChild.get(person.id) ?? [];
    const genMap = ensureGenMap(current.generation);
    const existing = genMap.get(person.id);

    let canonicalItem: AncestorNodeItem;
    if (existing) {
      if (!existing.branchLabels.includes(current.branchLabel)) {
        existing.branchLabels.push(current.branchLabel);
      }
      if (!existing.relationKinds.includes(current.kind)) {
        existing.relationKinds.push(current.kind);
      }
      canonicalItem = existing;
    } else {
      canonicalItem = {
        person,
        generation: current.generation,
        branchLabels: [current.branchLabel],
        relationKinds: [current.kind],
        parentIds: parentEdges.map((e) => e.parentId),
      };
      genMap.set(person.id, canonicalItem);
    }

    const bGenMap = ensureBranchGenMap(current.branchLabel, current.generation);
    if (!bGenMap.has(person.id)) {
      bGenMap.set(person.id, canonicalItem);
    }

    for (const edge of parentEdges) {
      if (edge.parentId === person.id) continue;
      queue.push({
        personId: edge.parentId,
        generation: current.generation + 1,
        branchLabel: current.branchLabel,
        kind: edge.kind,
      });
    }
  }

  const generations: AncestorGenerationGroup[] = Array.from(
    generationMap.entries()
  )
    .sort(([a], [b]) => a - b)
    .map(([generation, map]) => ({
      generation,
      label: formatAncestorGenerationLabel(generation),
      nodes: Array.from(map.values()),
    }));

  const branchColumns: AncestorBranchColumn[] = rootParents
    .map<AncestorBranchColumn | null>((p, idx) => {
      const branchLabel = BRANCH_NAMES[idx] ?? `Branch ${idx + 1}`;
      const gen1Node = ensureGenMap(1).get(p.parentId);
      if (!gen1Node) return null;

      const slots: AncestorBranchGenerationSlot[] = [];
      for (let g = 1; g <= maxGeneration; g++) {
        const nodes = Array.from(
          ensureBranchGenMap(branchLabel, g).values()
        );
        slots.push({
          generation: g,
          label: formatAncestorGenerationLabel(g),
          nodes,
        });
      }

      return {
        branchLabel,
        parentNode: gen1Node,
        generations: slots,
      };
    })
    .filter((c): c is AncestorBranchColumn => c !== null);

  return {
    rootPerson,
    generations,
    branchColumns,
    maxGeneration,
    lineagePersonIds: Array.from(lineagePersonIds),
    hasMissingParentsAtRoot: rootParents.length < 2,
    recordedRootParentCount: rootParents.length,
  };
}
