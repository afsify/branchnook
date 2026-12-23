export type LifeStatus = "living" | "deceased" | "unknown";

export type ParentChildKind = "unspecified" | "adoptive";

export interface CanonicalPerson {
  id: string;
  displayName: string;
  birthYear: number | null;
  deathYear: number | null;
  lifeStatus: LifeStatus;
  place?: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  version?: number;
}

export interface CanonicalParentChildRelationship {
  id: string;
  type: "parent_child";
  parentId: string;
  childId: string;
  kind: ParentChildKind;
}

export interface CanonicalPartnerRelationship {
  id: string;
  type: "partner";
  personAId: string;
  personBId: string;
}

export type CanonicalRelationship =
  | CanonicalParentChildRelationship
  | CanonicalPartnerRelationship;

export interface CanonicalFamilyTree {
  people: CanonicalPerson[];
  relationships: CanonicalRelationship[];
}

export interface PersonRenderNode {
  id: string;
  kind: "person";
  person: CanonicalPerson;
  hasCollapsibleChildren: boolean;
  isCollapsed: boolean;
}

export interface UnionRenderNode {
  id: string;
  kind: "union";
  partnerIds: string[];
  childIds: string[];
  hasCollapsibleChildren: boolean;
  isCollapsed: boolean;
}

export type RenderNode = PersonRenderNode | UnionRenderNode;

export type RenderEdgeKind = "partner_to_union" | "union_to_child";

export interface RenderEdge {
  id: string;
  source: string;
  target: string;
  kind: RenderEdgeKind;
  relationshipKind?: ParentChildKind;
}

export interface RenderGraph {
  nodes: RenderNode[];
  edges: RenderEdge[];
}

export type PositionedRenderNode = RenderNode & {
  x: number;
  y: number;
  width: number;
  height: number;
};

export interface LayoutResult {
  nodes: PositionedRenderNode[];
  edges: RenderEdge[];
  width: number;
  height: number;
}
