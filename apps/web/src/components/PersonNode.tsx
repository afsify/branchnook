import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { CanonicalPerson } from "../tree/types";

export interface PersonFlowData extends Record<string, unknown> {
  person: CanonicalPerson;
  hasCollapsibleChildren: boolean;
  isCollapsed: boolean;
  isSelected: boolean;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
}

export type PersonFlowNode = Node<PersonFlowData, "person">;

function formatYears(person: CanonicalPerson): string {
  const birth = person.birthYear !== null ? String(person.birthYear) : "Unknown";
  if (person.lifeStatus === "deceased") {
    const death =
      person.deathYear !== null ? String(person.deathYear) : "Unknown";
    return `${birth} – ${death}`;
  }
  return `b. ${birth}`;
}

function formatLifeStatus(status: CanonicalPerson["lifeStatus"]): string {
  if (status === "living") return "Living";
  if (status === "deceased") return "Deceased";
  return "Unknown";
}

export function PersonNode({ data }: NodeProps<PersonFlowNode>) {
  const {
    person,
    hasCollapsibleChildren,
    isCollapsed,
    isSelected,
    onSelectPerson,
    onToggleCollapse,
  } = data;

  return (
    <div
      className={`bn-person-node ${isSelected ? "bn-person-node--selected" : ""}`}
      data-testid={`person-node-${person.id}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="bn-handle"
        isConnectable={false}
      />

      <button
        type="button"
        className="bn-person-card-btn"
        onClick={() => onSelectPerson(person.id)}
        aria-pressed={isSelected}
        aria-label={`View details for ${person.displayName}`}
      >
        <span className="bn-person-name">{person.displayName}</span>
        <span className="bn-person-meta">
          <span
            className={`bn-life-badge bn-life-badge--${person.lifeStatus}`}
          >
            {formatLifeStatus(person.lifeStatus)}
          </span>
          <span className="bn-person-years">{formatYears(person)}</span>
        </span>
      </button>

      {hasCollapsibleChildren && (
        <button
          type="button"
          className="bn-collapse-btn"
          onClick={(event) => {
            event.stopPropagation();
            onToggleCollapse(person.id);
          }}
          aria-expanded={!isCollapsed}
          aria-label={
            isCollapsed
              ? `Expand branch for ${person.displayName}`
              : `Collapse branch for ${person.displayName}`
          }
          title={isCollapsed ? "Expand branch" : "Collapse branch"}
        >
          {isCollapsed ? "+" : "−"}
        </button>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        className="bn-handle"
        isConnectable={false}
      />
    </div>
  );
}
