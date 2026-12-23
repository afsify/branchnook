import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { ArchivedPeopleDrawer } from "./ArchivedPeopleDrawer";

describe("ArchivedPeopleDrawer", () => {
  it("explains card-only restore and triggers restore action", () => {
    const priya = {
      ...DEMO_FAMILY_TREE.people.find(
        (p) => p.id === "676910000000000000000106"
      )!,
      version: 2,
    };
    const onRestore = vi.fn();

    render(
      <ArchivedPeopleDrawer
        people={[priya]}
        isLoading={false}
        error={null}
        restoringPersonId={null}
        onRestorePerson={onRestore}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByText(/restoring brings back the person card only/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/previously removed relationships are not automatically restored/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Restore card" }));
    expect(onRestore).toHaveBeenCalledWith(priya);
  });
});
