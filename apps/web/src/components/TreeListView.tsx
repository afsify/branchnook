import { useMemo } from "react";
import {
  getGenerationGroups,
  getPersonRelationships,
  type RelatedPersonItem,
} from "../tree/searchAndLineage";
import type { CanonicalFamilyTree, CanonicalPerson } from "../tree/types";

interface TreeListViewProps {
  tree: CanonicalFamilyTree;
  selectedPersonId: string | null;
  onSelectPerson: (personId: string) => void;
  onOpenOnTree: (personId: string) => void;
}

function formatLifeStatus(status: CanonicalPerson["lifeStatus"]): string {
  if (status === "living") return "Living";
  if (status === "deceased") return "Deceased";
  return "Unknown";
}

function formatYears(person: CanonicalPerson): string {
  const birth = person.birthYear !== null ? String(person.birthYear) : "Unknown";
  if (person.lifeStatus === "deceased") {
    const death =
      person.deathYear !== null ? String(person.deathYear) : "Unknown";
    return `${birth} – ${death}`;
  }
  return `Born: ${birth}`;
}

export function TreeListView({
  tree,
  selectedPersonId,
  onSelectPerson,
  onOpenOnTree,
}: TreeListViewProps) {
  const groups = useMemo(() => getGenerationGroups(tree), [tree]);

  return (
    <section
      className="bn-list-view"
      aria-label="Family tree list view"
    >
      {groups.map((group) => (
        <div key={group.generation} className="bn-list-generation">
          <h2 className="bn-list-gen-heading">
            Generation {group.generation}
          </h2>
          <ul className="bn-list-cards">
            {group.people.map((person) => {
              const rels = getPersonRelationships(tree, person.id);
              const isSelected = selectedPersonId === person.id;

              return (
                <li
                  key={person.id}
                  id={`list-person-${person.id}`}
                  className={`bn-list-card ${
                    isSelected ? "bn-list-card--selected" : ""
                  }`}
                >
                  <div className="bn-list-card-header">
                    <div>
                      <button
                        type="button"
                        className="bn-list-name-btn"
                        onClick={() => onSelectPerson(person.id)}
                        aria-pressed={isSelected}
                      >
                        {person.displayName}
                      </button>
                      <div className="bn-list-meta">
                        <span
                          className={`bn-life-badge bn-life-badge--${person.lifeStatus}`}
                        >
                          {formatLifeStatus(person.lifeStatus)}
                        </span>
                        <span>{formatYears(person)}</span>
                        {person.place && <span>· {person.place}</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="bn-control-btn bn-control-btn--accent"
                      onClick={() => onOpenOnTree(person.id)}
                    >
                      Open on tree
                    </button>
                  </div>

                  <div className="bn-list-relations">
                    <ListRelationRow
                      label="Parents"
                      items={rels.parents}
                      onSelect={onSelectPerson}
                    />
                    <ListRelationRow
                      label="Partners"
                      items={rels.partners}
                      onSelect={onSelectPerson}
                    />
                    <ListRelationRow
                      label="Children"
                      items={rels.children}
                      onSelect={onSelectPerson}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function ListRelationRow({
  label,
  items,
  onSelect,
}: {
  label: string;
  items: RelatedPersonItem[];
  onSelect: (personId: string) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="bn-list-rel-row">
      <span className="bn-list-rel-label">{label}:</span>
      <div className="bn-list-rel-links">
        {items.map((item) => (
          <button
            key={item.person.id}
            type="button"
            className="bn-link-chip"
            onClick={() => {
              onSelect(item.person.id);
              const el = document.getElementById(`list-person-${item.person.id}`);
              el?.scrollIntoView({ block: "nearest" });
            }}
          >
            {item.person.displayName}
            {item.kind === "adoptive" ? " (Adoptive)" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
