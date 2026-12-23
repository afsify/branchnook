import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { DEMO_FAMILY_TREE } from "./tree/demoFixture";

const mockAuthClient = vi.hoisted(() => ({
  useSession: vi.fn(),
  signOut: vi.fn().mockResolvedValue({}),
  signIn: { email: vi.fn() },
  signUp: { email: vi.fn() },
  emailOtp: {
    verifyEmail: vi.fn(),
    sendVerificationOtp: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

vi.mock("./auth/authClient", () => ({
  authClient: mockAuthClient,
}));

describe("App", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("renders AuthPanel when signed out", async () => {
    mockAuthClient.useSession.mockReturnValue({
      data: null,
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        service: "branchnook-api",
        timestamp: "2026-12-23T00:00:00.000Z",
      }),
    } as Response);

    render(<App />);

    expect(
      screen.getByRole("heading", { name: "Sign in to BranchNook" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sign out" })
    ).not.toBeInTheDocument();
  });

  it("renders SpaceHub when authenticated user has 0 spaces", async () => {
    mockAuthClient.useSession.mockReturnValue({
      data: {
        user: {
          id: "u1",
          email: "asha@example.test",
          name: "Asha Menon",
          emailVerified: true,
        },
        session: { id: "s1" },
      },
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/healthz")) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            service: "branchnook-api",
            timestamp: "2026-12-23T00:00:00.000Z",
          }),
        } as Response;
      }
      if (url.endsWith("/api/spaces")) {
        return {
          ok: true,
          json: async () => ({ spaces: [] }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Create your first Family Space" })
      ).toBeInTheDocument();
    });
  });

  it("renders SpaceSwitcher, live tree, theme switcher, Tree|List toggle, and Sign out when authenticated", async () => {
    mockAuthClient.useSession.mockReturnValue({
      data: {
        user: {
          id: "u1",
          email: "asha@example.test",
          name: "Asha Menon",
          emailVerified: true,
        },
        session: { id: "s1" },
      },
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });

    const spaceId = "676900000000000000000001";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/healthz")) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            service: "branchnook-api",
            timestamp: "2026-12-23T00:00:00.000Z",
          }),
        } as Response;
      }
      if (url.endsWith("/api/spaces")) {
        return {
          ok: true,
          json: async () => ({
            spaces: [{ id: spaceId, name: "Nair Family", role: "owner" }],
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceId}/tree`)) {
        return {
          ok: true,
          json: async () => ({
            space: { id: spaceId, name: "Nair Family", myRole: "owner" },
            people: DEMO_FAMILY_TREE.people,
            relationships: DEMO_FAMILY_TREE.relationships,
          }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    render(<App />);

    expect(screen.getByText("BranchNook")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Nair Family" })
      ).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for രാഘവൻ നായർ" })
      ).toBeInTheDocument();
    });

    const darkBtn = screen.getByRole("button", { name: "Dark" });
    fireEvent.click(darkBtn);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(darkBtn).toHaveAttribute("aria-pressed", "true");
    expect(window.localStorage.getItem("branchnook-theme")).toBe("dark");

    // Switch to List View and back via Open on tree
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(
      screen.getByRole("region", { name: "Family tree list view" })
    ).toBeInTheDocument();

    const openButtons = screen.getAllByRole("button", { name: "Open on tree" });
    fireEvent.click(openButtons[0]!);
    expect(
      screen.queryByRole("region", { name: "Family tree list view" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "രാഘവൻ നായർ" })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "View details for രാഘവൻ നായർ" })
      ).toBeInTheDocument();
    });
  });

  it("shows Waking up server... when initial health check exceeds 3000ms and clears once resolved", async () => {
    vi.useFakeTimers();
    try {
      mockAuthClient.useSession.mockReturnValue({
        data: null,
        isPending: false,
        error: null,
        refetch: vi.fn(),
      });

      let resolveHealth!: (res: Response) => void;
      vi.spyOn(globalThis, "fetch").mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            resolveHealth = resolve;
          })
      );

      render(<App />);
      expect(
        screen.getByText("Checking API health (/api/healthz)...")
      ).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3100);
      });
      expect(screen.getByText("Waking up server...")).toBeInTheDocument();

      await act(async () => {
        resolveHealth({
          ok: true,
          json: async () => ({
            ok: true,
            service: "branchnook-api",
            timestamp: "2026-12-23T00:00:00.000Z",
          }),
        } as Response);
        await vi.runAllTimersAsync();
      });
      expect(
        screen.queryByText("Waking up server...")
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("API healthy (branchnook-api)")
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores delayed Members and Archived responses (success, error, and loading clear) after switching spaces", async () => {
    const spaceAId = "65a111111111111111111111";
    const spaceBId = "65a222222222222222222222";

    mockAuthClient.useSession.mockReturnValue({
      data: {
        user: {
          id: "user-1",
          email: "asha@example.test",
          name: "Asha Nair",
          emailVerified: true,
        },
        session: { id: "sess-1" },
      },
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });

    let resolveSpaceAMembers!: (res: Response) => void;
    let rejectOrErrorSpaceAArchived!: (res: Response) => void;
    let resolveSpaceBMembers!: (res: Response) => void;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/healthz")) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            service: "branchnook-api",
            timestamp: "2026-12-23T00:00:00.000Z",
          }),
        } as Response;
      }
      if (url.endsWith("/api/spaces")) {
        return {
          ok: true,
          json: async () => ({
            spaces: [
              { id: spaceAId, name: "Space Alpha", role: "owner" },
              { id: spaceBId, name: "Space Beta", role: "owner" },
            ],
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceAId}/tree`)) {
        return {
          ok: true,
          json: async () => ({
            space: { id: spaceAId, name: "Space Alpha", myRole: "owner" },
            people: DEMO_FAMILY_TREE.people,
            relationships: DEMO_FAMILY_TREE.relationships,
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceBId}/tree`)) {
        return {
          ok: true,
          json: async () => ({
            space: { id: spaceBId, name: "Space Beta", myRole: "owner" },
            people: DEMO_FAMILY_TREE.people,
            relationships: DEMO_FAMILY_TREE.relationships,
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceAId}/members`)) {
        return new Promise<Response>((resolve) => {
          resolveSpaceAMembers = resolve;
        });
      }
      if (url.includes(`/api/spaces/${spaceAId}/archived`)) {
        return new Promise<Response>((resolve) => {
          rejectOrErrorSpaceAArchived = resolve;
        });
      }
      if (url.includes(`/api/spaces/${spaceBId}/members`)) {
        return new Promise<Response>((resolve) => {
          resolveSpaceBMembers = resolve;
        });
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Space Alpha" })
      ).toBeInTheDocument();
    });

    // Trigger delayed Members & Archived requests in Space Alpha
    fireEvent.click(screen.getByRole("button", { name: "Members & Invites" }));
    fireEvent.click(screen.getByRole("button", { name: "Archived" }));

    // Switch to Space Beta before Space Alpha's requests resolve
    fireEvent.change(screen.getByLabelText("Active family space"), {
      target: { value: spaceBId },
    });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Space Beta" })
      ).toBeInTheDocument();
    });

    // Start Members request in Space Beta (stays loading while Space Alpha resolves)
    fireEvent.click(screen.getByRole("button", { name: "Members & Invites" }));
    expect(screen.getByText("Loading members...")).toBeInTheDocument();

    // Resolve delayed Space Alpha Members (stale success) & Archived (stale error)
    await act(async () => {
      resolveSpaceAMembers({
        ok: true,
        json: async () => ({
          members: [
            {
              id: "stale-m-1",
              name: "Stale Alpha Member",
              email: "stale.alpha@example.test",
              role: "editor",
              linkedPersonId: null,
              linkedPersonName: null,
              joinedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          pendingInvites: [],
        }),
      } as Response);
      rejectOrErrorSpaceAArchived({
        ok: false,
        status: 500,
        json: async () => ({ error: "Stale Alpha Archived Error" }),
      } as Response);
    });

    // Space Beta must STILL be loading its own Members request and show zero stale Alpha data/errors
    expect(screen.getByText("Loading members...")).toBeInTheDocument();
    expect(screen.queryByText("Stale Alpha Member")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Stale Alpha Archived Error")
    ).not.toBeInTheDocument();

    // Now resolve Space Beta Members
    await act(async () => {
      resolveSpaceBMembers({
        ok: true,
        json: async () => ({
          members: [
            {
              id: "beta-m-1",
              name: "Beta Owner",
              email: "beta.owner@example.test",
              role: "owner",
              linkedPersonId: null,
              linkedPersonName: null,
              joinedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          pendingInvites: [],
        }),
      } as Response);
    });

    await waitFor(() => {
      expect(screen.getByText("Beta Owner")).toBeInTheDocument();
    });
    expect(screen.queryByText("Stale Alpha Member")).not.toBeInTheDocument();
  });

  it("ignores delayed Archived 500 error and loading clear while Space Beta Archived drawer is pending", async () => {
    const spaceAId = "65a111111111111111111111";
    const spaceBId = "65a222222222222222222222";

    mockAuthClient.useSession.mockReturnValue({
      data: {
        user: {
          id: "user-1",
          email: "asha@example.test",
          name: "Asha Nair",
          emailVerified: true,
        },
        session: { id: "sess-1" },
      },
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });

    let resolveSpaceAArchived!: (res: Response) => void;
    let resolveSpaceBArchived!: (res: Response) => void;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/healthz")) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            service: "branchnook-api",
            timestamp: "2026-12-23T00:00:00.000Z",
          }),
        } as Response;
      }
      if (url.endsWith("/api/spaces")) {
        return {
          ok: true,
          json: async () => ({
            spaces: [
              { id: spaceAId, name: "Space Alpha", role: "owner" },
              { id: spaceBId, name: "Space Beta", role: "owner" },
            ],
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceAId}/tree`)) {
        return {
          ok: true,
          json: async () => ({
            space: { id: spaceAId, name: "Space Alpha", myRole: "owner" },
            people: DEMO_FAMILY_TREE.people,
            relationships: DEMO_FAMILY_TREE.relationships,
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceBId}/tree`)) {
        return {
          ok: true,
          json: async () => ({
            space: { id: spaceBId, name: "Space Beta", myRole: "owner" },
            people: DEMO_FAMILY_TREE.people,
            relationships: DEMO_FAMILY_TREE.relationships,
          }),
        } as Response;
      }
      if (url.includes(`/api/spaces/${spaceAId}/archived`)) {
        return new Promise<Response>((resolve) => {
          resolveSpaceAArchived = resolve;
        });
      }
      if (url.includes(`/api/spaces/${spaceBId}/archived`)) {
        return new Promise<Response>((resolve) => {
          resolveSpaceBArchived = resolve;
        });
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Space Alpha" })
      ).toBeInTheDocument();
    });

    // Open Archived in Space Alpha (request stays pending)
    fireEvent.click(screen.getByRole("button", { name: "Archived" }));

    // Switch to Space Beta and open Space Beta's Archived drawer
    fireEvent.change(screen.getByLabelText("Active family space"), {
      target: { value: spaceBId },
    });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Space Beta" })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Archived" }));
    expect(screen.getByText("Loading archived...")).toBeInTheDocument();

    // Resolve delayed Space Alpha Archived with HTTP 500
    await act(async () => {
      resolveSpaceAArchived({
        ok: false,
        status: 500,
        json: async () => ({}),
      } as Response);
    });

    // Space Beta Archived drawer must stay loading and must NOT show "HTTP 500"
    expect(screen.getByText("Loading archived...")).toBeInTheDocument();
    expect(screen.queryByText("HTTP 500")).not.toBeInTheDocument();

    // Resolve Space Beta Archived with its own archived person
    await act(async () => {
      resolveSpaceBArchived({
        ok: true,
        json: async () => ({
          people: [
            {
              id: "65a333333333333333333333",
              displayName: "Beta Archived Person",
              birthYear: 1950,
              deathYear: null,
              lifeStatus: "unknown",
              place: null,
              version: 1,
            },
          ],
        }),
      } as Response);
    });

    await waitFor(() => {
      expect(screen.getByText("Beta Archived Person")).toBeInTheDocument();
    });
    expect(screen.queryByText("HTTP 500")).not.toBeInTheDocument();
  });
});
