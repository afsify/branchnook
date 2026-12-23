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
});
