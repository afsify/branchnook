import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_ENGLISH_FAMILY_TREE } from "./demoFixture";
import { DemoPersonInspector } from "./DemoPersonInspector";

afterEach(() => {
  cleanup();
});

describe("DemoPersonInspector", () => {
  it("supports collapsed/expanded mobile profile states, View ancestors, and Close", () => {
    const person = DEMO_ENGLISH_FAMILY_TREE.people.find(
      (p) => p.id === "676910000000000000000107"
    )!;
    const onToggleMobileExpand = vi.fn();
    const onViewAncestors = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <DemoPersonInspector
        person={person}
        tree={DEMO_ENGLISH_FAMILY_TREE}
        isMobileExpanded={false}
        onToggleMobileExpand={onToggleMobileExpand}
        onSelectPerson={vi.fn()}
        onViewAncestors={onViewAncestors}
        onClose={onClose}
      />
    );

    const aside = screen.getByRole("region", { name: "Leo Brooks" });
    expect(aside.className).toContain("bn-demo-inspector--mobile-collapsed");

    const expandBtn = screen.getByRole("button", { name: "Expand profile" });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(expandBtn);
    expect(onToggleMobileExpand).toHaveBeenCalledTimes(1);

    rerender(
      <DemoPersonInspector
        person={person}
        tree={DEMO_ENGLISH_FAMILY_TREE}
        isMobileExpanded={true}
        onToggleMobileExpand={onToggleMobileExpand}
        onSelectPerson={vi.fn()}
        onViewAncestors={onViewAncestors}
        onClose={onClose}
      />
    );
    expect(aside.className).toContain("bn-demo-inspector--mobile-expanded");
    expect(
      screen.getByRole("button", { name: "Collapse profile" })
    ).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: /View ancestors/i }));
    expect(onViewAncestors).toHaveBeenCalledWith(person.id);

    fireEvent.click(
      screen.getByRole("button", { name: "Close profile for Leo Brooks" })
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
