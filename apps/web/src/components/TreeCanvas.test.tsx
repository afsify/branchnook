import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { PersonDetailsPanel } from "./PersonDetailsPanel";
import { TreeCanvas } from "./TreeCanvas";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";

function TreeWorkspaceHarness() {
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const selectedPerson =
    selectedPersonId !== null
      ? (DEMO_FAMILY_TREE.people.find((p) => p.id === selectedPersonId) ?? null)
      : null;

  return (
    <>
      <TreeCanvas
        tree={DEMO_FAMILY_TREE}
        selectedPersonId={selectedPersonId}
        collapsedIds={collapsedIds}
        centerRequest={null}
        onSelectPerson={setSelectedPersonId}
        onToggleCollapse={(id) =>
          setCollapsedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
      />
      <PersonDetailsPanel
        person={selectedPerson}
        tree={DEMO_FAMILY_TREE}
        onClose={() => setSelectedPersonId(null)}
      />
    </>
  );
}

describe("TreeCanvas & PersonDetailsPanel", () => {
  it("renders controls, Malayalam/Latin person cards, details panel with unknown years, and mini-map toggle", async () => {
    render(<TreeWorkspaceHarness />);

    expect(screen.getByRole("button", { name: "Zoom in" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Zoom out" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Fit tree" })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "View details for Lakshmi Menon",
        })
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("button", {
        name: "View details for രാഘവൻ നായർ",
      })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "View details for Lakshmi Menon" })
    );

    const detailsRegion = screen.getByRole("region", { name: "Lakshmi Menon" });
    expect(within(detailsRegion).getByText("Unknown")).toBeInTheDocument();

    // Escape closes details panel
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      screen.queryByRole("region", { name: "Lakshmi Menon" })
    ).not.toBeInTheDocument();

    const miniMapBtn = screen.getByRole("button", {
      name: /mini-map/i,
    });
    const beforePressed = miniMapBtn.getAttribute("aria-pressed");
    fireEvent.click(miniMapBtn);
    expect(miniMapBtn.getAttribute("aria-pressed")).not.toBe(beforePressed);
  });
});
