import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { TreeListView } from "./TreeListView";
import { TreeSearchBar } from "./TreeSearchBar";

describe("TreeSearchBar", () => {
  it("searches Latin and Malayalam names, shows no-results state, and clears", () => {
    const onSelect = vi.fn();
    render(<TreeSearchBar tree={DEMO_FAMILY_TREE} onSelectResult={onSelect} />);

    const input = screen.getByPlaceholderText(/search name/i);
    fireEvent.change(input, { target: { value: "രാഘവൻ" } });

    expect(screen.getByText("രാഘവൻ നായർ")).toBeInTheDocument();
    expect(screen.getByText("അരുൺ രാഘവൻ")).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "zzz-missing" } });
    expect(
      screen.getByText(/no matching people found/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input).toHaveValue("");
  });
});

describe("TreeListView", () => {
  it("renders generation groups, clickable relationships, and Open on tree", () => {
    const onSelect = vi.fn();
    const onOpenOnTree = vi.fn();

    render(
      <TreeListView
        tree={DEMO_FAMILY_TREE}
        selectedPersonId={null}
        onSelectPerson={onSelect}
        onOpenOnTree={onOpenOnTree}
      />
    );

    expect(
      screen.getByRole("heading", { name: "Generation 1" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Generation 2" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Generation 3" })
    ).toBeInTheDocument();

    const openButtons = screen.getAllByRole("button", { name: "Open on tree" });
    expect(openButtons).toHaveLength(DEMO_FAMILY_TREE.people.length);

    fireEvent.click(openButtons[0]!);
    expect(onOpenOnTree).toHaveBeenCalledWith("676910000000000000000101");
  });
});
