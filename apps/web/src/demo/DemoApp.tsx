import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CenterRequest } from "../components/TreeCanvas";
import { useTheme, type ThemePreference } from "../theme/useTheme";
import {
  getCollapsedAncestorsToExpand,
  searchPeople,
} from "../tree/searchAndLineage";
import { AncestorsView } from "./AncestorsView";
import { BrandMark } from "./BrandMark";
import { DEMO_ENGLISH_FAMILY_TREE } from "./demoFixture";
import { DemoLandingPage } from "./DemoLandingPage";
import { DemoListView } from "./DemoListView";
import { DemoPersonInspector } from "./DemoPersonInspector";
import { DemoTreeCanvas } from "./DemoTreeCanvas";
import { getFocusedBranchTree } from "./demoUtils";
import { useDemoPalette, type DemoPalette } from "./useDemoPalette";

type ViewMode = "tree" | "list" | "ancestors";
type TreeScope = "focused" | "full";
type DemoRoute = "landing" | "explore";

function isExploreHash(hash: string): boolean {
  return /^#\/?explore(?:[/?#]|$)/i.test(hash.trim());
}

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

const PALETTE_OPTIONS: { value: DemoPalette; label: string }[] = [
  { value: "forest", label: "Forest" },
  { value: "indigo", label: "Indigo" },
  { value: "terracotta", label: "Terracotta" },
];

const DEFAULT_SELECTED_ID = "676910000000000000000107"; // Leo Brooks

function formatYearMeta(
  birthYear: number | null,
  deathYear: number | null
): string {
  const b = birthYear !== null ? String(birthYear) : "Unknown";
  if (deathYear !== null) return `${b}–${deathYear}`;
  return `Born ${b}`;
}

interface DemoExplorerProps {
  palette: DemoPalette;
  onPaletteChange: (next: DemoPalette) => void;
  preference: ThemePreference;
  onPreferenceChange: (next: ThemePreference) => void;
  focusHeadingOnMount?: boolean;
}

interface DemoRouteState {
  route: DemoRoute;
  focusOnTransition: boolean;
}

export function DemoApp() {
  const { preference, setPreference } = useTheme();
  const { palette, setPalette } = useDemoPalette();
  const [routeState, setRouteState] = useState<DemoRouteState>(() => ({
    route:
      typeof window !== "undefined" && isExploreHash(window.location.hash)
        ? "explore"
        : "landing",
    focusOnTransition: false,
  }));
  const { route, focusOnTransition } = routeState;

  useEffect(() => {
    const syncRoute = () => {
      const nextRoute: DemoRoute = isExploreHash(window.location.hash)
        ? "explore"
        : "landing";
      setRouteState((prev) =>
        prev.route === nextRoute
          ? prev
          : { route: nextRoute, focusOnTransition: true }
      );
    };
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", syncRoute);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("popstate", syncRoute);
    };
  }, []);

  useEffect(() => {
    document.title =
      route === "explore"
        ? "BranchNook — Interactive Demo"
        : "BranchNook — Family Tree Workspace";
  }, [route]);

  if (route === "landing") {
    return (
      <DemoLandingPage
        palette={palette}
        onPaletteChange={setPalette}
        preference={preference}
        onPreferenceChange={setPreference}
        focusHeadingOnMount={focusOnTransition}
      />
    );
  }

  return (
    <DemoExplorer
      palette={palette}
      onPaletteChange={setPalette}
      preference={preference}
      onPreferenceChange={setPreference}
      focusHeadingOnMount={focusOnTransition}
    />
  );
}

