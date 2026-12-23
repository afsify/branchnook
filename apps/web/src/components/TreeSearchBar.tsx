import { useMemo, useState } from "react";
import { searchPeople } from "../tree/searchAndLineage";
import type { CanonicalFamilyTree, CanonicalPerson } from "../tree/types";

interface TreeSearchBarProps {
  tree: CanonicalFamilyTree;
  onSelectResult: (personId: string) => void;
}

function formatQuickYears(person: CanonicalPerson): string {
  const birth = person.birthYear !== null ? String(person.birthYear) : "Unknown";
  if (person.lifeStatus === "deceased") {
    const death =
      person.deathYear !== null ? String(person.deathYear) : "Unknown";
    return `${birth} – ${death}`;
  }
  return `b. ${birth}`;
}

export function TreeSearchBar({ tree, onSelectResult }: TreeSearchBarProps) {
  const [query, setQuery] = useState("");
  const trimmed = query.trim();

  const results = useMemo(() => searchPeople(tree, query), [tree, query]);

  return (
    <div className="bn-search">
      <div className="bn-search-input-row">
        <label htmlFor="bn-tree-search" className="bn-sr-only">
          Search people by Latin or Malayalam name
        </label>
        <input
          id="bn-tree-search"
          type="search"
          className="bn-search-input"
          placeholder="Search name (Latin or മലയാളം)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.stopPropagation();
              setQuery("");
            }
          }}
        />
        {trimmed.length > 0 && (
          <button
            type="button"
            className="bn-control-btn bn-search-clear"
            onClick={() => setQuery("")}
            aria-label="Clear search"
          >
            Clear
          </button>
        )}
      </div>

      {trimmed.length > 0 && (
        <div
          className="bn-search-results"
          role="region"
          aria-label="Search results"
          aria-live="polite"
        >
          {results.length === 0 ? (
            <p className="bn-search-empty">
              No matching people found for &ldquo;{trimmed}&rdquo;.
            </p>
          ) : (
            <ul className="bn-search-list">
              {results.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    className="bn-search-result-btn"
                    onClick={() => {
                      onSelectResult(person.id);
                      setQuery("");
                    }}
                  >
                    <span className="bn-search-result-name">
                      {person.displayName}
                    </span>
                    <span className="bn-search-result-meta">
                      {formatQuickYears(person)}
                      {person.place ? ` · ${person.place}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
