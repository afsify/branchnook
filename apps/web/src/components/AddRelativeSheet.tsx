import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getPersonRelationships } from "../tree/searchAndLineage";
import type {
  CanonicalFamilyTree,
  CanonicalPerson,
  LifeStatus,
  ParentChildKind,
} from "../tree/types";

export type RelativeRelation = "child" | "parent" | "partner" | "sibling";
export type LinkRelation = "child" | "parent" | "partner";

export interface AddRelativePayload {
  anchorPersonId: string;
  relation: RelativeRelation;
  parentChildKind?: ParentChildKind;
  selectedParentIds?: string[];
  displayName: string;
  lifeStatus: LifeStatus;
  birthYear: number | null;
  deathYear: number | null;
  place: string | null;
}

export interface LinkExistingPayload {
  type: "parent_child" | "partner";
  fromPersonId: string;
  toPersonId: string;
  kind?: ParentChildKind;
}

interface AddRelativeSheetProps {
  anchorPerson: CanonicalPerson;
  tree: CanonicalFamilyTree;
  isSubmitting: boolean;
  serverError: string | null;
  onSubmitNew: (payload: AddRelativePayload) => void | Promise<void>;
  onSubmitLink: (payload: LinkExistingPayload) => void | Promise<void>;
  onCancel: () => void;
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

function buildNewPreview(
  newName: string,
  relation: RelativeRelation,
  kind: ParentChildKind,
  anchorName: string,
  selectedParentNames: string[]
): string {
  const subject = newName.trim() || "This person";
  if (relation === "partner") {
    return `${subject} will be added as a partner of ${anchorName}.`;
  }
  const kindLabel = kind === "adoptive" ? "adoptive " : "";
  if (relation === "child") {
    return `${subject} will be added as a ${kindLabel}child of ${anchorName}.`;
  }
  if (relation === "parent") {
    return `${subject} will be added as a ${kindLabel}parent of ${anchorName}.`;
  }
  if (selectedParentNames.length === 0) {
    return "Select at least one existing parent to add a sibling.";
  }
  return `${subject} will be added as a sibling of ${anchorName} under ${selectedParentNames.join(" and ")}.`;
}

function buildLinkPreview(
  targetName: string,
  relation: LinkRelation,
  kind: ParentChildKind,
  anchorName: string
): string {
  if (!targetName) {
    return "Select an existing person to link.";
  }
  if (relation === "partner") {
    return `${targetName} will be linked as a partner of ${anchorName}.`;
  }
  const kindLabel = kind === "adoptive" ? "adoptive " : "";
  if (relation === "child") {
    return `${targetName} will be linked as a ${kindLabel}child of ${anchorName}.`;
  }
  return `${targetName} will be linked as a ${kindLabel}parent of ${anchorName}.`;
}

export function AddRelativeSheet({
  anchorPerson,
  tree,
  isSubmitting,
  serverError,
  onSubmitNew,
  onSubmitLink,
  onCancel,
}: AddRelativeSheetProps) {
  const [mode, setMode] = useState<"new" | "link">("new");
  const [relation, setRelation] = useState<RelativeRelation>("child");
  const [linkRelation, setLinkRelation] = useState<LinkRelation>("child");
  const [parentChildKind, setParentChildKind] =
    useState<ParentChildKind>("unspecified");
  const [displayName, setDisplayName] = useState("");
  const [lifeStatus, setLifeStatus] = useState<LifeStatus>("living");
  const [birthYearInput, setBirthYearInput] = useState("");
  const [deathYearInput, setDeathYearInput] = useState("");
  const [placeInput, setPlaceInput] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const anchorParents = useMemo(
    () => getPersonRelationships(tree, anchorPerson.id).parents.map((p) => p.person),
    [tree, anchorPerson.id]
  );

  const [selectedParentIds, setSelectedParentIds] = useState<string[]>(() =>
    anchorParents.map((p) => p.id)
  );

  useEffect(() => {
    setSelectedParentIds(anchorParents.map((p) => p.id));
  }, [anchorParents]);

  const linkCandidates = useMemo(
    () => tree.people.filter((p) => !p.isArchived && p.id !== anchorPerson.id),
    [tree.people, anchorPerson.id]
  );

  const [targetPersonId, setTargetPersonId] = useState<string>(
    () => linkCandidates[0]?.id ?? ""
  );

  useEffect(() => {
    if (!linkCandidates.some((p) => p.id === targetPersonId)) {
      setTargetPersonId(linkCandidates[0]?.id ?? "");
    }
  }, [linkCandidates, targetPersonId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  const toggleParentCheckbox = (parentId: string) => {
    setSelectedParentIds((prev) =>
      prev.includes(parentId)
        ? prev.filter((id) => id !== parentId)
        : [...prev, parentId]
    );
  };

  const handleSubmitNew = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    if (relation === "sibling" && selectedParentIds.length === 0) {
      setLocalError(
        "Select at least one existing parent, or add/link a parent first."
      );
      return;
    }

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setLocalError("Display name is required.");
      return;
    }

    const birth = parseOptionalYear(birthYearInput);
    if (!birth.valid) {
      setLocalError("Birth year must be a whole number or left blank.");
      return;
    }

    const death =
      lifeStatus === "living"
        ? { valid: true, value: null }
        : parseOptionalYear(deathYearInput);
    if (!death.valid) {
      setLocalError("Death year must be a whole number or left blank.");
      return;
    }

    if (
      birth.value !== null &&
      death.value !== null &&
      birth.value > death.value
    ) {
      setLocalError("Birth year cannot be greater than death year.");
      return;
    }

    const trimmedPlace = placeInput.trim();
    const payload: AddRelativePayload = {
      anchorPersonId: anchorPerson.id,
      relation,
      ...(relation !== "partner" ? { parentChildKind } : {}),
      ...(relation === "sibling" ? { selectedParentIds } : {}),
      displayName: trimmedName,
      lifeStatus,
      birthYear: birth.value,
      deathYear: death.value,
      place: trimmedPlace.length > 0 ? trimmedPlace : null,
    };

    void onSubmitNew(payload);
  };

  const handleSubmitLink = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    if (!targetPersonId) {
      setLocalError("Select an existing person to link.");
      return;
    }

    if (linkRelation === "partner") {
      void onSubmitLink({
        type: "partner",
        fromPersonId: anchorPerson.id,
        toPersonId: targetPersonId,
      });
    } else if (linkRelation === "child") {
      void onSubmitLink({
        type: "parent_child",
        fromPersonId: anchorPerson.id,
        toPersonId: targetPersonId,
        kind: parentChildKind,
      });
    } else {
      void onSubmitLink({
        type: "parent_child",
        fromPersonId: targetPersonId,
        toPersonId: anchorPerson.id,
        kind: parentChildKind,
      });
    }
  };

