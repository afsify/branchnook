import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InviteAcceptBanner } from "./InviteAcceptBanner";

afterEach(() => {
  cleanup();
});

describe("InviteAcceptBanner", () => {
  it("renders sign-in guidance when unauthenticated", () => {
    render(
      <InviteAcceptBanner
        pendingToken="abc123"
        isAuthenticated={false}
        isAccepting={false}
        error={null}
        onAccept={vi.fn(async () => undefined)}
        onDismiss={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Sign in or create an account with the invited email/i)
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Accept invitation" })
    ).toBeNull();
  });

  it("renders Accept invitation and error feedback when authenticated", () => {
    const onAccept = vi.fn(async () => undefined);
    render(
      <InviteAcceptBanner
        pendingToken="abc123"
        isAuthenticated={true}
        isAccepting={false}
        error="This invite was sent to a different email address."
        onAccept={onAccept}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "different email address"
    );
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });
});
