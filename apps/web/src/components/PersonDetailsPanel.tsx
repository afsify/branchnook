import { useEffect, useState, type FormEvent } from "react";
import {
  getPersonRelationships,
  type RelatedPersonItem,
} from "../tree/searchAndLineage";
import type {
  CanonicalFamilyTree,
  CanonicalPerson,
  CanonicalRelationship,
  LifeStatus,
} from "../tree/types";

export interface UpdatePersonPayload {
  personId: string;
  version: number;
  displayName: string;
  lifeStatus: LifeStatus;
  birthYear: number | null;
  deathYear: number | null;
  place: string | null;
}

interface PersonDetailsPanelProps {
  person: CanonicalPerson | null;
  tree: CanonicalFamilyTree;
  canEdit?: boolean;
  onClose: () => void;
  onAddRelative?: (personId: string) => void;
  onUpdatePerson?: (
    payload: UpdatePersonPayload
  ) => Promise<{ ok: boolean; code?: string; error?: string }>;
  onRefreshLatest?: () => void | Promise<void>;
  onUnlinkRelationship?: (
    relationship: CanonicalRelationship,
    otherPersonName: string
  ) => void | Promise<void>;
  onArchivePerson?: (
    person: CanonicalPerson
  ) => Promise<{ ok: boolean; error?: string }>;
}

function formatLifeStatus(status: CanonicalPerson["lifeStatus"]): string {
  if (status === "living") return "Living";
  if (status === "deceased") return "Deceased";
  return "Unknown";
}

function parseOptionalYear(raw: string): {
  valid: boolean;
  value: number | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  if (!/^-?\d+$/.test(trimmed)) return { valid: false, value: null };
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed)) return { valid: false, value: null };
  return { valid: true, value: parsed };
}