  const selectedParentNames = anchorParents
    .filter((p) => selectedParentIds.includes(p.id))
    .map((p) => p.displayName);

  const selectedTargetName =
    linkCandidates.find((p) => p.id === targetPersonId)?.displayName ?? "";

  const errorMessage = localError ?? serverError;
  const siblingNeedsParent =
    mode === "new" && relation === "sibling" && anchorParents.length === 0;

  return (
    <aside
      className="bn-details-panel bn-details-panel--open"
      role="region"
      aria-labelledby="bn-add-relative-title"
    >
      <div className="bn-details-header">
        <div>
          <p className="bn-details-eyebrow">Add or link relative</p>
          <h2 id="bn-add-relative-title" className="bn-details-title">
            Relative of {anchorPerson.displayName}
          </h2>
        </div>
        <button
          type="button"
          className="bn-icon-btn"
          onClick={onCancel}
          aria-label="Cancel add relative"
        >
          ✕
        </button>
      </div>

      <div
        className="bn-segmented bn-mode-toggle"
        role="group"
        aria-label="Relative entry mode"
      >
        <button
          type="button"
          className="bn-theme-btn"
          aria-pressed={mode === "new"}
          onClick={() => {
            setMode("new");
            setLocalError(null);
          }}
        >
          New person
        </button>
        <button
          type="button"
          className="bn-theme-btn"
          aria-pressed={mode === "link"}
          onClick={() => {
            setMode("link");
            setLocalError(null);
          }}
        >
          Link existing person
        </button>
      </div>

      {mode === "new" ? (
        <form className="bn-add-form" onSubmit={handleSubmitNew} noValidate>
          <div className="bn-field">
            <label htmlFor="bn-rel-type">Relationship</label>
            <select
              id="bn-rel-type"
              className="bn-input"
              value={relation}
              onChange={(e) => {
                setRelation(e.target.value as RelativeRelation);
                setLocalError(null);
              }}
            >
              <option value="child">Child of {anchorPerson.displayName}</option>
              <option value="parent">
                Parent of {anchorPerson.displayName}
              </option>
              <option value="partner">
                Partner of {anchorPerson.displayName}
              </option>
              <option value="sibling">
                Sibling of {anchorPerson.displayName}
              </option>
            </select>
          </div>

          {relation === "sibling" && (
            <div className="bn-field">
              {anchorParents.length === 0 ? (
                <div className="bn-info-box" role="note">
                  <p style={{ margin: "0 0 0.5rem" }}>
                    No parents are recorded for {anchorPerson.displayName} yet,
                    so a sibling cannot be linked without inventing a parent.
                  </p>
                  <div className="bn-inline-actions">
                    <button
                      type="button"
                      className="bn-control-btn"
                      onClick={() => setRelation("parent")}
                    >
                      Add parent
                    </button>
                    <button
                      type="button"
                      className="bn-control-btn"
                      onClick={() => {
                        setMode("link");
                        setLinkRelation("parent");
                      }}
                    >
                      Link existing parent
                    </button>
                  </div>
                </div>
              ) : (
                <fieldset className="bn-fieldset">
                  <legend>Shared parent(s)</legend>
                  {anchorParents.map((parent) => (
                    <label key={parent.id} className="bn-checkbox-row">
                      <input
                        type="checkbox"
                        checked={selectedParentIds.includes(parent.id)}
                        onChange={() => toggleParentCheckbox(parent.id)}
                      />
                      <span>{parent.displayName}</span>
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
          )}

          {relation !== "partner" && !siblingNeedsParent && (
            <div className="bn-field">
              <label htmlFor="bn-rel-kind">Relationship detail</label>
              <select
                id="bn-rel-kind"
                className="bn-input"
                value={parentChildKind}
                onChange={(e) =>
                  setParentChildKind(e.target.value as ParentChildKind)
                }
              >
                <option value="unspecified">Standard / unspecified</option>
                <option value="adoptive">Adoptive</option>
              </select>
            </div>
          )}

          {!siblingNeedsParent && (
            <>
              <div className="bn-field">
                <label htmlFor="bn-rel-name">Display name (required)</label>
                <input
                  id="bn-rel-name"
                  type="text"
                  className="bn-input"
                  placeholder="Latin or മലയാളം name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>

              <div className="bn-field">
                <label htmlFor="bn-rel-status">Life status</label>
                <select
                  id="bn-rel-status"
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
                  <label htmlFor="bn-rel-birth">Birth year (optional)</label>
                  <input
                    id="bn-rel-birth"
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
                    <label htmlFor="bn-rel-death">Death year (optional)</label>
                    <input
                      id="bn-rel-death"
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
                <label htmlFor="bn-rel-place">Town / Region (optional)</label>
                <input
                  id="bn-rel-place"
                  type="text"
                  className="bn-input"
                  placeholder="e.g. Kochi"
                  value={placeInput}
                  onChange={(e) => setPlaceInput(e.target.value)}
                />
              </div>

              <div className="bn-preview-box" aria-live="polite">
                {buildNewPreview(
                  displayName,
                  relation,
                  parentChildKind,
                  anchorPerson.displayName,
                  selectedParentNames
                )}
              </div>
            </>
          )}

          {errorMessage && (
            <div className="bn-error-banner" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="bn-form-actions">
            <button
              type="button"
              className="bn-control-btn"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="bn-control-btn bn-control-btn--accent"
              disabled={isSubmitting || siblingNeedsParent}
            >
              {isSubmitting ? "Saving..." : "Save relative"}
            </button>
          </div>
        </form>
      ) : (
        <form className="bn-add-form" onSubmit={handleSubmitLink} noValidate>
          <div className="bn-field">
            <label htmlFor="bn-link-rel-type">Relationship</label>
            <select
              id="bn-link-rel-type"
              className="bn-input"
              value={linkRelation}
              onChange={(e) => setLinkRelation(e.target.value as LinkRelation)}
            >
              <option value="child">Child of {anchorPerson.displayName}</option>
              <option value="parent">
                Parent of {anchorPerson.displayName}
              </option>
              <option value="partner">
                Partner of {anchorPerson.displayName}
              </option>
            </select>
          </div>

          {linkRelation !== "partner" && (
            <div className="bn-field">
              <label htmlFor="bn-link-kind">Relationship detail</label>
              <select
                id="bn-link-kind"
                className="bn-input"
                value={parentChildKind}
                onChange={(e) =>
                  setParentChildKind(e.target.value as ParentChildKind)
                }
              >
                <option value="unspecified">Standard / unspecified</option>
                <option value="adoptive">Adoptive</option>
              </select>
            </div>
          )}

          <div className="bn-field">
            <label htmlFor="bn-link-person">Existing person</label>
            <select
              id="bn-link-person"
              className="bn-input"
              value={targetPersonId}
              onChange={(e) => setTargetPersonId(e.target.value)}
            >
              {linkCandidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>

          <div className="bn-preview-box" aria-live="polite">
            {buildLinkPreview(
              selectedTargetName,
              linkRelation,
              parentChildKind,
              anchorPerson.displayName
            )}
          </div>

          {errorMessage && (
            <div className="bn-error-banner" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="bn-form-actions">
            <button
              type="button"
              className="bn-control-btn"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="bn-control-btn bn-control-btn--accent"
              disabled={isSubmitting || linkCandidates.length === 0}
            >
              {isSubmitting ? "Linking..." : "Link person"}
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}
