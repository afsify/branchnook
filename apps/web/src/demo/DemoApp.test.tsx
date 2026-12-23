import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoApp } from "./DemoApp";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.demoPalette;
});

describe("DemoApp v2", () => {
  it("supports Focused branch/Full tree toggle, preserves selection across Tree/List/Ancestors, English & Malayalam search, View ancestors, and Appearance", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<DemoApp />);

    expect(
      screen.getAllByText("Fictional family demo · Read-only").length
    ).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/afsify/branchnook"
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    // Wait for focused branch cards (Aarav's branch includes രാഘവൻ നായർ, excludes Noah Nair until Full tree)
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for രാഘവൻ നായർ" })
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "View details for Noah Nair" })
    ).toBeNull();

    // Switch to Full tree -> Noah Nair becomes visible
    fireEvent.click(screen.getAllByRole("button", { name: "Focused branch" })[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for Noah Nair" })
      ).toBeInTheDocument();
    });

    // Search Malayalam name (അരുൺ രാഘവൻ)
    const searchInput = screen.getByPlaceholderText(
      "Search people · English / Malayalam"
    );
    fireEvent.change(searchInput, { target: { value: "അരുൺ" } });
    const resultsRegion = screen.getByRole("region", {
      name: "Search results",
    });
    fireEvent.click(
      within(resultsRegion).getByRole("button", { name: /അരുൺ രാഘവൻ/i })
    );
    expect(
      screen.getByRole("region", { name: /അരുൺ രാഘവൻ/i })
    ).toBeInTheDocument();

    // Click "View ancestors" -> opens Ancestors view with അരുൺ രാഘവൻ selected
    fireEvent.click(screen.getByRole("button", { name: /View ancestors/i }));
    const ancestorsSection = screen.getByRole("region", {
      name: "Ancestors view",
    });
    expect(
      within(ancestorsSection).getByRole("heading", {
        name: "അരുൺ രാഘവൻ",
      })
    ).toBeInTheDocument();

    // Switch to List View -> selection preserved
    const viewGroup = screen.getAllByRole("group", { name: "View mode" })[0]!;
    fireEvent.click(within(viewGroup).getByRole("button", { name: "List" }));
    const listSection = screen.getByRole("region", {
      name: "Family tree list view",
    });
    expect(within(listSection).getByText("Selected")).toBeInTheDocument();

    // Switch back to Ancestors and click "Open in tree"
    fireEvent.click(
      within(viewGroup).getByRole("button", { name: "Ancestors" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Open in tree" }));
    expect(
      screen.queryByRole("region", { name: "Ancestors view" })
    ).toBeNull();

    // Switch Appearance palette, mode, and canvas mini-map option
    fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
    fireEvent.click(screen.getByRole("button", { name: "Terracotta" }));
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    fireEvent.click(screen.getByRole("button", { name: "Show mini-map" }));
    expect(document.documentElement.dataset.demoPalette).toBe("terracotta");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("tapping collapse toggles branch without selecting the collapsed card", async () => {
    render(<DemoApp />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Collapse branch for അരുൺ രാഘവൻ" })
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("region", { name: /Aarav Arun/i })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Collapse branch for അരുൺ രാഘവൻ" })
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Expand branch for അരുൺ രാഘവൻ" })
      ).toBeInTheDocument();
    });
    // Inspector remains on Aarav Arun rather than accidentally selecting അരുൺ രാഘവൻ
    expect(
      screen.getByRole("region", { name: /Aarav Arun/i })
    ).toBeInTheDocument();
  });

  it("opens viewport-filling Expand tree dialog, makes background inert, wraps Tab/Shift+Tab with and without inspector, and restores focus on close and Escape", async () => {
    render(<DemoApp />);

    const expandBtn = screen.getByRole("button", { name: "Expand tree" });
    expandBtn.focus();
    fireEvent.click(expandBtn);

    const dialog = screen.getByRole("dialog", {
      name: "Expanded interactive family tree and person details",
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.body.style.overflow).toBe("hidden");

    const banner = document.querySelector("header.bn-demo-header");
    const searchInput = screen.getByPlaceholderText(
      "Search people · English / Malayalam"
    );
    expect(banner).toHaveAttribute("aria-hidden", "true");
    expect(banner).toHaveAttribute("inert");
    expect(searchInput.closest(".bn-demo-controls-bar")).toHaveAttribute(
      "aria-hidden",
      "true"
    );

    // Wait for tree nodes inside dialog
    await waitFor(() => {
      expect(
        within(dialog).getByRole("button", { name: "View details for Aarav Arun" })
      ).toBeInTheDocument();
    });

    // Backward Shift+Tab from first control wraps inside dialog (to last control in inspector) rather than escaping to background controls
    const scopeBtn = within(dialog).getByRole("button", {
      name: "Focused branch",
    });
    const viewAncestorsBtn = within(dialog).getByRole("button", {
      name: /View ancestors/i,
    });
    scopeBtn.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(banner?.contains(document.activeElement)).toBe(false);
    expect(document.activeElement).toBe(viewAncestorsBtn);

    // Forward Tab from last control in dialog (with inspector open) wraps back to first control
    viewAncestorsBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(scopeBtn);

    // Close the person details inside expanded view -> Shift+Tab & Tab still wrap inside dialog
    const inspectorCloseBtn = within(dialog).getByRole("button", {
      name: "Close profile for Aarav Arun",
    });
    fireEvent.click(inspectorCloseBtn);
    scopeBtn.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    const fitBtn = within(dialog).getByRole("button", {
      name: "Fit tree to view",
    });
    expect(document.activeElement).toBe(fitBtn);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(scopeBtn);

    // Close via Escape restores focus to Expand tree, clears inert/aria-hidden, and unlocks scroll
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", {
        name: "Expanded interactive family tree and person details",
      })
    ).toBeNull();
    expect(banner).not.toHaveAttribute("aria-hidden");
    expect(document.body.style.overflow).toBe("");
    await waitFor(() => {
      expect(document.activeElement).toBe(expandBtn);
    });
  });
});
