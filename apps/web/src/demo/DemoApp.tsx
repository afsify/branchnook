import { useCallback, useRef, useState } from "react";
import { PersonDetailsPanel } from "../components/PersonDetailsPanel";
import { TreeCanvas, type CenterRequest } from "../components/TreeCanvas";
import { TreeListView } from "../components/TreeListView";
import { TreeSearchBar } from "../components/TreeSearchBar";
import { useTheme, type ThemePreference } from "../theme/useTheme";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { getCollapsedAncestorsToExpand } from "../tree/searchAndLineage";

type ViewMode = "tree" | "list";

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

const noopAsync = async () => undefined;
const noopResultAsync = async () => ({ ok: false });

export function DemoApp() {
  const [viewMode, setViewMode] = useState<ViewMode>("tree");
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [centerRequest, setCenterRequest] = useState<CenterRequest | null>(
    null
  );
  const centerNonceRef = useRef(0);
  const lastInitiatorRef = useRef<HTMLElement | null>(null);
  const { preference, setPreference } = useTheme();

  const captureInitiator = () => {
    if (document.activeElement instanceof HTMLElement) {
      lastInitiatorRef.current = document.activeElement;
    }
  };

  const handleSelectPerson = useCallback((personId: string) => {
    captureInitiator();
    setSelectedPersonId(personId);
  }, []);

  const handleOpenAndCenterPerson = useCallback(
    (personId: string) => {
      captureInitiator();
      setCollapsedIds((prev) => {
        const toExpand = getCollapsedAncestorsToExpand(
          DEMO_FAMILY_TREE,
          personId,
          prev
        );
        if (toExpand.length === 0) return prev;
        return prev.filter((id) => !toExpand.includes(id));
      });
      setViewMode("tree");
      setSelectedPersonId(personId);
      centerNonceRef.current += 1;
      setCenterRequest({
        personId,
        nonce: centerNonceRef.current,
      });
    },
    []
  );

  const handleToggleCollapse = useCallback((personId: string) => {
    setCollapsedIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  }, []);

  const handleCloseDetails = useCallback(() => {
    setSelectedPersonId(null);
    const initiator = lastInitiatorRef.current;
    lastInitiatorRef.current = null;
    if (initiator && initiator.isConnected) {
      window.setTimeout(() => initiator.focus(), 0);
    }
  }, []);

  const selectedPerson =
    selectedPersonId !== null
      ? (DEMO_FAMILY_TREE.people.find((p) => p.id === selectedPersonId) ?? null)
      : null;

  return (
    <div className="bn-shell">
      <header className="bn-header">
        <div className="bn-header-left">
          <div className="bn-brand">
            <span className="bn-brand-mark" aria-hidden="true" />
            <span>BranchNook</span>
          </div>

          <div className="bn-status-pill" role="status">
            <span className="bn-status-dot bn-status-dot--ok" aria-hidden="true" />
            <span>Interactive demo · Fictional data · Read-only</span>
          </div>
        </div>

        <div className="bn-header-controls">
          <div className="bn-segmented" role="group" aria-label="View mode">
            <button
              type="button"
              className="bn-theme-btn"
              onClick={() => setViewMode("tree")}
              aria-pressed={viewMode === "tree"}
            >
              Tree
            </button>
            <button
              type="button"
              className="bn-theme-btn"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
            >
              List
            </button>
          </div>

          <div
            className="bn-theme-switcher"
            role="group"
            aria-label="Theme preference"
          >
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="bn-theme-btn"
                onClick={() => setPreference(opt.value)}
                aria-pressed={preference === opt.value}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <a
            className="bn-control-btn"
            href="https://github.com/afsify/branchnook"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
        </div>
      </header>

      <main className="bn-workspace">
        <div>
          <div className="bn-workspace-intro">
            <div>
              <h1 className="bn-title">Nair–Menon Fictional Family Tree</h1>
              <p className="bn-subtitle">
                Latin &amp; Malayalam · Interactive demo · Fictional data ·
                Read-only
              </p>
            </div>

            <TreeSearchBar
              tree={DEMO_FAMILY_TREE}
              onSelectResult={handleOpenAndCenterPerson}
            />
          </div>

          {viewMode === "tree" ? (
            <TreeCanvas
              tree={DEMO_FAMILY_TREE}
              selectedPersonId={selectedPersonId}
              collapsedIds={collapsedIds}
              centerRequest={centerRequest}
              onSelectPerson={handleSelectPerson}
              onToggleCollapse={handleToggleCollapse}
            />
          ) : (
            <TreeListView
              tree={DEMO_FAMILY_TREE}
              selectedPersonId={selectedPersonId}
              onSelectPerson={handleSelectPerson}
              onOpenOnTree={handleOpenAndCenterPerson}
            />
          )}
        </div>

        <PersonDetailsPanel
          person={selectedPerson}
          tree={DEMO_FAMILY_TREE}
          canEdit={false}
          onClose={handleCloseDetails}
          onUpdatePerson={noopResultAsync}
          onRefreshLatest={noopAsync}
          onUnlinkRelationship={noopAsync}
          onArchivePerson={noopResultAsync}
        />
      </main>
    </div>
  );
}
