import { useState, type FormEvent } from "react";

export interface SpaceSummaryItem {
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
}

interface SpaceSwitcherProps {
  spaces: SpaceSummaryItem[];
  activeSpaceId: string;
  onSelectSpace: (spaceId: string) => void;
  onCreateSpace: (name: string) => Promise<boolean>;
  onRenameSpace: (spaceId: string, name: string) => Promise<boolean>;
}

export function SpaceSwitcher({
  spaces,
  activeSpaceId,
  onSelectSpace,
  onCreateSpace,
  onRenameSpace,
}: SpaceSwitcherProps) {
  const [mode, setMode] = useState<"idle" | "create" | "rename">("idle");
  const [inputName, setInputName] = useState("");
  const [isBusy, setIsBusy] = useState(false);

  const activeSpace = spaces.find((s) => s.id === activeSpaceId);
  const isOwner = activeSpace?.role === "owner";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = inputName.trim();
    if (!trimmed) return;
    setIsBusy(true);
    try {
      const ok =
        mode === "create"
          ? await onCreateSpace(trimmed)
          : await onRenameSpace(activeSpaceId, trimmed);
      if (ok) {
        setMode("idle");
        setInputName("");
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="bn-space-switcher">
      <label htmlFor="bn-space-select" className="bn-sr-only">
        Active family space
      </label>
      <select
        id="bn-space-select"
        className="bn-input bn-space-select"
        value={activeSpaceId}
        onChange={(e) => {
          setMode("idle");
          onSelectSpace(e.target.value);
        }}
      >
        {spaces.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({s.role})
          </option>
        ))}
      </select>

      <button
        type="button"
        className="bn-control-btn"
        onClick={() => {
          setMode(mode === "create" ? "idle" : "create");
          setInputName("");
        }}
      >
        New space
      </button>

      {isOwner && (
        <button
          type="button"
          className="bn-control-btn"
          onClick={() => {
            setMode(mode === "rename" ? "idle" : "rename");
            setInputName(activeSpace?.name ?? "");
          }}
        >
          Rename
        </button>
      )}

      {mode !== "idle" && (
        <form className="bn-space-inline-form" onSubmit={handleSubmit}>
          <label htmlFor="bn-space-inline-input" className="bn-sr-only">
            {mode === "create" ? "New space name" : "Rename space"}
          </label>
          <input
            id="bn-space-inline-input"
            type="text"
            className="bn-input"
            placeholder={
              mode === "create" ? "New space name..." : "Space name..."
            }
            value={inputName}
            onChange={(e) => setInputName(e.target.value)}
            required
          />
          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isBusy}
          >
            {mode === "create" ? "Create" : "Save"}
          </button>
        </form>
      )}
    </div>
  );
}
