import { useMemo } from "react";
import { buildAncestorLineage } from "../tree/ancestorLineage";
import type { CanonicalFamilyTree, CanonicalPerson } from "../tree/types";
import { getInitials } from "./demoUtils";

interface AncestorsViewProps {
  tree: CanonicalFamilyTree;
  selectedPersonId: string | null;
  onSelectPerson: (personId: string) => void;
  onOpenInTree: (personId: string) => void;
}

function formatYears(person: CanonicalPerson): string {
  const birth = person.birthYear !== null ? String(person.birthYear) : "Unknown";
  if (person.lifeStatus === "deceased") {
    const death =
      person.deathYear !== null ? String(person.deathYear) : "Unknown";
    return `${birth}–${death}`;
  }
  return `Born ${birth}`;
}

export function AncestorsView({
  tree,
  selectedPersonId,
  onSelectPerson,
  onOpenInTree,
}: AncestorsViewProps) {
  const lineage = useMemo(() => {
    if (!selectedPersonId) return null;
    return buildAncestorLineage(tree, selectedPersonId);
  }, [tree, selectedPersonId]);

  if (!lineage) {
    return (
      <section
        className="bn-demo-surface-card bn-ancestors-view"
        aria-label="Ancestors view"
      >
        <div className="bn-ancestors-header">
          <div>
            <p className="bn-demo-eyebrow">Ancestry</p>
            <h2 className="bn-ancestors-title">Select a person</h2>
          </div>
        </div>
        <p className="bn-ancestors-note">
          Choose someone below to inspect their recorded parent branches.
        </p>
        <ul className="bn-ancestors-cards">
          {tree.people.map((person) => (
            <li key={person.id} className="bn-ancestor-card">
              <button
                type="button"
                className="bn-ancestor-card-btn"
                onClick={() => onSelectPerson(person.id)}
              >
                <span className="bn-demo-avatar" aria-hidden="true">
                  {getInitials(person.displayName)}
                </span>
                <span>{person.displayName}</span>
              </button>
              <span className="bn-ancestors-meta">{formatYears(person)}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const branchCount = lineage.branchColumns.length;

  return (
    <section
      className="bn-demo-surface-card bn-ancestors-view"
      aria-label="Ancestors view"
    >
      <div className="bn-ancestors-header">
        <div>
          <p className="bn-demo-eyebrow">Ancestry of</p>
          <h2 className="bn-ancestors-title">
            {lineage.rootPerson.displayName}
          </h2>
        </div>

        <div className="bn-ancestors-header-actions">
          <span className="bn-demo-pill-badge">
            {branchCount === 0
              ? "0 recorded branches"
              : branchCount === 1
                ? "1 recorded branch"
                : `${branchCount} recorded branches`}
          </span>
          <button
            type="button"
            className="bn-control-btn bn-control-btn--accent"
            onClick={() => onOpenInTree(lineage.rootPerson.id)}
          >
            Open in tree
          </button>
        </div>
      </div>

      {/* Generation 0 row: Selected person */}
      <div className="bn-ancestors-gen-row">
        <div className="bn-ancestors-rail">
          <span className="bn-ancestors-step">00</span>
          <div>
            <p className="bn-ancestors-step-kicker">Generation 0</p>
            <h3 className="bn-ancestors-step-label">Selected person</h3>
          </div>
        </div>

        <div className="bn-ancestors-gen-content">
          <div className="bn-ancestor-card bn-ancestor-card--selected">
            <button
              type="button"
              className="bn-ancestor-card-btn"
              onClick={() => onSelectPerson(lineage.rootPerson.id)}
            >
              <span className="bn-demo-avatar" aria-hidden="true">
                {getInitials(lineage.rootPerson.displayName)}
              </span>
              <span className="bn-ancestor-card-text">
                <span className="bn-ancestor-card-name">
                  {lineage.rootPerson.displayName}
                </span>
                <span className="bn-ancestors-meta">
                  {formatYears(lineage.rootPerson)}
                  {lineage.rootPerson.place
                    ? ` · ${lineage.rootPerson.place}`
                    : ""}
                </span>
              </span>
            </button>
            <span className="bn-demo-selected-tag">Selected</span>
          </div>
        </div>
      </div>

      {/* Recorded parent branches: stacked lanes on mobile, side-by-side aligned lanes on desktop */}
      {branchCount === 0 ? (
        <div className="bn-ancestors-not-recorded" role="status">
          No parents recorded for {lineage.rootPerson.displayName}.
        </div>
      ) : (
        <div
          className={`bn-ancestors-branches bn-ancestors-branches--cols-${Math.min(branchCount, 2)}`}
        >
          {lineage.branchColumns.map((col) => {
            const laneTitle = `${col.parentNode.person.displayName}’s line`;
            return (
              <section
                key={col.branchLabel}
                className="bn-ancestors-branch-col"
                aria-label={laneTitle}
              >
                <div className="bn-ancestors-branch-header">
                  <h3 className="bn-ancestors-branch-title">{laneTitle}</h3>
                </div>

                {col.generations.map((slot, slotIdx) => {
                  const prevHasNodes =
                    slotIdx === 0 ||
                    col.generations[slotIdx - 1]!.nodes.length > 0;
                  const showConnector =
                    slotIdx > 0 && prevHasNodes && slot.nodes.length > 0;

                  return (
                    <div key={slot.generation} className="bn-ancestors-slot">
                      {showConnector && (
                        <div
                          className="bn-ancestors-connector"
                          aria-hidden="true"
                        />
                      )}
                      <div className="bn-ancestors-slot-head">
                        <span className="bn-ancestors-slot-num">
                          0{slot.generation}
                        </span>
                        <h4 className="bn-ancestors-slot-label">
                          {slot.label}
                        </h4>
                      </div>

                      {slot.nodes.length === 0 ? (
                        <span className="bn-ancestors-not-recorded-inline">
                          Not recorded
                        </span>
                      ) : (
                        <ul className="bn-ancestors-branch-cards">
                          {slot.nodes.map((node) => (
                            <li
                              key={`${col.branchLabel}-${node.person.id}`}
                              className="bn-ancestor-card bn-ancestor-card--line"
                            >
                              <button
                                type="button"
                                className="bn-ancestor-card-btn"
                                onClick={() => onSelectPerson(node.person.id)}
                              >
                                <span
                                  className="bn-demo-avatar"
                                  aria-hidden="true"
                                >
                                  {getInitials(node.person.displayName)}
                                </span>
                                <span className="bn-ancestor-card-text">
                                  <span className="bn-ancestor-card-name">
                                    {node.person.displayName}
                                  </span>
                                  <span className="bn-ancestors-meta">
                                    {formatYears(node.person)}
                                    {node.person.place
                                      ? ` · ${node.person.place}`
                                      : ""}
                                  </span>
                                </span>
                              </button>
                              {(node.branchLabels.length > 1 ||
                                node.relationKinds.includes("adoptive")) && (
                                <div className="bn-ancestor-badges">
                                  {node.branchLabels.length > 1 && (
                                    <span className="bn-ancestor-badge">
                                      Shared ancestor
                                    </span>
                                  )}
                                  {node.relationKinds.includes("adoptive") && (
                                    <span className="bn-ancestor-badge">
                                      Adoptive
                                    </span>
                                  )}
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      <p className="bn-ancestors-footer-note">
        Only recorded relationships are shown. Missing relatives are not
        inferred.
      </p>
    </section>
  );
}
