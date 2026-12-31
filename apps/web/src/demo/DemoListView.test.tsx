import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_ENGLISH_FAMILY_TREE } from "./demoFixture";
import { DemoListView } from "./DemoListView";

afterEach(() => {
  cleanup();
});

describe("DemoListView", () => {
  it("renders selected state, empty state, and no-results state cleanly", () => {
    const onSelect = vi.fn();
    const onOpenInTree = vi.fn();
    const onClearSearch = vi.fn();

    const { rerender } = render(
      <DemoListView
        tree={DEMO_ENGLISH_FAMILY_TREE}
        searchQuery=""
        selectedPersonId="676910000000000000000107"
        onSelectPerson={onSelect}
        onOpenInTree={onOpenInTree}
        onClearSearch={onClearSearch}
      />
    );

    expect(screen.getByText("Selected")).toBeInTheDocument();

    // No-results state
    rerender(
      <DemoListView
        tree={DEMO_ENGLISH_FAMILY_TREE}
        searchQuery="zzzz-not-found"
        selectedPersonId="676910000000000000000107"
        onSelectPerson={onSelect}
        onOpenInTree={onOpenInTree}
        onClearSearch={onClearSearch}
      />
    );
    expect(
      screen.getByText(/No matching people found for “zzzz-not-found”/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);

    // Empty tree state
    rerender(
      <DemoListView
        tree={{ people: [], relationships: [] }}
        searchQuery=""
        selectedPersonId={null}
        onSelectPerson={onSelect}
        onOpenInTree={onOpenInTree}
        onClearSearch={onClearSearch}
      />
    );
    expect(
      screen.getByText("No people in this family tree")
    ).toBeInTheDocument();
  });
});
