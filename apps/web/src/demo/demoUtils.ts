import type { CanonicalFamilyTree } from "../tree/types";

export function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return Array.from(parts[0]!).slice(0, 2).join("");
  }
  const first = Array.from(parts[0]!)[0] ?? "";
  const second = Array.from(parts[parts.length - 1]!)[0] ?? "";
  return `${first}${second}`;
}

/**
 * Returns a focused sub-view of `tree` around `focusPersonId`:
 * all recorded ancestors of `focusPersonId`, plus their immediate siblings, partners, and children.
 * Uses the exact canonical records and relationships without inventing or duplicating anything.
 */
export function getFocusedBranchTree(
  tree: CanonicalFamilyTree,
  focusPersonId: string | null
): CanonicalFamilyTree {
  if (!focusPersonId) return tree;
  const personIds = new Set(tree.people.map((p) => p.id));
  if (!personIds.has(focusPersonId)) return tree;

  const parentsByChild = new Map<string, string[]>();
  const childrenByParent = new Map<string, string[]>();
  for (const rel of tree.relationships) {
    if (rel.type !== "parent_child") continue;
    const pList = parentsByChild.get(rel.childId) ?? [];
    pList.push(rel.parentId);
    parentsByChild.set(rel.childId, pList);

    const cList = childrenByParent.get(rel.parentId) ?? [];
    cList.push(rel.childId);
    childrenByParent.set(rel.parentId, cList);
  }

  const included = new Set<string>([focusPersonId]);

  // 1. Walk upward through all recorded ancestors
  const queue = [focusPersonId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const pid of parentsByChild.get(cur) ?? []) {
      if (!included.has(pid)) {
        included.add(pid);
        queue.push(pid);
      }
    }
  }

  // 2. Include immediate siblings (children of focusPersonId's recorded parents)
  for (const pid of parentsByChild.get(focusPersonId) ?? []) {
    for (const sibId of childrenByParent.get(pid) ?? []) {
      included.add(sibId);
    }
  }

  // 3. Include immediate children & partners of focusPersonId
  for (const cid of childrenByParent.get(focusPersonId) ?? []) {
    included.add(cid);
  }
  for (const rel of tree.relationships) {
    if (rel.type === "partner") {
      if (rel.personAId === focusPersonId) included.add(rel.personBId);
      if (rel.personBId === focusPersonId) included.add(rel.personAId);
    }
  }

  return {
    people: tree.people.filter((p) => included.has(p.id)),
    relationships: tree.relationships.filter((rel) =>
      rel.type === "parent_child"
        ? included.has(rel.parentId) && included.has(rel.childId)
        : included.has(rel.personAId) && included.has(rel.personBId)
    ),
  };
}
