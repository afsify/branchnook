interface InviteAcceptBannerProps {
  pendingToken: string | null;
  isAuthenticated: boolean;
  isAccepting: boolean;
  error: string | null;
  onAccept: () => Promise<void>;
  onDismiss: () => void;
}

export function InviteAcceptBanner({
  pendingToken,
  isAuthenticated,
  isAccepting,
  error,
  onAccept,
  onDismiss,
}: InviteAcceptBannerProps) {
  if (!pendingToken) return null;

  return (
    <section
      className="bn-invite-banner"
      role="region"
      aria-label="Family space invitation"
    >
      <div className="bn-invite-banner-content">
        <strong>Family Space invitation</strong>
        {!isAuthenticated ? (
          <p>
            Sign in or create an account with the invited email address to join
            this Family Space.
          </p>
        ) : (
          <p>
            Your invitation is ready. Accept to join this Family Space with your
            verified account.
          </p>
        )}
        {error && (
          <div className="bn-error-banner" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="bn-invite-banner-actions">
        {isAuthenticated && (
          <button
            type="button"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isAccepting}
            onClick={() => {
              void onAccept();
            }}
          >
            {isAccepting ? "Joining..." : "Accept invitation"}
          </button>
        )}
        <button
          type="button"
          className="bn-control-btn"
          disabled={isAccepting}
          onClick={onDismiss}
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
