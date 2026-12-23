import type {
  CanonicalFamilyTree,
  CanonicalPerson,
  CanonicalRelationship,
  ParentChildKind,
} from "./types";

export interface RelatedPersonItem {
  person: CanonicalPerson;
  relationship: CanonicalRelationship;
  kind?: ParentChildKind;
}

export interface PersonRelationships {
  parents: RelatedPersonItem[];
  partners: RelatedPersonItem[];
  children: RelatedPersonItem[];
}

export interface GenerationGroup {
  generation: number;
  people: CanonicalPerson[];
}

function normalizeText(value: string): string {
  return value.normalize("NFC").trim().toLocaleLowerCase();
}

/**
 * Extracts parents, partners, and children for a given person from canonical records.
 */
export function getPersonRelationships(
  tree: CanonicalFamilyTree,
  personId: string
): PersonRelationships {
  const peopleById = new Map<string, CanonicalPerson>();
  for (const person of tree.people) {
    if (!person.isArchived) {
      peopleById.set(person.id, person);
    }
  }

  const parents: RelatedPersonItem[] = [];
  const children: RelatedPersonItem[] = [];
  const partners: RelatedPersonItem[] = [];

  for (const rel of tree.relationships) {
    if (rel.type === "parent_child") {
      if (rel.childId === personId) {
        const parent = peopleById.get(rel.parentId);
        if (parent) {
          parents.push({ person: parent, relationship: rel, kind: rel.kind });
        }
      } else if (rel.parentId === personId) {
        const child = peopleById.get(rel.childId);
        if (child) {
          children.push({ person: child, relationship: rel, kind: rel.kind });
        }
      }
    } else if (rel.personAId === personId || rel.personBId === personId) {
      const otherId =
        rel.personAId === personId ? rel.personBId : rel.personAId;
      const partner = peopleById.get(otherId);
      if (partner) partners.push({ person: partner, relationship: rel });
    }
  }

  return { parents, partners, children };
}

/**
 * Performs NFC-normalized client-side search across Latin and Malayalam names and places.
 */
export function searchPeople(
  tree: CanonicalFamilyTree,
  query: string
): CanonicalPerson[] {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return [];

  return tree.people.filter((person) => {
    if (person.isArchived) return false;
    const nameMatch = normalizeText(person.displayName).includes(
      normalizedQuery
    );
    const placeMatch =
      person.place != null &&
      normalizeText(person.place).includes(normalizedQuery);
    return nameMatch || placeMatch;
  });
}

/**
 * Groups active people by generation (1-based) for accessible List View display.
 */
export function getGenerationGroups(
  tree: CanonicalFamilyTree
): GenerationGroup[] {
  const activePeople = tree.people.filter((p) => !p.isArchived);
  const activeIds = new Set(activePeople.map((p) => p.id));

  const generationMap = new Map<string, number>();
  for (const p of activePeople) {
    generationMap.set(p.id, 1);
  }

  const parentChildEdges = tree.relationships.filter(
    (rel) =>
      rel.type === "parent_child" &&
      activeIds.has(rel.parentId) &&
      activeIds.has(rel.childId)
  );
  const partnerEdges = tree.relationships.filter(
    (rel) =>
      rel.type === "partner" &&
      activeIds.has(rel.personAId) &&
      activeIds.has(rel.personBId)
  );

  // Relax generation depths across parent->child and partner relationships
  for (let i = 0; i < activePeople.length; i++) {
    let changed = false;
    for (const rel of parentChildEdges) {
      if (rel.type !== "parent_child") continue;
      const parentGen = generationMap.get(rel.parentId) ?? 1;
      const childGen = generationMap.get(rel.childId) ?? 1;
      if (childGen < parentGen + 1) {
        generationMap.set(rel.childId, parentGen + 1);
        changed = true;
      }
    }
    for (const rel of partnerEdges) {
      if (rel.type !== "partner") continue;
      const genA = generationMap.get(rel.personAId) ?? 1;
      const genB = generationMap.get(rel.personBId) ?? 1;
      const aligned = Math.max(genA, genB);
      if (genA !== aligned || genB !== aligned) {
        generationMap.set(rel.personAId, aligned);
        generationMap.set(rel.personBId, aligned);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const groups = new Map<number, CanonicalPerson[]>();
  for (const person of activePeople) {
    const gen = generationMap.get(person.id) ?? 1;
    const list = groups.get(gen) ?? [];
    list.push(person);
    groups.set(gen, list);
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => a - b)
    .map(([generation, people]) => ({ generation, people }));
}

/**
 * Returns the subset of currently collapsed person IDs that are ancestors of targetPersonId
 * and must be expanded for targetPersonId to become visible on the tree.
 */
export function getCollapsedAncestorsToExpand(
  tree: CanonicalFamilyTree,
  targetPersonId: string,
  collapsedPersonIds: readonly string[]
): string[] {
  if (collapsedPersonIds.length === 0) return [];
  const collapsedSet = new Set(collapsedPersonIds);

  const parentsByChild = new Map<string, string[]>();
  for (const rel of tree.relationships) {
    if (rel.type !== "parent_child") continue;
    const list = parentsByChild.get(rel.childId) ?? [];
    list.push(rel.parentId);
    parentsByChild.set(rel.childId, list);
  }

  const visited = new Set<string>([targetPersonId]);
  const queue: string[] = [targetPersonId];
  const toExpand = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const parentId of parentsByChild.get(current) ?? []) {
      if (collapsedSet.has(parentId)) {
        toExpand.add(parentId);
      }
      if (!visited.has(parentId)) {
        visited.add(parentId);
        queue.push(parentId);
      }
    }
  }

  return Array.from(toExpand);
}
