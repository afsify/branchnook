import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_ENGLISH_FAMILY_TREE } from "./demoFixture";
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
        tree={DEMO_ENGLISH_FAMILY_TREE}
        selectedPersonId="676910000000000000000107"
        onSelectPerson={onSelect}
        onOpenInTree={onOpenInTree}
      />
    );

    expect(screen.getByText("Selected person")).toBeInTheDocument();
    expect(screen.getByText("2 recorded branches")).toBeInTheDocument();

    const danielLine = screen.getByRole("region", {
      name: "Daniel Brooks’s line",
    });
    expect(within(danielLine).getByText("Arthur Brooks")).toBeInTheDocument();
    expect(within(danielLine).getByText("Clara Carter")).toBeInTheDocument();

    const hannahLine = screen.getByRole("region", {
      name: "Hannah Reed’s line",
    });
    expect(within(hannahLine).getByText("Hannah Reed")).toBeInTheDocument();
    expect(within(hannahLine).getByText("Not recorded")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open in tree" }));
    expect(onOpenInTree).toHaveBeenCalledWith("676910000000000000000107");
  });

  it("handles a single-parent person without inventing a second lane", () => {
    render(
      <AncestorsView
        tree={DEMO_ENGLISH_FAMILY_TREE}
        selectedPersonId="676910000000000000000109"
        onSelectPerson={vi.fn()}
        onOpenInTree={vi.fn()}
      />
    );

    expect(screen.getByText("1 recorded branch")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Grace Brooks’s line" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Hannah Reed’s line" })
    ).toBeNull();
  });
});
