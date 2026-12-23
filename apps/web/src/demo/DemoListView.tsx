import { useMemo } from "react";
import { getGenerationGroups, searchPeople } from "../tree/searchAndLineage";
import type { CanonicalFamilyTree, CanonicalPerson } from "../tree/types";
import { getInitials } from "./demoUtils";

interface DemoListViewProps {
  tree: CanonicalFamilyTree;
  searchQuery: string;
  selectedPersonId: string | null;
  onSelectPerson: (personId: string) => void;
  onOpenInTree: (personId: string) => void;
  onClearSearch: () => void;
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
    return `${birth}–${death}`;
  }
  return `Born ${birth}`;
}

export function DemoListView({
  tree,
  searchQuery,
  selectedPersonId,
  onSelectPerson,
  onOpenInTree,
  onClearSearch,
}: DemoListViewProps) {
  const trimmedQuery = searchQuery.trim();
  const groups = useMemo(() => getGenerationGroups(tree), [tree]);

  const filteredGroups = useMemo(() => {
    if (!trimmedQuery) return groups;
    const matchIds = new Set(
      searchPeople(tree, trimmedQuery).map((person) => person.id)
    );
    return groups
      .map((g) => ({
        ...g,
        people: g.people.filter((p) => matchIds.has(p.id)),
      }))
      .filter((g) => g.people.length > 0);
  }, [groups, tree, trimmedQuery]);

  if (tree.people.length === 0) {
    return (
      <section
        className="bn-demo-surface-card bn-demo-empty-state"
        aria-label="Family tree list view"
      >
        <p className="bn-demo-empty-title">No people in this family tree</p>
        <p className="bn-demo-empty-sub">
          Fictional demo records are empty.
        </p>
      </section>
    );
  }

  if (trimmedQuery && filteredGroups.length === 0) {
    return (
      <section
        className="bn-demo-surface-card bn-demo-empty-state"
        aria-label="Family tree list view"
      >
        <p className="bn-demo-empty-title">
          No matching people found for “{trimmedQuery}”
        </p>
        <p className="bn-demo-empty-sub">
          Try a different English or Malayalam name, or clear the search filter.
        </p>
        <button
          type="button"
          className="bn-control-btn"
          onClick={onClearSearch}
        >
          Clear search
        </button>
      </section>
    );
  }

  return (
    <section
      className="bn-demo-surface-card bn-demo-list-view"
      aria-label="Family tree list view"
    >
      {filteredGroups.map((group) => (
        <div key={group.generation} className="bn-demo-list-generation">
          <h2 className="bn-demo-list-gen-heading">
            Generation {group.generation}
          </h2>
          <ul className="bn-demo-list-cards">
            {group.people.map((person) => {
              const isSelected = selectedPersonId === person.id;

              return (
                <li
                  key={person.id}
                  className={`bn-demo-list-card ${
                    isSelected ? "bn-demo-list-card--selected" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="bn-demo-list-select-btn"
                    aria-pressed={isSelected}
                    onClick={() => onSelectPerson(person.id)}
                  >
                    <span className="bn-demo-avatar" aria-hidden="true">
                      {getInitials(person.displayName)}
                    </span>
                    <span className="bn-demo-list-card-text">
                      <span className="bn-demo-list-name-row">
                        <span className="bn-demo-list-name">
                          {person.displayName}
                        </span>
                        {isSelected && (
                          <span className="bn-demo-selected-tag">Selected</span>
                        )}
                      </span>
                      <span className="bn-demo-list-meta">
                        <span
                          className={`bn-life-badge bn-life-badge--${person.lifeStatus}`}
                        >
                          {formatLifeStatus(person.lifeStatus)}
                        </span>
                        <span>{formatYears(person)}</span>
                        {person.place && <span>· {person.place}</span>}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="bn-control-btn bn-demo-list-open-btn"
                    onClick={() => onOpenInTree(person.id)}
                  >
                    Open in tree
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
