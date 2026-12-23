import { useState, type FormEvent } from "react";

interface SpaceHubProps {
  isSubmitting: boolean;
  error: string | null;
  onCreateSpace: (name: string) => void | Promise<void>;
}

export function SpaceHub({ isSubmitting, error, onCreateSpace }: SpaceHubProps) {
  const [name, setName] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError("Family space name is required.");
      return;
    }
    void onCreateSpace(trimmed);
  };

  const errMsg = localError ?? error;

  return (
    <section className="bn-auth-card" aria-labelledby="bn-space-hub-title">
      <p className="bn-details-eyebrow">Family Spaces</p>
      <h1 id="bn-space-hub-title" className="bn-details-title">
        Create your first Family Space
      </h1>
      <p className="bn-subtitle">
        Each Family Space holds one private, isolated family tree. You can
        belong to multiple spaces and switch between them anytime.
      </p>

      <form className="bn-add-form" onSubmit={handleSubmit} noValidate>
        <div className="bn-field">
          <label htmlFor="bn-space-name">Family Space name</label>
          <input
            id="bn-space-name"
            type="text"
            className="bn-input"
            placeholder="e.g. Nair Family (Fictional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        {errMsg && (
          <div className="bn-error-banner" role="alert">
            {errMsg}
          </div>
        )}

        <button
          type="submit"
          className="bn-control-btn bn-control-btn--accent"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Creating..." : "Create Family Space"}
        </button>
      </form>
    </section>
  );
}
