import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "../auth/authClient";

export type AuthView =
  | "signin"
  | "signup"
  | "verify-otp"
  | "forgot"
  | "reset-otp";

interface AuthPanelProps {
  onAuthenticated: () => void | Promise<void>;
}

const RESEND_COOLDOWN_SECONDS = 30;

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [view, setView] = useState<AuthView>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const switchView = (next: AuthView, nextNotice: string | null = null) => {
    setError(null);
    setNotice(nextNotice);
    setOtp("");
    setView(next);
  };

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      const res = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (res.error) {
        if (
          res.error.code === "EMAIL_NOT_VERIFIED" ||
          res.error.status === 403
        ) {
          setError(
            "Please verify your email address with the 6-digit code before signing in."
          );
        } else {
          setError(res.error.message ?? "Sign in failed.");
        }
        return;
      }
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUp = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      if (res.error) {
        setError(res.error.message ?? "Sign up failed.");
        return;
      }
      setCooldown(RESEND_COOLDOWN_SECONDS);
      switchView(
        "verify-otp",
        "We sent a 6-digit verification code to your email."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign up failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      const res = await authClient.emailOtp.verifyEmail({
        email: email.trim(),
        otp: otp.trim(),
      });
      if (res.error) {
        setError(res.error.message ?? "Invalid or expired verification code.");
        return;
      }
      switchView("signin", "Email verified. You can now sign in.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerificationOtp = async () => {
    if (cooldown > 0 || !email.trim()) return;
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      const res = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: "email-verification",
      });
      if (res.error) {
        setError(res.error.message ?? "Unable to resend code.");
        return;
      }
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setNotice("A new 6-digit verification code has been sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to resend code.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      await authClient.emailOtp.requestPasswordReset({
        email: email.trim(),
      });
      setCooldown(RESEND_COOLDOWN_SECONDS);
      switchView(
        "reset-otp",
        "If an account exists for that email, a 6-digit reset code has been sent."
      );
    } catch {
      // Keep generic non-enumerating recovery UX
      switchView(
        "reset-otp",
        "If an account exists for that email, a 6-digit reset code has been sent."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 10) {
      setError("New password must be at least 10 characters.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await authClient.emailOtp.resetPassword({
        email: email.trim(),
        otp: otp.trim(),
        password: newPassword,
      });
      if (res.error) {
        setError(res.error.message ?? "Password reset failed.");
        return;
      }
      setNewPassword("");
      setPassword("");
      switchView("signin", "Password updated. Please sign in with your new password.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="bn-auth-card" aria-labelledby="bn-auth-title">
      <p className="bn-details-eyebrow">Private Family Space</p>
      <h1 id="bn-auth-title" className="bn-details-title">
        {view === "signin" && "Sign in to BranchNook"}
        {view === "signup" && "Create your account"}
        {view === "verify-otp" && "Verify your email"}
        {view === "forgot" && "Reset your password"}
        {view === "reset-otp" && "Enter reset code"}
      </h1>

      {notice && (
        <div className="bn-preview-box" role="status">
          {notice}
        </div>
      )}

      {error && (
        <div className="bn-error-banner" role="alert">
          {error}
        </div>
      )}

      {view === "signin" && (
        <form className="bn-add-form" onSubmit={handleSignIn}>
          <div className="bn-field">
            <label htmlFor="bn-auth-email">Email</label>
            <input
              id="bn-auth-email"
              type="email"
              autoComplete="email"
              className="bn-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-auth-password">Password</label>
            <input
              id="bn-auth-password"
              type="password"
              autoComplete="current-password"
              className="bn-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>

          <div className="bn-auth-links">
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("signup")}
            >
              Create account
            </button>
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("forgot")}
            >
              Forgot password?
            </button>
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("verify-otp")}
            >
              Verify email code
            </button>
          </div>
        </form>
      )}

      {view === "signup" && (
        <form className="bn-add-form" onSubmit={handleSignUp}>
          <div className="bn-field">
            <label htmlFor="bn-signup-name">Your name</label>
            <input
              id="bn-signup-name"
              type="text"
              autoComplete="name"
              className="bn-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-signup-email">Email</label>
            <input
              id="bn-signup-email"
              type="email"
              autoComplete="email"
              className="bn-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-signup-password">
              Password (10+ characters)
            </label>
            <input
              id="bn-signup-password"
              type="password"
              autoComplete="new-password"
              className="bn-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account..." : "Sign up"}
          </button>

          <div className="bn-auth-links">
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("signin")}
            >
              Back to sign in
            </button>
          </div>
        </form>
      )}

      {view === "verify-otp" && (
        <form className="bn-add-form" onSubmit={handleVerifyOtp}>
          <div className="bn-field">
            <label htmlFor="bn-verify-email">Email</label>
            <input
              id="bn-verify-email"
              type="email"
              className="bn-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-verify-otp">6-digit verification code</label>
            <input
              id="bn-verify-otp"
              type="text"
              inputMode="numeric"
              maxLength={6}
              className="bn-input"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              required
            />
          </div>

          <div className="bn-form-actions">
            <button
              type="button"
              className="bn-control-btn"
              disabled={cooldown > 0 || isSubmitting}
              onClick={() => void handleResendVerificationOtp()}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
            <button
              type="submit"
              className="bn-control-btn bn-control-btn--accent"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Verifying..." : "Verify email"}
            </button>
          </div>

          <div className="bn-auth-links">
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("signin")}
            >
              Back to sign in
            </button>
          </div>
        </form>
      )}

      {view === "forgot" && (
        <form className="bn-add-form" onSubmit={handleForgotPassword}>
          <div className="bn-field">
            <label htmlFor="bn-forgot-email">Email</label>
            <input
              id="bn-forgot-email"
              type="email"
              autoComplete="email"
              className="bn-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Sending..." : "Send reset code"}
          </button>

          <div className="bn-auth-links">
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("signin")}
            >
              Back to sign in
            </button>
          </div>
        </form>
      )}

      {view === "reset-otp" && (
        <form className="bn-add-form" onSubmit={handleResetPassword}>
          <div className="bn-field">
            <label htmlFor="bn-reset-email">Email</label>
            <input
              id="bn-reset-email"
              type="email"
              className="bn-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-reset-otp">6-digit reset code</label>
            <input
              id="bn-reset-otp"
              type="text"
              inputMode="numeric"
              maxLength={6}
              className="bn-input"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              required
            />
          </div>

          <div className="bn-field">
            <label htmlFor="bn-reset-password">
              New password (10+ characters)
            </label>
            <input
              id="bn-reset-password"
              type="password"
              autoComplete="new-password"
              className="bn-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Resetting..." : "Reset password"}
          </button>

          <div className="bn-auth-links">
            <button
              type="button"
              className="bn-link-chip"
              onClick={() => switchView("signin")}
            >
              Back to sign in
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