function DemoExplorer({
  palette,
  onPaletteChange: setPalette,
  preference,
  onPreferenceChange: setPreference,
  focusHeadingOnMount = false,
}: DemoExplorerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("tree");
  const [treeScope, setTreeScope] = useState<TreeScope>("focused");
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(
    DEFAULT_SELECTED_ID
  );
  const [branchAnchorId, setBranchAnchorId] = useState<string>(
    DEFAULT_SELECTED_ID
  );
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [isCanvasExpanded, setIsCanvasExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [centerRequest, setCenterRequest] = useState<CenterRequest | null>(
    null
  );
  const [fitRequestNonce, setFitRequestNonce] = useState(0);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const centerNonceRef = useRef(0);
  const lastInitiatorRef = useRef<HTMLElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const activeMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const exploreHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const expandTreeBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeExpandedBtnRef = useRef<HTMLButtonElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const heroRowRef = useRef<HTMLDivElement | null>(null);
  const controlsBarRef = useRef<HTMLDivElement | null>(null);
  const expandedDialogRef = useRef<HTMLDivElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusHeadingOnMount) {
      exploreHeadingRef.current?.focus();
    }
  }, [focusHeadingOnMount]);

  useEffect(() => {
    if (!showMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setShowMenu(false);
        const opener = activeMenuTriggerRef.current;
        activeMenuTriggerRef.current = null;
        if (opener && opener.isConnected) {
          opener.focus();
        } else {
          menuBtnRef.current?.focus();
        }
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        menuWrapRef.current &&
        !menuWrapRef.current.contains(event.target as Node)
      ) {
        setShowMenu(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [showMenu]);

  const captureInitiator = () => {
    if (document.activeElement instanceof HTMLElement) {
      lastInitiatorRef.current = document.activeElement;
    }
  };

  const activeCanvasTree = useMemo(() => {
    if (treeScope === "focused") {
      return getFocusedBranchTree(DEMO_ENGLISH_FAMILY_TREE, branchAnchorId);
    }
    return DEMO_ENGLISH_FAMILY_TREE;
  }, [treeScope, branchAnchorId]);

  const handleSelectPerson = useCallback(
    (personId: string) => {
      captureInitiator();
      if (
        treeScope === "focused" &&
        !activeCanvasTree.people.some((p) => p.id === personId)
      ) {
        setBranchAnchorId(personId);
      }
      setSelectedPersonId(personId);
      setIsMobileExpanded(false);
    },
    [treeScope, activeCanvasTree]
  );

  const handleOpenAndCenterPerson = useCallback(
    (personId: string) => {
      captureInitiator();
      setCollapsedIds((prev) => {
        const toExpand = getCollapsedAncestorsToExpand(
          DEMO_ENGLISH_FAMILY_TREE,
          personId,
          prev
        );
        if (toExpand.length === 0) return prev;
        return prev.filter((id) => !toExpand.includes(id));
      });
      if (
        treeScope === "focused" &&
        !activeCanvasTree.people.some((p) => p.id === personId)
      ) {
        setBranchAnchorId(personId);
      }
      setViewMode("tree");
      setSelectedPersonId(personId);
      setIsMobileExpanded(false);
      centerNonceRef.current += 1;
      setCenterRequest({
        personId,
        nonce: centerNonceRef.current,
      });
    },
    [treeScope, activeCanvasTree]
  );

  const handleToggleTreeScope = useCallback(() => {
    setTreeScope((prev) => {
      const next: TreeScope = prev === "focused" ? "full" : "focused";
      if (next === "focused" && selectedPersonId) {
        setBranchAnchorId(selectedPersonId);
      }
      return next;
    });
  }, [selectedPersonId]);

  const handleViewAncestors = useCallback((personId: string) => {
    captureInitiator();
    setSelectedPersonId(personId);
    setIsMobileExpanded(false);
    setViewMode("ancestors");
  }, []);

  const handleToggleCollapse = useCallback((personId: string) => {
    setCollapsedIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  }, []);

  const handleCloseInspector = useCallback(() => {
    setSelectedPersonId(null);
    setIsMobileExpanded(false);
    const initiator = lastInitiatorRef.current;
    lastInitiatorRef.current = null;
    if (initiator && initiator.isConnected) {
      window.setTimeout(() => initiator.focus(), 0);
    }
  }, []);

  const handleOpenExpandedTree = useCallback(() => {
    setShowMenu(false);
    setIsCanvasExpanded(true);
    window.setTimeout(() => closeExpandedBtnRef.current?.focus(), 0);
  }, []);

  const handleCloseExpandedTree = useCallback(() => {
    setIsCanvasExpanded(false);
    window.setTimeout(() => expandTreeBtnRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    if (viewMode !== "tree" && isCanvasExpanded) {
      setIsCanvasExpanded(false);
    }
  }, [viewMode, isCanvasExpanded]);

  useEffect(() => {
    for (const el of [
      headerRef.current,
      heroRowRef.current,
      controlsBarRef.current,
    ]) {
      if (!el) continue;
      el.inert = isCanvasExpanded;
    }

    if (!isCanvasExpanded) return;

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const getDialogFocusable = (): HTMLElement[] => {
      const container = expandedDialogRef.current;
      if (!container) return [];
      const selector = [
        "button:not([disabled])",
        "a[href]",
        "input:not([disabled])",
        "select:not([disabled])",
        "textarea:not([disabled])",
        "[tabindex]:not([tabindex='-1'])",
      ].join(",");

      return Array.from(
        container.querySelectorAll<HTMLElement>(selector)
      ).filter((el) => {
        if (el.closest("[aria-hidden='true'], [inert], .bn-demo-inspector--empty")) {
          return false;
        }
        let cur: HTMLElement | null = el;
        while (cur && cur !== container) {
          const style = window.getComputedStyle(cur);
          if (style.display === "none" || style.visibility === "hidden") {
            return false;
          }
          cur = cur.parentElement;
        }
        return true;
      });
    };

    const handleTabTrap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const focusable = getDialogFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      const container = expandedDialogRef.current;
      const isInside = Boolean(container && active && container.contains(active));

      if (event.shiftKey) {
        if (!isInside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!isInside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      const container = expandedDialogRef.current;
      const target = event.target as HTMLElement | null;
      if (container && target && !container.contains(target)) {
        const focusable = getDialogFocusable();
        focusable[0]?.focus();
      }
    };

    document.addEventListener("keydown", handleTabTrap, true);
    document.addEventListener("focusin", handleFocusIn, true);
    return () => {
      document.removeEventListener("keydown", handleTabTrap, true);
      document.removeEventListener("focusin", handleFocusIn, true);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [isCanvasExpanded]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || showMenu) return;
      if (isCanvasExpanded) {
        if (isMobileExpanded) {
          setIsMobileExpanded(false);
        } else {
          handleCloseExpandedTree();
        }
        return;
      }
      if (selectedPersonId !== null) {
        handleCloseInspector();
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [
    showMenu,
    isCanvasExpanded,
    isMobileExpanded,
    selectedPersonId,
    handleCloseExpandedTree,
    handleCloseInspector,
  ]);

  const branchAnchorPerson =
    DEMO_ENGLISH_FAMILY_TREE.people.find((p) => p.id === branchAnchorId) ??
    null;

  const trimmedSearch = searchQuery.trim();
  const searchMatches = useMemo(() => {
    if (!trimmedSearch) return [];
    return searchPeople(DEMO_ENGLISH_FAMILY_TREE, trimmedSearch);
  }, [trimmedSearch]);

  const selectedPerson =
    selectedPersonId !== null
      ? (DEMO_ENGLISH_FAMILY_TREE.people.find(
          (p) => p.id === selectedPersonId
        ) ?? null)
      : null;

  return (
    <div className="bn-shell bn-demo-shell" data-palette={palette}>
      <header
        ref={headerRef}
        className="bn-demo-header"
        inert={isCanvasExpanded || undefined}
        aria-hidden={isCanvasExpanded || undefined}
      >
        <div className="bn-demo-header-left">
          <a
            href="#/"
            className="bn-brand bn-demo-brand-link"
            aria-label="BranchNook overview"
          >
            <BrandMark />
            <span>BranchNook</span>
          </a>

          <div
            className="bn-demo-header-badge bn-demo-desktop-only"
            role="status"
          >
            <span
              className="bn-status-dot bn-status-dot--ok"
              aria-hidden="true"
            />
            <span>Fictional family demo · Read-only</span>
          </div>
        </div>

        <div className="bn-demo-header-right">
          <div
            className="bn-demo-nav-group bn-demo-desktop-only"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              className="bn-demo-nav-btn"
              onClick={() => setViewMode("tree")}
              aria-pressed={viewMode === "tree"}
            >
              Tree
            </button>
            <button
              type="button"
              className="bn-demo-nav-btn"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
            >
              List
            </button>
            <button
              type="button"
              className="bn-demo-nav-btn"
              onClick={() => setViewMode("ancestors")}
              aria-pressed={viewMode === "ancestors"}
            >
              Ancestors
            </button>
          </div>

          <div className="bn-demo-menu-wrap" ref={menuWrapRef}>
            <button
              ref={menuBtnRef}
              type="button"
              className="bn-control-btn bn-demo-desktop-only"
              aria-expanded={showMenu}
              aria-controls="bn-demo-appearance-menu"
              onClick={() => {
                activeMenuTriggerRef.current = menuBtnRef.current;
                setShowMenu((prev) => !prev);
              }}
            >
              Appearance
            </button>

            <button
              ref={mobileMenuBtnRef}
              type="button"
              className="bn-control-btn bn-demo-mobile-only"
              aria-expanded={showMenu}
              aria-controls="bn-demo-appearance-menu"
              onClick={() => {
                activeMenuTriggerRef.current = mobileMenuBtnRef.current;
                setShowMenu((prev) => !prev);
              }}
            >
              Menu
            </button>

            {showMenu && (
              <div
                id="bn-demo-appearance-menu"
                className="bn-demo-appearance-menu"
                role="region"
                aria-label="Appearance and canvas options"
              >
                <div className="bn-demo-appearance-group">
                  <span className="bn-demo-appearance-label">Palette</span>
                  <div
                    className="bn-demo-appearance-row"
                    role="group"
                    aria-label="Color palette"
                  >
                    {PALETTE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="bn-demo-pill-btn"
                        aria-pressed={palette === opt.value}
                        onClick={() => setPalette(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bn-demo-appearance-group">
                  <span className="bn-demo-appearance-label">Mode</span>
                  <div
                    className="bn-demo-appearance-row"
                    role="group"
                    aria-label="Theme preference"
                  >
                    {THEME_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="bn-demo-pill-btn"
                        aria-pressed={preference === opt.value}
                        onClick={() => setPreference(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bn-demo-appearance-group">
                  <span className="bn-demo-appearance-label">
                    Canvas options
                  </span>
                  <div className="bn-demo-appearance-row">
                    <button
                      type="button"
                      className="bn-demo-pill-btn"
                      aria-pressed={showMiniMap}
                      onClick={() => setShowMiniMap((prev) => !prev)}
                    >
                      {showMiniMap ? "Hide mini-map" : "Show mini-map"}
                    </button>
                  </div>
                </div>

                <div className="bn-demo-appearance-group bn-demo-mobile-only">
                  <span className="bn-demo-appearance-label">Source</span>
                  <a
                    className="bn-control-btn bn-demo-link"
                    href="https://github.com/afsify/branchnook"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    GitHub repository
                  </a>
                </div>
              </div>
            )}
          </div>

          <a
            className="bn-control-btn bn-demo-link bn-demo-desktop-only"
            href="https://github.com/afsify/branchnook"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
        </div>
      </header>

      <main className="bn-demo-workspace">
        {/* Top full-width row: intro above the 2-column (main + aligned inspector) split */}
        <div
          ref={heroRowRef}
          className={`bn-demo-hero-row ${viewMode === "tree" ? "bn-demo-hero-row--tree" : ""}`}
          inert={isCanvasExpanded || undefined}
          aria-hidden={isCanvasExpanded || undefined}
        >
          <div className="bn-demo-mobile-badges bn-demo-mobile-only" role="status">
            <span className="bn-demo-header-badge">
              <span
                className="bn-status-dot bn-status-dot--ok"
                aria-hidden="true"
              />
              <span>Fictional demo · Read-only</span>
            </span>
          </div>

          <h1
            ref={exploreHeadingRef}
            tabIndex={-1}
            className="bn-demo-hero-title"
          >
            {viewMode === "ancestors"
              ? "Trace your roots"
              : "Explore your family tree"}
          </h1>
          <p className="bn-demo-hero-sub">
            {viewMode === "ancestors" ? (
              <>
                <span className="bn-demo-desktop-only">
                  Follow both recorded parent branches across generations.
                </span>
                <span className="bn-demo-mobile-only">
                  Follow recorded parent lines.
                </span>
              </>
            ) : (
              <>
                <span className="bn-demo-desktop-only">
                  See generations at a glance, follow connections, and select any
                  person.
                </span>
                <span className="bn-demo-mobile-only">
                  Tap a person to inspect connections.
                </span>
              </>
            )}
          </p>

          <div
            className="bn-demo-mobile-views bn-demo-mobile-only"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              className="bn-demo-tab-btn"
              onClick={() => setViewMode("tree")}
              aria-pressed={viewMode === "tree"}
            >
              Tree
            </button>
            <button
              type="button"
              className="bn-demo-tab-btn"
              onClick={() => setViewMode("list")}
              aria-pressed={viewMode === "list"}
            >
              List
            </button>
            <button
              type="button"
              className="bn-demo-tab-btn"
              onClick={() => setViewMode("ancestors")}
              aria-pressed={viewMode === "ancestors"}
            >
              Ancestors
            </button>
          </div>
        </div>

        {/* Search toolbar */}
        <div
          ref={controlsBarRef}
          className={`bn-demo-controls-bar ${viewMode === "tree" ? "bn-demo-controls-bar--tree" : ""}`}
          inert={isCanvasExpanded || undefined}
          aria-hidden={isCanvasExpanded || undefined}
        >
            <div className="bn-demo-search-wrap">
              <label htmlFor="bn-demo-search" className="bn-sr-only">
                Search people by name
              </label>
              <div className="bn-search-input-row">
                <input
                  id="bn-demo-search"
                  type="search"
                  className="bn-search-input"
                  placeholder="Search names (e.g., Leo Brooks)"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="bn-control-btn bn-search-clear"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery("")}
                  >
                    Clear
                  </button>
                )}
              </div>

              {trimmedSearch && viewMode !== "list" && (
                <div
                  className="bn-search-results"
                  role="region"
                  aria-label="Search results"
                  aria-live="polite"
                >
                  {searchMatches.length === 0 ? (
                    <p className="bn-search-empty">
                      No matching people found for “{trimmedSearch}”.
                    </p>
                  ) : (
                    <ul className="bn-search-list">
                      {searchMatches.map((person) => (
                        <li key={person.id}>
                          <button
                            type="button"
                            className="bn-search-result-btn"
                            onClick={() => {
                              setSearchQuery("");
                              if (viewMode === "ancestors") {
                                handleSelectPerson(person.id);
                              } else {
                                handleOpenAndCenterPerson(person.id);
                              }
                            }}
                          >
                            <span className="bn-search-result-name">
                              {person.displayName}
                            </span>
                            <span className="bn-search-result-meta">
                              {formatYearMeta(
                                person.birthYear,
                                person.deathYear
                              )}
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

            <div className="bn-demo-controls-right bn-demo-desktop-only">
              <span className="bn-demo-pill-badge">3 generations</span>

              {viewMode === "tree" && (
                <>
                  <button
                    type="button"
                    className="bn-control-btn"
                    aria-pressed={treeScope === "focused"}
                    onClick={handleToggleTreeScope}
                  >
                    {treeScope === "focused" ? "Focused branch" : "Full tree"}
                  </button>

                  <button
                    type="button"
                    className="bn-control-btn bn-control-btn--accent"
                    onClick={() => setFitRequestNonce((n) => n + 1)}
                  >
                    Fit to view
                  </button>
                </>
              )}
            </div>
          </div>

        {viewMode === "tree" ? (
          <div
            ref={expandedDialogRef}
            className={`bn-demo-stage-and-inspector ${
              isCanvasExpanded ? "bn-demo-stage-and-inspector--active" : ""
            }`}
            role={isCanvasExpanded ? "dialog" : undefined}
            aria-modal={isCanvasExpanded ? true : undefined}
            aria-label={
              isCanvasExpanded
                ? "Expanded interactive family tree and person details"
                : undefined
            }
          >
            <section
              className={`bn-demo-surface-card bn-demo-tree-stage ${
                isCanvasExpanded ? "bn-demo-tree-stage--expanded" : ""
              } ${
                isCanvasExpanded && selectedPerson !== null
                  ? "bn-demo-tree-stage--expanded-with-inspector"
                  : ""
              }`}
              aria-label={
                isCanvasExpanded
                  ? "Expanded interactive family tree"
                  : "Interactive family tree"
              }
            >
              <div className="bn-demo-tree-stage-head">
                <div>
                  <p className="bn-demo-eyebrow">Carter–Brooks family</p>
                  <h2 className="bn-demo-stage-title">
                    {treeScope === "focused" && branchAnchorPerson
                      ? `${branchAnchorPerson.displayName}’s branch`
                      : "Full fictional family"}
                  </h2>
                </div>

                <div className="bn-demo-stage-right">
                  <button
                    type="button"
                    className={`bn-demo-scope-chip ${
                      isCanvasExpanded ? "" : "bn-demo-mobile-only"
                    }`}
                    aria-pressed={treeScope === "focused"}
                    onClick={handleToggleTreeScope}
                  >
                    {treeScope === "focused" ? "Focused branch" : "Full tree"}
                  </button>

                  {isCanvasExpanded ? (
                    <button
                      ref={closeExpandedBtnRef}
                      type="button"
                      className="bn-demo-scope-chip bn-demo-close-expanded-btn"
                      aria-label="Close expanded tree"
                      onClick={handleCloseExpandedTree}
                    >
                      Close
                    </button>
                  ) : (
                    <button
                      ref={expandTreeBtnRef}
                      type="button"
                      className="bn-demo-scope-chip bn-demo-expand-btn bn-demo-mobile-only"
                      aria-expanded={false}
                      onClick={handleOpenExpandedTree}
                    >
                      Expand tree
                    </button>
                  )}

                  <div
                    className="bn-demo-legend bn-demo-desktop-only"
                    aria-label="Life status legend"
                  >
                    <span className="bn-life-badge bn-life-badge--living">
                      Living
                    </span>
                    <span className="bn-life-badge bn-life-badge--deceased">
                      Deceased
                    </span>
                  </div>
                </div>
              </div>

              <DemoTreeCanvas
                tree={activeCanvasTree}
                selectedPersonId={selectedPersonId}
                collapsedIds={collapsedIds}
                centerRequest={centerRequest}
                fitRequestNonce={fitRequestNonce}
                showMiniMap={showMiniMap}
                onSelectPerson={handleSelectPerson}
                onToggleCollapse={handleToggleCollapse}
              />
            </section>

            {/* Right / bottom inspector inside the same active dialog container */}
            <DemoPersonInspector
              person={selectedPerson}
              tree={DEMO_ENGLISH_FAMILY_TREE}
              isMobileExpanded={isMobileExpanded}
              onToggleMobileExpand={() => setIsMobileExpanded((prev) => !prev)}
              onSelectPerson={handleSelectPerson}
              onViewAncestors={handleViewAncestors}
              onClose={handleCloseInspector}
            />
          </div>
        ) : viewMode === "list" ? (
          <>
            <div className="bn-demo-main-content">
              <DemoListView
                tree={DEMO_ENGLISH_FAMILY_TREE}
                searchQuery={searchQuery}
                selectedPersonId={selectedPersonId}
                onSelectPerson={handleSelectPerson}
                onOpenInTree={handleOpenAndCenterPerson}
                onClearSearch={() => setSearchQuery("")}
              />
            </div>
            <DemoPersonInspector
              person={selectedPerson}
              tree={DEMO_ENGLISH_FAMILY_TREE}
              isMobileExpanded={isMobileExpanded}
              onToggleMobileExpand={() => setIsMobileExpanded((prev) => !prev)}
              onSelectPerson={handleSelectPerson}
              onViewAncestors={handleViewAncestors}
              onClose={handleCloseInspector}
            />
          </>
        ) : (
          <>
            <div className="bn-demo-main-content">
              <AncestorsView
                tree={DEMO_ENGLISH_FAMILY_TREE}
                selectedPersonId={selectedPersonId}
                onSelectPerson={handleSelectPerson}
                onOpenInTree={handleOpenAndCenterPerson}
              />
            </div>
            <DemoPersonInspector
              person={selectedPerson}
              tree={DEMO_ENGLISH_FAMILY_TREE}
              isMobileExpanded={isMobileExpanded}
              onToggleMobileExpand={() => setIsMobileExpanded((prev) => !prev)}
              onSelectPerson={handleSelectPerson}
              onViewAncestors={handleViewAncestors}
              onClose={handleCloseInspector}
            />
          </>
        )}
      </main>
    </div>
  );
}
