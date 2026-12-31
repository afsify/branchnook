import { useEffect, useRef, useState } from "react";
import type { ThemePreference } from "../theme/useTheme";
import { BrandMark } from "./BrandMark";
import type { DemoPalette } from "./useDemoPalette";

interface DemoLandingPageProps {
  palette: DemoPalette;
  onPaletteChange: (next: DemoPalette) => void;
  preference: ThemePreference;
  onPreferenceChange: (next: ThemePreference) => void;
  focusHeadingOnMount?: boolean;
}

const PALETTE_OPTIONS: { value: DemoPalette; label: string }[] = [
  { value: "forest", label: "Forest" },
  { value: "indigo", label: "Indigo" },
  { value: "terracotta", label: "Terracotta" },
];

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export function DemoLandingPage({
  palette,
  onPaletteChange,
  preference,
  onPreferenceChange,
  focusHeadingOnMount = false,
}: DemoLandingPageProps) {
  const [showMenu, setShowMenu] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (focusHeadingOnMount) {
      headingRef.current?.focus();
    }
  }, [focusHeadingOnMount]);

  useEffect(() => {
    if (!showMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setShowMenu(false);
        menuBtnRef.current?.focus();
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

  return (
    <div className="bn-shell bn-demo-shell" data-palette={palette}>
      <header className="bn-demo-header">
        <div className="bn-demo-header-left">
          <div className="bn-brand">
            <BrandMark />
            <span>BranchNook</span>
          </div>

          <div
            className="bn-demo-header-badge bn-demo-desktop-only"
            role="status"
          >
            <span
              className="bn-status-dot bn-status-dot--ok"
              aria-hidden="true"
            />
            <span>Public overview · Fictional demo</span>
          </div>
        </div>

        <div className="bn-demo-header-right">
          <div className="bn-demo-menu-wrap" ref={menuWrapRef}>
            <button
              ref={menuBtnRef}
              type="button"
              className="bn-control-btn"
              aria-expanded={showMenu}
              aria-controls="bn-demo-landing-appearance"
              onClick={() => setShowMenu((prev) => !prev)}
            >
              Appearance
            </button>

            {showMenu && (
              <div
                id="bn-demo-landing-appearance"
                className="bn-demo-appearance-menu"
                role="region"
                aria-label="Appearance options"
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
                        onClick={() => onPaletteChange(opt.value)}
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
                        onClick={() => onPreferenceChange(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="bn-demo-landing-main">
        <section
          className="bn-demo-surface-card bn-demo-landing-hero"
          aria-labelledby="bn-demo-landing-title"
        >
          <div className="bn-demo-landing-copy">
            <span className="bn-demo-header-badge" role="status">
              <span
                className="bn-status-dot bn-status-dot--ok"
                aria-hidden="true"
              />
              <span>Read-only demo · Fictional data</span>
            </span>

            <h1
              id="bn-demo-landing-title"
              ref={headingRef}
              tabIndex={-1}
              className="bn-demo-landing-title"
            >
              BranchNook
            </h1>

            <p className="bn-demo-landing-tagline">
              BranchNook is a private family tree workspace for mapping
              multi-generation relationships cleanly across desktop and mobile.
            </p>

            <div className="bn-demo-landing-actions">
              <a
                href="#/explore"
                className="bn-control-btn bn-control-btn--accent bn-demo-cta-primary"
              >
                Explore demo
              </a>
              <a
                href="https://github.com/afsify/branchnook"
                target="_blank"
                rel="noopener noreferrer"
                className="bn-demo-secondary-link"
              >
                View source
              </a>
            </div>

            <div
              className="bn-demo-landing-notice"
              role="note"
              aria-label="Demo scope notice"
            >
              <strong>Read-only sample preview:</strong> This interactive demo
              uses fictional Carter–Brooks family records locally in your browser
              with no account required or edits saved, separate from the private
              authenticated Family Space app.
            </div>
          </div>

          <div
            className="bn-demo-landing-preview bn-demo-desktop-only"
            aria-label="Included demo views"
          >
            <p className="bn-demo-eyebrow">What you can explore</p>
            <ul className="bn-demo-landing-highlights">
              <li className="bn-demo-landing-highlight">
                <span className="bn-demo-landing-highlight-title">
                  Interactive tree canvas
                </span>
                <span className="bn-demo-landing-highlight-text">
                  Zoom, pan, collapse branches, or switch between Focused branch
                  and the Full tree with mobile Expand tree.
                </span>
              </li>
              <li className="bn-demo-landing-highlight">
                <span className="bn-demo-landing-highlight-title">
                  Generation list directory
                </span>
                <span className="bn-demo-landing-highlight-text">
                  Scan every recorded person by generation, search by name, and
                  jump straight to any card on the tree.
                </span>
              </li>
              <li className="bn-demo-landing-highlight">
                <span className="bn-demo-landing-highlight-title">
                  Recorded ancestor lines
                </span>
                <span className="bn-demo-landing-highlight-text">
                  Inspect recorded parent branches side by side with missing
                  generations marked honestly as Not recorded.
                </span>
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
