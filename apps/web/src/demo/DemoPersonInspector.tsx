import type { CanonicalFamilyTree, CanonicalPerson } from "../tree/types";
import { getPersonRelationships } from "../tree/searchAndLineage";
import { getInitials } from "./demoUtils";

function formatLifeStatus(status: CanonicalPerson["lifeStatus"]): string {
  if (status === "living") return "Living";
  if (status === "deceased") return "Deceased";
  return "Unknown";
}

function formatCollapsedMeta(person: CanonicalPerson): string {
  const birth = person.birthYear !== null ? String(person.birthYear) : "Unknown";
  if (person.lifeStatus === "deceased") {
    const death =
      person.deathYear !== null ? String(person.deathYear) : "Unknown";
    return `${birth}–${death}`;
  }
  return `Born ${birth}`;
}

interface DemoPersonInspectorProps {
  person: CanonicalPerson | null;
  tree: CanonicalFamilyTree;
  isMobileExpanded: boolean;
  onToggleMobileExpand: () => void;
  onSelectPerson: (personId: string) => void;
  onViewAncestors: (personId: string) => void;
  onClose: () => void;
}

export function DemoPersonInspector({
  person,
  tree,
  isMobileExpanded,
  onToggleMobileExpand,
  onSelectPerson,
  onViewAncestors,
  onClose,
}: DemoPersonInspectorProps) {
  if (!person) {
    return (
      <aside
        className="bn-demo-inspector bn-demo-inspector--empty"
        aria-label="Person profile"
      >
        <p className="bn-demo-inspector-empty-text">
          Select any person card to view their profile and recorded
          relationships.
        </p>
      </aside>
    );
  }

  const rels = getPersonRelationships(tree, person.id);
  const siblings = (() => {
    const parentIds = new Set(rels.parents.map((p) => p.person.id));
    if (parentIds.size === 0) return [];
    const seen = new Set<string>([person.id]);
    const list: CanonicalPerson[] = [];
    for (const rel of tree.relationships) {
      if (
        rel.type === "parent_child" &&
        parentIds.has(rel.parentId) &&
        !seen.has(rel.childId)
      ) {
        const sibling = tree.people.find((p) => p.id === rel.childId);
        if (sibling) {
          seen.add(sibling.id);
          list.push(sibling);
        }
      }
    }
    return list;
  })();

  const initials = getInitials(person.displayName);
  const statusLabel = formatLifeStatus(person.lifeStatus);

  return (
    <aside
      className={`bn-demo-inspector bn-demo-inspector--open ${
        isMobileExpanded
          ? "bn-demo-inspector--mobile-expanded"
          : "bn-demo-inspector--mobile-collapsed"
      }`}
      role="region"
      aria-labelledby="bn-demo-profile-title"
    >
      <div className="bn-demo-inspector-top">
        <div className="bn-demo-inspector-id">
          <span className="bn-demo-avatar" aria-hidden="true">
            {initials}
          </span>
          <div className="bn-demo-inspector-heading">
            <p className="bn-demo-eyebrow">Person profile</p>
            <h2 id="bn-demo-profile-title" className="bn-demo-profile-name">
              {person.displayName}
            </h2>
            <div className="bn-demo-profile-meta-row">
              <span
                className={`bn-life-badge bn-life-badge--${person.lifeStatus}`}
              >
                {statusLabel}
              </span>
              {!isMobileExpanded && (
                <span className="bn-demo-mobile-summary">
                  {formatCollapsedMeta(person)}
                  {person.place ? ` · ${person.place}` : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="bn-demo-inspector-top-actions">
          <button
            type="button"
            className="bn-control-btn bn-demo-mobile-toggle"
            onClick={onToggleMobileExpand}
            aria-expanded={isMobileExpanded}
            aria-label={
              isMobileExpanded ? "Collapse profile" : "Expand profile"
            }
          >
            {isMobileExpanded ? "Less" : "Expand"}
          </button>

          <button
            type="button"
            className="bn-icon-btn"
            onClick={onClose}
            aria-label={`Close profile for ${person.displayName}`}
          >
            ✕
          </button>
        </div>
      </div>

      <div className="bn-demo-inspector-body">
        <dl className="bn-demo-facts">
          <div className="bn-demo-fact-row">
            <dt>Birth year</dt>
            <dd>
              {person.birthYear !== null ? String(person.birthYear) : "Unknown"}
            </dd>
          </div>
          {person.lifeStatus === "deceased" && (
            <div className="bn-demo-fact-row">
              <dt>Death year</dt>
              <dd>
                {person.deathYear !== null
                  ? String(person.deathYear)
                  : "Unknown"}
              </dd>
            </div>
          )}
          <div className="bn-demo-fact-row">
            <dt>Hometown</dt>
            <dd>{person.place ?? "Not recorded"}</dd>
          </div>
        </dl>

        <div className="bn-demo-rel-groups">
          <div className="bn-demo-rel-group">
            <h3>Parents</h3>
            {rels.parents.length === 0 ? (
              <p className="bn-demo-rel-empty">None recorded</p>
            ) : (
              <ul className="bn-demo-rel-list">
                {rels.parents.map((item) => (
                  <li key={item.relationship.id}>
                    <button
                      type="button"
                      className="bn-demo-rel-btn"
                      onClick={() => onSelectPerson(item.person.id)}
                    >
                      <span className="bn-demo-mini-avatar" aria-hidden="true">
                        {getInitials(item.person.displayName)}
                      </span>
                      <span>{item.person.displayName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {siblings.length > 0 && (
            <div className="bn-demo-rel-group">
              <h3>Siblings</h3>
              <ul className="bn-demo-rel-list">
                {siblings.map((sib) => (
                  <li key={sib.id}>
                    <button
                      type="button"
                      className="bn-demo-rel-btn"
                      onClick={() => onSelectPerson(sib.id)}
                    >
                      <span className="bn-demo-mini-avatar" aria-hidden="true">
                        {getInitials(sib.displayName)}
                      </span>
                      <span>{sib.displayName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="bn-demo-rel-group">
            <h3>Partners &amp; children</h3>
            {rels.partners.length === 0 && rels.children.length === 0 ? (
              <p className="bn-demo-rel-empty">None recorded</p>
            ) : (
              <ul className="bn-demo-rel-list">
                {rels.partners.map((item) => (
                  <li key={item.relationship.id}>
                    <button
                      type="button"
                      className="bn-demo-rel-btn"
                      onClick={() => onSelectPerson(item.person.id)}
                    >
                      <span className="bn-demo-mini-avatar" aria-hidden="true">
                        {getInitials(item.person.displayName)}
                      </span>
                      <span>{item.person.displayName} · Partner</span>
                    </button>
                  </li>
                ))}
                {rels.children.map((item) => (
                  <li key={item.relationship.id}>
                    <button
                      type="button"
                      className="bn-demo-rel-btn"
                      onClick={() => onSelectPerson(item.person.id)}
                    >
                      <span className="bn-demo-mini-avatar" aria-hidden="true">
                        {getInitials(item.person.displayName)}
                      </span>
                      <span>{item.person.displayName} · Child</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="bn-demo-inspector-footer">
          <button
            type="button"
            className="bn-control-btn bn-control-btn--accent bn-demo-view-ancestors-btn"
            onClick={() => onViewAncestors(person.id)}
          >
            View ancestors →
          </button>
        </div>
      </div>
    </aside>
  );
}
