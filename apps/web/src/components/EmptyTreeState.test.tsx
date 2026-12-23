import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmptyTreeState } from "./EmptyTreeState";

describe("EmptyTreeState", () => {
  it("submits first person with preserved null unknown years", () => {
    const onSubmit = vi.fn();
    render(
      <EmptyTreeState
        isSubmitting={false}
        serverError={null}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "രാഘവൻ നായർ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add first person" }));

    expect(onSubmit).toHaveBeenCalledWith({
      displayName: "രാഘവൻ നായർ",
      lifeStatus: "living",
      birthYear: null,
      deathYear: null,
      place: null,
    });
  });
});
