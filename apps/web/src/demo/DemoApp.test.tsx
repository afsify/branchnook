import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { setElkLoaderForTests } from "../tree/layoutTree";
import { installDeterministicElkForTests } from "../tree/testElkLoader";
import { DEMO_ENGLISH_FAMILY_TREE } from "./demoFixture";
import { DemoApp } from "./DemoApp";

beforeEach(() => {
  installDeterministicElkForTests();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setElkLoaderForTests(null);
  window.localStorage.clear();
  window.location.hash = "";
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.demoPalette;
});

describe("DemoApp v2", () => {
  it("preserves exact IDs, dates, places, life statuses, and relationships in the English-script demo fixture", () => {
    expect(DEMO_ENGLISH_FAMILY_TREE.relationships).toEqual(
      DEMO_FAMILY_TREE.relationships
    );
    expect(DEMO_ENGLISH_FAMILY_TREE.people.length).toBe(
      DEMO_FAMILY_TREE.people.length
    );
    for (let i = 0; i < DEMO_ENGLISH_FAMILY_TREE.people.length; i += 1) {
      const demoPerson = DEMO_ENGLISH_FAMILY_TREE.people[i]!;
      const sharedPerson = DEMO_FAMILY_TREE.people[i]!;
      expect(demoPerson.id).toBe(sharedPerson.id);
      expect(demoPerson.birthYear).toBe(sharedPerson.birthYear);
      expect(demoPerson.deathYear).toBe(sharedPerson.deathYear);
      expect(demoPerson.lifeStatus).toBe(sharedPerson.lifeStatus);
      expect(demoPerson.place).toBe(sharedPerson.place);
      expect(demoPerson.displayName).toMatch(/^[A-Za-z ]+$/);
    }
  });

  it("renders public landing page at default route with Explore demo CTA, single View source link, no auth buttons, and supports hash Back navigation", async () => {
    // Direct initial load does NOT steal focus from document.body
    window.location.hash = "";
    render(<DemoApp />);

    const landingHeading = screen.getByRole("heading", { name: "BranchNook" });
    expect(landingHeading).toBeInTheDocument();
    expect(landingHeading).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(document.body);
    expect(
      screen.getByRole("link", { name: "Explore demo" })
    ).toHaveAttribute("href", "#/explore");
    const sourceLinks = screen.getAllByRole("link", { name: "View source" });
    expect(sourceLinks).toHaveLength(1);
    expect(sourceLinks[0]).toHaveAttribute(
      "href",
      "https://github.com/afsify/branchnook"
    );
    expect(
      screen.getByRole("note", { name: "Demo scope notice" })
    ).toHaveTextContent(/Carter–Brooks/i);
    expect(screen.queryByRole("button", { name: /log ?in|sign ?in|sign ?up/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /log ?in|sign ?in|sign ?up/i })).toBeNull();

    // Navigating to Explore moves focus to the Explorer destination heading
    window.location.hash = "#/explore";
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() => {
      expect(
        screen.getByRole("region", { name: "Interactive family tree" })
      ).toBeInTheDocument();
    });
    const exploreHeading = screen.getByRole("heading", {
      name: "Explore your family tree",
    });
    expect(exploreHeading).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(exploreHeading);

    // Browser Back returns focus cleanly to the Landing destination heading
    window.location.hash = "";
    fireEvent(window, new HashChangeEvent("hashchange"));
    const returnedHeading = screen.getByRole("heading", { name: "BranchNook" });
    expect(returnedHeading).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(returnedHeading);
  });

  it("does not steal focus on direct load to #/explore and returns Escape focus to the actual Appearance or Menu opener", async () => {
    window.location.hash = "#/explore";
    render(<DemoApp />);

    const exploreHeading = screen.getByRole("heading", {
      name: "Explore your family tree",
    });
    expect(exploreHeading).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(document.body);

    // Opening via desktop Appearance returns Escape focus to desktop Appearance without trapping Tab
    const appearanceBtn = screen.getByRole("button", { name: "Appearance" });
    fireEvent.click(appearanceBtn);
    const forestBtn = screen.getByRole("button", { name: "Forest" });
    forestBtn.focus();
    const tabEvent = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    forestBtn.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(false);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(appearanceBtn).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(appearanceBtn);

    // Opening via mobile Menu returns Escape focus to the Menu button itself
    const mobileMenuBtn = screen.getByRole("button", { name: "Menu" });
    fireEvent.click(mobileMenuBtn);
    const darkBtn = screen.getByRole("button", { name: "Dark" });
    darkBtn.focus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(mobileMenuBtn).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(mobileMenuBtn);
  });

  it("supports Focused branch/Full tree toggle, preserves selection across Tree/List/Ancestors, English search, View ancestors, and Appearance", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    window.location.hash = "#/explore";

    render(<DemoApp />);

    expect(
      screen.getAllByText("Fictional family demo · Read-only").length
    ).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "GitHub" })).toHaveAttribute(
      "href",
      "https://github.com/afsify/branchnook"
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    // Wait for focused branch cards (Leo Brooks's branch includes Arthur Brooks, excludes Owen Brooks until Full tree)
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for Arthur Brooks" })
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "View details for Owen Brooks" })
    ).toBeNull();

    // Switch to Full tree -> Owen Brooks becomes visible
    fireEvent.click(screen.getAllByRole("button", { name: "Focused branch" })[0]!);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for Owen Brooks" })
      ).toBeInTheDocument();
    });

    // Search English name (Daniel Brooks)
    const searchInput = screen.getByPlaceholderText(
      "Search names (e.g., Leo Brooks)"
    );
    fireEvent.change(searchInput, { target: { value: "Daniel Brooks" } });
    const resultsRegion = screen.getByRole("region", {
      name: "Search results",
    });
    fireEvent.click(
      within(resultsRegion).getByRole("button", { name: /Daniel Brooks/i })
    );
    expect(
      screen.getByRole("region", { name: /Daniel Brooks/i })
    ).toBeInTheDocument();

    // Click "View ancestors" -> opens Ancestors view with Daniel Brooks selected
    fireEvent.click(screen.getByRole("button", { name: /View ancestors/i }));
    const ancestorsSection = screen.getByRole("region", {
      name: "Ancestors view",
    });
    expect(
      within(ancestorsSection).getByRole("heading", {
        name: "Daniel Brooks",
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
    window.location.hash = "#/explore";
    render(<DemoApp />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Collapse branch for Daniel Brooks" })
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("region", { name: /Leo Brooks/i })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Collapse branch for Daniel Brooks" })
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Expand branch for Daniel Brooks" })
      ).toBeInTheDocument();
    });
    // Inspector remains on Leo Brooks rather than accidentally selecting Daniel Brooks
    expect(
      screen.getByRole("region", { name: /Leo Brooks/i })
    ).toBeInTheDocument();
  });

  it("opens viewport-filling Expand tree dialog, makes background inert, wraps Tab/Shift+Tab with and without inspector, and restores focus on close and Escape", async () => {
    window.location.hash = "#/explore";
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
      "Search names (e.g., Leo Brooks)"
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
        within(dialog).getByRole("button", { name: "View details for Leo Brooks" })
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
      name: "Close profile for Leo Brooks",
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