export function PersonDetailsPanel({
  person,
  tree,
  canEdit = true,
  onClose,
  onAddRelative,
  onUpdatePerson,
  onRefreshLatest,
  onUnlinkRelationship,
  onArchivePerson,
}: PersonDetailsPanelProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingArchive, setIsConfirmingArchive] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [lifeStatus, setLifeStatus] = useState<LifeStatus>("living");
  const [birthYearInput, setBirthYearInput] = useState("");
  const [deathYearInput, setDeathYearInput] = useState("");
  const [placeInput, setPlaceInput] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isStaleConflict, setIsStaleConflict] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setIsConfirmingArchive(false);
    setArchiveError(null);
    setEditError(null);
    setIsStaleConflict(false);
    if (person) {
      setDisplayName(person.displayName);
      setLifeStatus(person.lifeStatus);
      setBirthYearInput(
        person.birthYear !== null ? String(person.birthYear) : ""
      );
      setDeathYearInput(
        person.deathYear !== null ? String(person.deathYear) : ""
      );
      setPlaceInput(person.place ?? "");
    }
  }, [person]);

  useEffect(() => {
    if (!person) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (isConfirmingArchive) {
          setIsConfirmingArchive(false);
          setArchiveError(null);
        } else if (isEditing) {
          setIsEditing(false);
          setEditError(null);
          setIsStaleConflict(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [person, isEditing, isConfirmingArchive, onClose]);

  if (!person) {
    return (
      <aside
        className="bn-details-panel bn-details-panel--empty"
        aria-label="Person details"
      >
        <p className="bn-details-placeholder">
          Select any person card on the tree to view their details and
          relationships.
        </p>
      </aside>
    );
  }

  const { parents, partners, children } = getPersonRelationships(
    tree,
    person.id
  );
  const incidentCount = parents.length + partners.length + children.length;
  const connectionLabel =
    incidentCount === 1 ? "1 connection" : `${incidentCount} connections`;

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!onUpdatePerson) return;

    setEditError(null);
    setIsStaleConflict(false);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setEditError("Display name is required.");
      return;
    }

    const birth = parseOptionalYear(birthYearInput);
    if (!birth.valid) {
      setEditError("Birth year must be a whole number or left blank.");
      return;
    }

    const death =
      lifeStatus === "living"
        ? { valid: true, value: null }
        : parseOptionalYear(deathYearInput);
    if (!death.valid) {
      setEditError("Death year must be a whole number or left blank.");
      return;
    }

    if (
      birth.value !== null &&
      death.value !== null &&
      birth.value > death.value
    ) {
      setEditError("Birth year cannot be greater than death year.");
      return;
    }

    const trimmedPlace = placeInput.trim();
    setIsSaving(true);
    try {
      const result = await onUpdatePerson({
        personId: person.id,
        version: person.version ?? 1,
        displayName: trimmedName,
        lifeStatus,
        birthYear: birth.value,
        deathYear: death.value,
        place: trimmedPlace.length > 0 ? trimmedPlace : null,
      });
      if (result.ok) {
        setIsEditing(false);
      } else {
        setEditError(result.error ?? "Failed to update person.");
        setIsStaleConflict(result.code === "STALE_VERSION");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!onArchivePerson) return;
    setArchiveError(null);
    setIsSaving(true);
    try {
      const res = await onArchivePerson(person);
      if (!res.ok) {
        setArchiveError(res.error ?? "Failed to archive person.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <aside
      className="bn-details-panel bn-details-panel--open"
      role="region"
      aria-labelledby="bn-details-title"
    >
      <div className="bn-details-header">
        <div>
          <p className="bn-details-eyebrow">
            {isEditing ? "Edit person" : "Person details"}
          </p>
          <h2 id="bn-details-title" className="bn-details-title">
            {person.displayName}
          </h2>
        </div>
        <button
          type="button"
          className="bn-icon-btn"
          onClick={onClose}
          aria-label="Close person details"
        >
          ✕
        </button>
      </div>

      {isEditing ? (
        <form className="bn-add-form" onSubmit={handleSaveEdit} noValidate>
          <div className="bn-field">
            <label htmlFor="bn-edit-name">Display name (required)</label>
            <input
              id="bn-edit-name"
              type="text"
              className="bn-input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-edit-status">Life status</label>
            <select
              id="bn-edit-status"
              className="bn-input"
              value={lifeStatus}
              onChange={(e) => {
                const next = e.target.value as LifeStatus;
                setLifeStatus(next);
                if (next === "living") setDeathYearInput("");
              }}
            >
              <option value="living">Living</option>
              <option value="deceased">Deceased</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>

          <div className="bn-field-row">
            <div className="bn-field">
              <label htmlFor="bn-edit-birth">Birth year</label>
              <input
                id="bn-edit-birth"
                type="text"
                inputMode="numeric"
                className="bn-input"
                placeholder="Unknown"
                value={birthYearInput}
                onChange={(e) => setBirthYearInput(e.target.value)}
              />
            </div>

            {lifeStatus !== "living" && (
              <div className="bn-field">
                <label htmlFor="bn-edit-death">Death year</label>
                <input
                  id="bn-edit-death"
                  type="text"
                  inputMode="numeric"
                  className="bn-input"
                  placeholder="Unknown"
                  value={deathYearInput}
                  onChange={(e) => setDeathYearInput(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="bn-field">
            <label htmlFor="bn-edit-place">Town / Region</label>
            <input
              id="bn-edit-place"
              type="text"
              className="bn-input"
              placeholder="Unknown"
              value={placeInput}
              onChange={(e) => setPlaceInput(e.target.value)}
            />
          </div>

          {editError && (
            <div className="bn-error-banner" role="alert">
              <p style={{ margin: 0 }}>{editError}</p>
              {isStaleConflict && onRefreshLatest && (
                <button
                  type="button"
                  className="bn-control-btn"
                  style={{ marginTop: "0.5rem" }}
                  onClick={() => void onRefreshLatest()}
                >
                  Refresh latest
                </button>
              )}
            </div>
          )}

          <div className="bn-form-actions">
            <button
              type="button"
              className="bn-control-btn"
              onClick={() => {
                setIsEditing(false);
                setEditError(null);
                setIsStaleConflict(false);
              }}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="bn-control-btn bn-control-btn--accent"
              disabled={isSaving}
            >
              {isSaving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl className="bn-details-list">
            <div className="bn-details-row">
              <dt>Life status</dt>
              <dd>{formatLifeStatus(person.lifeStatus)}</dd>
            </div>
            <div className="bn-details-row">
              <dt>Birth year</dt>
              <dd>
                {person.birthYear !== null
                  ? String(person.birthYear)
                  : "Unknown"}
              </dd>
            </div>
            <div className="bn-details-row">
              <dt>Death year</dt>
              <dd>
                {person.lifeStatus === "deceased"
                  ? person.deathYear !== null
                    ? String(person.deathYear)
                    : "Unknown"
                  : person.deathYear !== null
                    ? String(person.deathYear)
                    : "—"}
              </dd>
            </div>
            <div className="bn-details-row">
              <dt>Town / Region</dt>
              <dd>{person.place ?? "Unknown"}</dd>
            </div>
          </dl>

          <div className="bn-details-relations">
            <RelationGroup
              label="Parents"
              items={parents}
              onUnlink={canEdit ? onUnlinkRelationship : undefined}
            />
            <RelationGroup
              label="Partners"
              items={partners}
              onUnlink={canEdit ? onUnlinkRelationship : undefined}
            />
            <RelationGroup
              label="Children"
              items={children}
              onUnlink={canEdit ? onUnlinkRelationship : undefined}
            />
          </div>

          {canEdit && isConfirmingArchive && (
            <div className="bn-archive-confirm" role="alertdialog" aria-label="Confirm archive">
              <p style={{ margin: "0 0 0.5rem" }}>
                Archiving <strong>{person.displayName}</strong> removes{" "}
                <strong>{connectionLabel}</strong> and hides this card from the
                tree. All other people and descendant branches remain intact.
              </p>
              {archiveError && (
                <p className="bn-error-banner" style={{ margin: "0 0 0.5rem" }}>
                  {archiveError}
                </p>
              )}
              <div className="bn-inline-actions">
                <button
                  type="button"
                  className="bn-control-btn"
                  disabled={isSaving}
                  onClick={() => {
                    setIsConfirmingArchive(false);
                    setArchiveError(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="bn-control-btn bn-danger-btn"
                  disabled={isSaving}
                  onClick={() => void handleConfirmArchive()}
                >
                  {isSaving ? "Archiving..." : "Confirm archive"}
                </button>
              </div>
            </div>
          )}

          {canEdit &&
            (onUpdatePerson || onAddRelative || onArchivePerson) &&
            !isConfirmingArchive && (
              <div className="bn-details-actions">
                {onArchivePerson && (
                  <button
                    type="button"
                    className="bn-control-btn bn-danger-btn"
                    onClick={() => setIsConfirmingArchive(true)}
                  >
                    Archive person
                  </button>
                )}
                {onUpdatePerson && (
                  <button
                    type="button"
                    className="bn-control-btn"
                    onClick={() => setIsEditing(true)}
                  >
                    Edit details
                  </button>
                )}
                {onAddRelative && (
                  <button
                    type="button"
                    className="bn-control-btn bn-control-btn--accent"
                    onClick={() => onAddRelative(person.id)}
                  >
                    Add relative
                  </button>
                )}
              </div>
            )}
        </>
      )}
    </aside>
  );
}

function RelationGroup({
  label,
  items,
  onUnlink,
}: {
  label: string;
  items: RelatedPersonItem[];
  onUnlink?:
    | ((
        relationship: CanonicalRelationship,
        otherPersonName: string
      ) => void | Promise<void>)
    | undefined;
}) {
  return (
    <div className="bn-relation-group">
      <h3 className="bn-relation-heading">{label}</h3>
      {items.length === 0 ? (
        <p className="bn-relation-empty">None recorded</p>
      ) : (
        <ul className="bn-relation-list">
          {items.map((item) => (
            <li key={item.relationship.id} className="bn-relation-item">
              <span className="bn-relation-name">
                <span>{item.person.displayName}</span>
                {item.kind === "adoptive" && (
                  <span className="bn-relation-tag">Adoptive</span>
                )}
              </span>
              {onUnlink && (
                <button
                  type="button"
                  className="bn-unlink-btn"
                  aria-label={`Unlink ${item.person.displayName}`}
                  onClick={() =>
                    void onUnlink(item.relationship, item.person.displayName)
                  }
                >
                  Unlink
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
