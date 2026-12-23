import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthPanel } from "./AuthPanel";

const mockAuthClient = vi.hoisted(() => ({
  signIn: { email: vi.fn() },
  signUp: { email: vi.fn() },
  emailOtp: {
    verifyEmail: vi.fn(),
    sendVerificationOtp: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

vi.mock("../auth/authClient", () => ({
  authClient: mockAuthClient,
}));

describe("AuthPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("supports Sign Up without phone number and transitions to 6-digit Email Verification OTP with resend cooldown", async () => {
    mockAuthClient.signUp.email.mockResolvedValue({
      data: { user: { id: "1" } },
      error: null,
    });

    render(<AuthPanel onAuthenticated={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.queryByLabelText(/phone/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Asha Menon" },
    });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "asha@example.test" },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: "StrongPassword!123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));

    await waitFor(() => {
      expect(mockAuthClient.signUp.email).toHaveBeenCalledTimes(1);
    });

    expect(
      screen.getByRole("heading", { name: "Verify your email" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /resend in \d+s/i })
    ).toBeDisabled();
  });

  it("shows generic non-enumerating confirmation on Forgot Password", async () => {
    mockAuthClient.emailOtp.requestPasswordReset.mockResolvedValue({
      data: { success: true },
      error: null,
    });

    render(<AuthPanel onAuthenticated={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "nobody@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));

    await waitFor(() => {
      expect(
        screen.getByText(/if an account exists for that email/i)
      ).toBeInTheDocument();
    });
  });
});
