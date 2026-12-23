import type {
  CanonicalFamilyTree,
  CanonicalPerson,
  ParentChildKind,
  PersonRenderNode,
  RenderEdge,
  RenderGraph,
  UnionRenderNode,
} from "./types";

export interface BuildRenderGraphOptions {
  collapsedPersonIds?: ReadonlySet<string> | readonly string[];
}

interface InternalUnion {
  id: string;
  partnerIds: string[];
  children: Map<string, ParentChildKind>;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function pairKey(a: string, b: string): string {
  return compareIds(a, b) <= 0 ? `${a}::${b}` : `${b}::${a}`;
}

function mergeParentChildKind(
  existing: ParentChildKind | undefined,
  incoming: ParentChildKind
): ParentChildKind {
  if (existing === "adoptive" || incoming === "adoptive") {
    return "adoptive";
  }
  return "unspecified";
}

/**
 * Purely derives an in-memory render graph (person nodes, synthetic union junction nodes,
 * and connector edges) from canonical family tree records without mutating inputs
 * or persisting layout data.
 */
export function buildRenderGraph(
  tree: CanonicalFamilyTree,
  options: BuildRenderGraphOptions = {}
): RenderGraph {
  const collapsedSet = new Set<string>(options.collapsedPersonIds ?? []);

  const activePeople = new Map<string, CanonicalPerson>();
  for (const person of tree.people) {
    if (!person.isArchived) {
      activePeople.set(person.id, person);
    }
  }

  const partnerPairs = new Map<string, [string, string]>();
  const partnerAdj = new Map<string, Set<string>>();
  const childrenByParent = new Map<string, Map<string, ParentChildKind>>();
  const parentsByChild = new Map<string, Map<string, ParentChildKind>>();

  for (const id of activePeople.keys()) {
    partnerAdj.set(id, new Set());
    childrenByParent.set(id, new Map());
    parentsByChild.set(id, new Map());
  }

  for (const rel of tree.relationships) {
    if (rel.type === "partner") {
      if (
        rel.personAId === rel.personBId ||
        !activePeople.has(rel.personAId) ||
        !activePeople.has(rel.personBId)
      ) {
        continue;
      }
      const key = pairKey(rel.personAId, rel.personBId);
      if (!partnerPairs.has(key)) {
        const sorted: [string, string] =
          compareIds(rel.personAId, rel.personBId) <= 0
            ? [rel.personAId, rel.personBId]
            : [rel.personBId, rel.personAId];
        partnerPairs.set(key, sorted);
      }
      partnerAdj.get(rel.personAId)?.add(rel.personBId);
      partnerAdj.get(rel.personBId)?.add(rel.personAId);
    } else {
      if (
        rel.parentId === rel.childId ||
        !activePeople.has(rel.parentId) ||
        !activePeople.has(rel.childId)
      ) {
        continue;
      }
      const childMap = childrenByParent.get(rel.parentId);
      childMap?.set(
        rel.childId,
        mergeParentChildKind(childMap.get(rel.childId), rel.kind)
      );

      const parentMap = parentsByChild.get(rel.childId);
      parentMap?.set(
        rel.parentId,
        mergeParentChildKind(parentMap.get(rel.parentId), rel.kind)
      );
    }
  }

  // Compute visible people: traverse partner edges freely and parent->child edges
  // only from uncollapsed parents so descendants reachable via another uncollapsed
  // path remain visible.
  const visiblePersonIds = new Set<string>();
  const queue: string[] = [];

  const sortedPersonIds = Array.from(activePeople.keys()).sort(compareIds);
  for (const id of sortedPersonIds) {
    const parents = parentsByChild.get(id);
    if (!parents || parents.size === 0) {
      visiblePersonIds.add(id);
      queue.push(id);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const currentId = queue[head++];
    if (!currentId) continue;

    const partners = Array.from(partnerAdj.get(currentId) ?? []).sort(compareIds);
    for (const partnerId of partners) {
      if (!visiblePersonIds.has(partnerId)) {
        visiblePersonIds.add(partnerId);
        queue.push(partnerId);
      }
    }

    if (!collapsedSet.has(currentId)) {
      const children = Array.from(
        childrenByParent.get(currentId)?.keys() ?? []
      ).sort(compareIds);
      for (const childId of children) {
        if (!visiblePersonIds.has(childId)) {
          visiblePersonIds.add(childId);
          queue.push(childId);
        }
      }
    }
  }

  // Build synthetic in-memory union nodes.
  const unions = new Map<string, InternalUnion>();

  // 1. Create a union for every unique partner pair.
  for (const [pA, pB] of Array.from(partnerPairs.values()).sort((x, y) =>
    compareIds(`${x[0]}:${x[1]}`, `${y[0]}:${y[1]}`)
  )) {
    const unionId = `union:pair:${pA}:${pB}`;
    unions.set(unionId, {
      id: unionId,
      partnerIds: [pA, pB],
      children: new Map(),
    });
  }

  // 2. Attach every child to either its parents' partner union, a two-parent union,
  // or a single-parent union.
  for (const childId of sortedPersonIds) {
    const parentMap = parentsByChild.get(childId);
    if (!parentMap || parentMap.size === 0) continue;

    const parentIds = Array.from(parentMap.keys()).sort(compareIds);
    let combinedKind: ParentChildKind = "unspecified";
    for (const pid of parentIds) {
      combinedKind = mergeParentChildKind(combinedKind, parentMap.get(pid)!);
    }

    let unionId: string;
    if (parentIds.length === 2) {
      const pA = parentIds[0]!;
      const pB = parentIds[1]!;
      const existingPartnerUnionId = `union:pair:${pA}:${pB}`;
      unionId = unions.has(existingPartnerUnionId)
        ? existingPartnerUnionId
        : `union:parents:${pA}:${pB}`;
    } else if (parentIds.length === 1) {
      unionId = `union:single:${parentIds[0]!}`;
    } else {
      unionId = `union:parents:${parentIds.join(":")}`;
    }

    let union = unions.get(unionId);
    if (!union) {
      union = {
        id: unionId,
        partnerIds: parentIds,
        children: new Map(),
      };
      unions.set(unionId, union);
    }
    union.children.set(childId, combinedKind);
  }

  const personNodes: PersonRenderNode[] = [];
  for (const id of sortedPersonIds) {
    if (!visiblePersonIds.has(id)) continue;
    const person = activePeople.get(id)!;
    const hasCollapsibleChildren = (childrenByParent.get(id)?.size ?? 0) > 0;
    personNodes.push({
      id,
      kind: "person",
      person,
      hasCollapsibleChildren,
      isCollapsed: hasCollapsibleChildren && collapsedSet.has(id),
    });
  }

  const unionNodes: UnionRenderNode[] = [];
  const edges: RenderEdge[] = [];

  const sortedUnionIds = Array.from(unions.keys()).sort(compareIds);
  for (const unionId of sortedUnionIds) {
    const union = unions.get(unionId)!;
    const visiblePartners = union.partnerIds.filter((pid) =>
      visiblePersonIds.has(pid)
    );
    if (visiblePartners.length === 0) continue;

    const allChildIds = Array.from(union.children.keys()).sort(compareIds);
    const hasUncollapsedVisibleParent = visiblePartners.some(
      (pid) => !collapsedSet.has(pid)
    );
    const visibleChildIds = hasUncollapsedVisibleParent
      ? allChildIds.filter((cid) => visiblePersonIds.has(cid))
      : [];

    const hasCollapsibleChildren = allChildIds.length > 0;
    const isCollapsed = hasCollapsibleChildren && !hasUncollapsedVisibleParent;

    unionNodes.push({
      id: union.id,
      kind: "union",
      partnerIds: visiblePartners,
      childIds: visibleChildIds,
      hasCollapsibleChildren,
      isCollapsed,
    });

    for (const partnerId of visiblePartners) {
      edges.push({
        id: `edge:${partnerId}->${union.id}`,
        source: partnerId,
        target: union.id,
        kind: "partner_to_union",
      });
    }

    for (const childId of visibleChildIds) {
      edges.push({
        id: `edge:${union.id}->${childId}`,
        source: union.id,
        target: childId,
        kind: "union_to_child",
        relationshipKind: union.children.get(childId) ?? "unspecified",
      });
    }
  }

  return {
    nodes: [...personNodes, ...unionNodes],
    edges,
  };
}
