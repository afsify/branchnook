import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { CanonicalPerson } from "../tree/types";
import { getInitials } from "./demoUtils";

export interface DemoPersonFlowData extends Record<string, unknown> {
  person: CanonicalPerson;
  hasCollapsibleChildren: boolean;
  isCollapsed: boolean;
  isSelected: boolean;
  onSelectPerson: (personId: string) => void;
  onToggleCollapse: (personId: string) => void;
}

export type DemoPersonFlowNode = Node<DemoPersonFlowData, "person">;

function formatCardSubtitle(person: CanonicalPerson): string {
  const birth = person.birthYear !== null ? String(person.birthYear) : "Unknown";
  if (person.lifeStatus === "deceased") {
    const death =
      person.deathYear !== null ? String(person.deathYear) : "Unknown";
    const placePart = person.place ? ` · ${person.place}` : "";
    return `${birth}–${death}${placePart}`;
  }
  const placePart = person.place ? ` · ${person.place}` : "";
  return `Born ${birth}${placePart}`;
}

export function DemoPersonNode({ data }: NodeProps<DemoPersonFlowNode>) {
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
      className={`bn-demo-node ${isSelected ? "bn-demo-node--selected" : ""}`}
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
        className="bn-demo-node-btn"
        onClick={() => onSelectPerson(person.id)}
        aria-pressed={isSelected}
        aria-label={`View details for ${person.displayName}`}
      >
        <span className="bn-demo-avatar bn-demo-node-avatar" aria-hidden="true">
          {getInitials(person.displayName)}
        </span>
        <span className="bn-demo-node-body">
          <span className="bn-demo-node-name-row">
            <span className="bn-demo-node-name">{person.displayName}</span>
            {isSelected && (
              <span className="bn-demo-selected-tag">Selected</span>
            )}
          </span>
          <span className="bn-demo-node-sub">{formatCardSubtitle(person)}</span>
        </span>
      </button>

      {hasCollapsibleChildren && (
        <button
          type="button"
          className="bn-demo-node-collapse nodrag nopan"
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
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
          <span className="bn-demo-node-collapse-pill" aria-hidden="true">
            {isCollapsed ? "+" : "−"}
          </span>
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
