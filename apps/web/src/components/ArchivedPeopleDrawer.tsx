import type { CanonicalPerson } from "../tree/types";

interface ArchivedPeopleDrawerProps {
  people: CanonicalPerson[];
  isLoading: boolean;
  error: string | null;
  restoringPersonId: string | null;
  onRestorePerson: (person: CanonicalPerson) => void | Promise<void>;
  onClose: () => void;
}

export function ArchivedPeopleDrawer({
  people,
  isLoading,
  error,
  restoringPersonId,
  onRestorePerson,
  onClose,
}: ArchivedPeopleDrawerProps) {
  return (
    <aside
      className="bn-details-panel bn-details-panel--open"
      role="region"
      aria-labelledby="bn-archived-title"
    >
      <div className="bn-details-header">
        <div>
          <p className="bn-details-eyebrow">Archived cards</p>
          <h2 id="bn-archived-title" className="bn-details-title">
            Archived people
          </h2>
        </div>
        <button
          type="button"
          className="bn-icon-btn"
          onClick={onClose}
          aria-label="Close archived people"
        >
          ✕
        </button>
      </div>

      <p className="bn-info-box" style={{ marginBottom: "0.875rem" }}>
        Restoring brings back the person card only. Previously removed
        relationships are not automatically restored.
      </p>

      {isLoading && <p className="bn-relation-empty">Loading archived...</p>}

      {error && (
        <div className="bn-error-banner" role="alert">
          {error}
        </div>
      )}

      {!isLoading && !error && people.length === 0 && (
        <p className="bn-relation-empty">No archived people in this space.</p>
      )}

      {!isLoading && people.length > 0 && (
        <ul className="bn-archived-list">
          {people.map((person) => (
            <li key={person.id} className="bn-archived-item">
              <div>
                <div className="bn-person-name">{person.displayName}</div>
                <div className="bn-person-meta">
                  {person.birthYear !== null
                    ? `b. ${person.birthYear}`
                    : "b. Unknown"}
                  {person.place ? ` · ${person.place}` : ""}
                </div>
              </div>
              <button
                type="button"
                className="bn-control-btn bn-control-btn--accent"
                disabled={restoringPersonId === person.id}
                onClick={() => void onRestorePerson(person)}
              >
                {restoringPersonId === person.id
                  ? "Restoring..."
                  : "Restore card"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
