import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { AncestorsView } from "./AncestorsView";

afterEach(() => {
  cleanup();
});

describe("AncestorsView", () => {
  it("labels lanes by recorded parent, keeps both grandparents in Arun's line, and shows Not recorded in Meera's line", () => {
    const onSelect = vi.fn();
    const onOpenInTree = vi.fn();

    render(
      <AncestorsView
        tree={DEMO_FAMILY_TREE}
        selectedPersonId="676910000000000000000107"
        onSelectPerson={onSelect}
        onOpenInTree={onOpenInTree}
      />
    );

    expect(screen.getByText("Selected person")).toBeInTheDocument();
    expect(screen.getByText("2 recorded branches")).toBeInTheDocument();

    const arunLine = screen.getByRole("region", {
      name: "അരുൺ രാഘവൻ’s line",
    });
    expect(within(arunLine).getByText("രാഘവൻ നായർ")).toBeInTheDocument();
    expect(within(arunLine).getByText("Lakshmi Menon")).toBeInTheDocument();

    const meeraLine = screen.getByRole("region", {
      name: "Meera Thomas’s line",
    });
    expect(within(meeraLine).getByText("Meera Thomas")).toBeInTheDocument();
    expect(within(meeraLine).getByText("Not recorded")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open in tree" }));
    expect(onOpenInTree).toHaveBeenCalledWith("676910000000000000000107");
  });

  it("handles a single-parent person without inventing a second lane", () => {
    render(
      <AncestorsView
        tree={DEMO_FAMILY_TREE}
        selectedPersonId="676910000000000000000109"
        onSelectPerson={vi.fn()}
        onOpenInTree={vi.fn()}
      />
    );

    expect(screen.getByText("1 recorded branch")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Priya Nair’s line" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Meera Thomas’s line" })
    ).toBeNull();
  });
});
