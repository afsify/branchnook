import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoApp } from "./DemoApp";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("DemoApp", () => {
  it("renders read-only demo banner, GitHub link, makes zero API calls, and supports tree/list, search, details, and theme", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<DemoApp />);

    expect(
      screen.getByText("Interactive demo · Fictional data · Read-only")
    ).toBeInTheDocument();

    const ghLink = screen.getByRole("link", { name: "GitHub" });
    expect(ghLink).toHaveAttribute(
      "href",
      "https://github.com/afsify/branchnook"
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    // Open person details (read-only: no Edit/Archive buttons)
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for രാഘവൻ നായർ" })
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByRole("button", { name: "View details for രാഘവൻ നായർ" })
    );
    expect(
      screen.getByRole("region", { name: "രാഘവൻ നായർ" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Archive person" })).toBeNull();

    // Search Malayalam name
    const searchInput = screen.getByPlaceholderText(
      "Search name (Latin or മലയാളം)..."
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

    // Switch to List View and back via Open on tree
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(
      screen.getByRole("region", { name: "Family tree list view" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Open on tree" })[0]!);
    expect(
      screen.queryByRole("region", { name: "Family tree list view" })
    ).not.toBeInTheDocument();

    // Switch theme
    const darkBtn = screen.getByRole("button", { name: "Dark" });
    fireEvent.click(darkBtn);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
