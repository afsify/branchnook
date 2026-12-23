import { useState, type FormEvent } from "react";
import type { LifeStatus } from "../tree/types";

export interface CreateFirstPersonPayload {
  displayName: string;
  lifeStatus: LifeStatus;
  birthYear: number | null;
  deathYear: number | null;
  place: string | null;
}

interface EmptyTreeStateProps {
  isSubmitting: boolean;
  serverError: string | null;
  onSubmit: (payload: CreateFirstPersonPayload) => void | Promise<void>;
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

export function EmptyTreeState({
  isSubmitting,
  serverError,
  onSubmit,
}: EmptyTreeStateProps) {
  const [displayName, setDisplayName] = useState("");
  const [lifeStatus, setLifeStatus] = useState<LifeStatus>("living");
  const [birthYearInput, setBirthYearInput] = useState("");
  const [deathYearInput, setDeathYearInput] = useState("");
  const [placeInput, setPlaceInput] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);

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
    void onSubmit({
      displayName: trimmedName,
      lifeStatus,
      birthYear: birth.value,
      deathYear: death.value,
      place: trimmedPlace.length > 0 ? trimmedPlace : null,
    });
  };

  const errorMessage = localError ?? serverError;

  return (
    <section
      className="bn-empty-state"
      aria-labelledby="bn-empty-tree-title"
    >
      <h2 id="bn-empty-tree-title" className="bn-details-title">
        Start your family tree
      </h2>
      <p className="bn-subtitle">
        No people are recorded in this space yet. Add the first person to begin.
      </p>

      <form className="bn-add-form" onSubmit={handleSubmit} noValidate>
        <div className="bn-field">
          <label htmlFor="bn-first-name">Display name (required)</label>
          <input
            id="bn-first-name"
            type="text"
            className="bn-input"
            placeholder="Latin or മലയാളം name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
        </div>

        <div className="bn-field">
          <label htmlFor="bn-first-status">Life status</label>
          <select
            id="bn-first-status"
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
            <label htmlFor="bn-first-birth">Birth year (optional)</label>
            <input
              id="bn-first-birth"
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
              <label htmlFor="bn-first-death">Death year (optional)</label>
              <input
                id="bn-first-death"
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
          <label htmlFor="bn-first-place">Town / Region (optional)</label>
          <input
            id="bn-first-place"
            type="text"
            className="bn-input"
            placeholder="e.g. Kochi"
            value={placeInput}
            onChange={(e) => setPlaceInput(e.target.value)}
          />
        </div>

        {errorMessage && (
          <div className="bn-error-banner" role="alert">
            {errorMessage}
          </div>
        )}

        <div className="bn-form-actions">
          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving..." : "Add first person"}
          </button>
        </div>
      </form>
    </section>
  );
}
