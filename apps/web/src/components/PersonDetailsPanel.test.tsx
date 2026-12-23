import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { PersonDetailsPanel } from "./PersonDetailsPanel";

describe("PersonDetailsPanel inline edit, unlink & safe archive", () => {
  it("supports inline editing and displays Refresh latest on 409 STALE_VERSION", async () => {
    const person = {
      ...DEMO_FAMILY_TREE.people.find(
        (p) => p.id === "676910000000000000000106"
      )!,
      version: 2,
    };

    const onUpdate = vi.fn().mockResolvedValue({
      ok: false,
      code: "STALE_VERSION",
      error: "This person was updated elsewhere.",
    });
    const onRefreshLatest = vi.fn();

    render(
      <PersonDetailsPanel
        person={person}
        tree={DEMO_FAMILY_TREE}
        onClose={vi.fn()}
        onUpdatePerson={onUpdate}
        onRefreshLatest={onRefreshLatest}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Priya Nair Edited" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          personId: person.id,
          version: 2,
          displayName: "Priya Nair Edited",
        })
      );
    });

    expect(
      screen.getByText("This person was updated elsewhere.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh latest" }));
    expect(onRefreshLatest).toHaveBeenCalledTimes(1);
  });

  it("supports relationship Unlink and Safe Archive confirmation showing exact connection count", async () => {
    const priya = {
      ...DEMO_FAMILY_TREE.people.find(
        (p) => p.id === "676910000000000000000106"
      )!,
      version: 1,
    };
    const onUnlink = vi.fn();
    const onArchive = vi.fn().mockResolvedValue({ ok: true });

    render(
      <PersonDetailsPanel
        person={priya}
        tree={DEMO_FAMILY_TREE}
        onClose={vi.fn()}
        onUnlinkRelationship={onUnlink}
        onArchivePerson={onArchive}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Unlink Noah Nair" }));
    expect(onUnlink).toHaveBeenCalledWith(
      expect.objectContaining({ id: "676920000000000000000212" }),
      "Noah Nair"
    );

    fireEvent.click(screen.getByRole("button", { name: "Archive person" }));
    expect(screen.getByText("3 connections")).toBeInTheDocument();
    expect(
      screen.getByText(/all other people and descendant branches remain intact/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Confirm archive" }));
    await waitFor(() => {
      expect(onArchive).toHaveBeenCalledWith(priya);
    });
  });

  it("hides edit, add, unlink, and archive controls when canEdit is false (viewer role)", () => {
    const priya = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000106"
    )!;

    render(
      <PersonDetailsPanel
        person={priya}
        tree={DEMO_FAMILY_TREE}
        canEdit={false}
        onClose={vi.fn()}
        onUpdatePerson={vi.fn()}
        onAddRelative={vi.fn()}
        onUnlinkRelationship={vi.fn()}
        onArchivePerson={vi.fn()}
      />
    );

    expect(
      screen.getByRole("heading", { name: "Priya Nair" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add relative" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archive person" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unlink/i })).not.toBeInTheDocument();
  });
});
