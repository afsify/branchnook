import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SpaceHub } from "./SpaceHub";

describe("SpaceHub", () => {
  it("validates non-empty name and submits Create Family Space", () => {
    const onCreate = vi.fn();
    render(<SpaceHub isSubmitting={false} error={null} onCreateSpace={onCreate} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Create Family Space" })
    );
    expect(
      screen.getByText("Family space name is required.")
    ).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Family Space name"), {
      target: { value: "  Nair Family  " },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Create Family Space" })
    );
    expect(onCreate).toHaveBeenCalledWith("Nair Family");
  });
});
