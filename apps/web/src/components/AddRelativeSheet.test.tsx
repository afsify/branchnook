import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEMO_FAMILY_TREE } from "../tree/demoFixture";
import { AddRelativeSheet } from "./AddRelativeSheet";

describe("AddRelativeSheet", () => {
  it("shows plain-language preview and preserves null unknown years on submit", () => {
    const anchor = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000106"
    )!;
    const onSubmitNew = vi.fn();

    render(
      <AddRelativeSheet
        anchorPerson={anchor}
        tree={DEMO_FAMILY_TREE}
        isSubmitting={false}
        serverError={null}
        onSubmitNew={onSubmitNew}
        onSubmitLink={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "  മീനു പ്രിയ  " },
    });

    expect(
      screen.getByText("മീനു പ്രിയ will be added as a child of Priya Nair.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save relative" }));

    expect(onSubmitNew).toHaveBeenCalledWith({
      anchorPersonId: anchor.id,
      relation: "child",
      parentChildKind: "unspecified",
      displayName: "മീനു പ്രിയ",
      lifeStatus: "living",
      birthYear: null,
      deathYear: null,
      place: null,
    });
  });

  it("handles 2-parent half-sibling selection and 0-parent sibling explanation without inventing parents", () => {
    // Aarav (107) has 2 parents: Arun (103) and Meera (104)
    const aarav = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000107"
    )!;
    const onSubmitNew = vi.fn();

    const { rerender } = render(
      <AddRelativeSheet
        anchorPerson={aarav}
        tree={DEMO_FAMILY_TREE}
        isSubmitting={false}
        serverError={null}
        onSubmitNew={onSubmitNew}
        onSubmitLink={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText("Relationship"), {
      target: { value: "sibling" },
    });

    // Uncheck Meera Thomas for half-sibling
    fireEvent.click(screen.getByLabelText("Meera Thomas"));
    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Half Sibling" },
    });
    expect(
      screen.getByText(
        "Half Sibling will be added as a sibling of Aarav Arun under അരുൺ രാഘവൻ."
      )
    ).toBeInTheDocument();

    // Root person Raghavan (101) has 0 parents -> shows explanation & Add parent button
    const raghavan = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000101"
    )!;
    rerender(
      <AddRelativeSheet
        anchorPerson={raghavan}
        tree={DEMO_FAMILY_TREE}
        isSubmitting={false}
        serverError={null}
        onSubmitNew={onSubmitNew}
        onSubmitLink={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(
      screen.getByText(/without inventing a parent/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save relative" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Add parent" }));
    expect(screen.getByLabelText("Relationship")).toHaveValue("parent");
  });

  it("supports Link existing person mode excluding anchor person", () => {
    const priya = DEMO_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000106"
    )!;
    const onSubmitLink = vi.fn();

    render(
      <AddRelativeSheet
        anchorPerson={priya}
        tree={DEMO_FAMILY_TREE}
        isSubmitting={false}
        serverError={null}
        onSubmitNew={vi.fn()}
        onSubmitLink={onSubmitLink}
        onCancel={vi.fn()}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Link existing person" })
    );
    const select = screen.getByLabelText("Existing person");
    const optionTexts = Array.from(select.querySelectorAll("option")).map(
      (o) => o.textContent
    );
    expect(optionTexts).not.toContain("Priya Nair");

    fireEvent.click(screen.getByRole("button", { name: "Link person" }));
    expect(onSubmitLink).toHaveBeenCalledTimes(1);
  });
});
