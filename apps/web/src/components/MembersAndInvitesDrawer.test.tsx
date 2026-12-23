import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MembersAndInvitesDrawer } from "./MembersAndInvitesDrawer";

afterEach(() => {
  cleanup();
});

describe("MembersAndInvitesDrawer", () => {
  const baseProps = {
    spaceName: "Nair Family",
    people: [
      {
        id: "65a111111111111111111111",
        displayName: "Meera Nair",
        birthYear: 1960,
        deathYear: null,
        lifeStatus: "living" as const,
        place: "Kochi",
        version: 1,
      },
    ],
    members: [
      {
        id: "m-owner",
        name: "Asha Nair",
        email: "asha@example.test",
        role: "owner" as const,
        linkedPersonId: null,
        linkedPersonName: null,
        joinedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "m-viewer",
        name: "Rohan Nair",
        email: "rohan@example.test",
        role: "viewer" as const,
        linkedPersonId: "65a111111111111111111111",
        linkedPersonName: "Meera Nair",
        joinedAt: "2026-01-02T00:00:00.000Z",
      },
    ],
    pendingInvites: [
      {
        id: "inv-1",
        emailNormalized: "kiran@example.test",
        role: "editor" as const,
        expiresAt: "2026-02-01T00:00:00.000Z",
        createdAt: "2026-01-03T00:00:00.000Z",
      },
    ],
    isLoading: false,
    error: null,
    onInvite: vi.fn(async () => true),
    onRevokeInvite: vi.fn(async () => undefined),
    onChangeRole: vi.fn(async () => undefined),
    onRevokeMember: vi.fn(async () => undefined),
    onLinkPerson: vi.fn(async () => undefined),
    onExportJson: vi.fn(async () => undefined),
    onDeleteSpace: vi.fn(async () => true),
    onClose: vi.fn(),
  };

  it("renders members, optional 1:1 person link note, and submits an invite", async () => {
    render(<MembersAndInvitesDrawer {...baseProps} />);

    expect(
      screen.getByText(/Linking a member to a person card is optional/i)
    ).toBeTruthy();
    expect(screen.getByText(/grants zero extra permissions/i)).toBeTruthy();
    expect(screen.getByText("asha@example.test")).toBeTruthy();
    expect(screen.getByText("kiran@example.test")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "priya@example.test" },
    });
    fireEvent.change(screen.getByLabelText(/^Role$/i), {
      target: { value: "editor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));

    await waitFor(() => {
      expect(baseProps.onInvite).toHaveBeenCalledWith(
        "priya@example.test",
        "editor"
      );
    });
  });

  it("requires exact space name before confirming delete space", async () => {
    render(<MembersAndInvitesDrawer {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete space" }));
    const confirmBtn = screen.getByRole("button", {
      name: "Confirm delete space",
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/Confirm space name/i), {
      target: { value: "Nair Family" },
    });
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(baseProps.onDeleteSpace).toHaveBeenCalledWith("Nair Family");
    });
  });
});
