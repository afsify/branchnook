import { useState, type FormEvent } from "react";
import type { CanonicalPerson } from "../tree/types";

export interface SpaceMemberItem {
  id: string;
  name: string;
  email: string;
  role: "owner" | "editor" | "viewer";
  linkedPersonId: string | null;
  linkedPersonName: string | null;
  joinedAt: string;
}

export interface SpacePendingInviteItem {
  id: string;
  emailNormalized: string;
  role: "editor" | "viewer";
  expiresAt: string;
  createdAt: string;
}

interface MembersAndInvitesDrawerProps {
  spaceName: string;
  people: CanonicalPerson[];
  members: SpaceMemberItem[];
  pendingInvites: SpacePendingInviteItem[];
  isLoading: boolean;
  error: string | null;
  onInvite: (email: string, role: "editor" | "viewer") => Promise<boolean>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onChangeRole: (
    memberId: string,
    role: "editor" | "viewer"
  ) => Promise<void>;
  onRevokeMember: (memberId: string) => Promise<void>;
  onLinkPerson: (memberId: string, personId: string | null) => Promise<void>;
  onExportJson: () => Promise<void>;
  onDeleteSpace: (confirmName: string) => Promise<boolean>;
  onClose: () => void;
}

export function MembersAndInvitesDrawer({
  spaceName,
  people,
  members,
  pendingInvites,
  isLoading,
  error,
  onInvite,
  onRevokeInvite,
  onChangeRole,
  onRevokeMember,
  onLinkPerson,
  onExportJson,
  onDeleteSpace,
  onClose,
}: MembersAndInvitesDrawerProps) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("viewer");
  const [isBusy, setIsBusy] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleInviteSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = inviteEmail.trim();
    if (!trimmed) return;
    setIsBusy(true);
    try {
      const ok = await onInvite(trimmed, inviteRole);
      if (ok) {
        setInviteEmail("");
        setInviteRole("viewer");
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    try {
      const ok = await onDeleteSpace(deleteConfirmName);
      if (ok) {
        setDeleteConfirmName("");
        setShowDeleteConfirm(false);
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <aside
      className="bn-details-panel bn-details-panel--open"
      role="region"
      aria-labelledby="bn-members-title"
    >
      <div className="bn-details-header">
        <div>
          <p className="bn-details-eyebrow">Owner settings</p>
          <h2 id="bn-members-title" className="bn-details-title">
            Members &amp; Invites
          </h2>
        </div>
        <button
          type="button"
          className="bn-icon-btn"
          onClick={onClose}
          aria-label="Close members and invites"
        >
          ✕
        </button>
      </div>

      {error && (
        <div className="bn-error-banner" role="alert">
          {error}
        </div>
      )}

      <section className="bn-members-section" aria-label="Invite adult member">
        <h3 className="bn-section-heading">Invite someone</h3>
        <form className="bn-form" onSubmit={handleInviteSubmit}>
          <label className="bn-field">
            <span>Email address</span>
            <input
              type="email"
              className="bn-input"
              placeholder="relative@example.test"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
          </label>
          <label className="bn-field">
            <span>Role</span>
            <select
              className="bn-input"
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as "editor" | "viewer")
              }
            >
              <option value="viewer">Viewer (read-only)</option>
              <option value="editor">Editor (can edit tree)</option>
            </select>
          </label>
          <button
            type="submit"
            className="bn-control-btn bn-control-btn--accent"
            disabled={isBusy}
          >
            Send invite
          </button>
        </form>
      </section>

      {isLoading && <p className="bn-relation-empty">Loading members...</p>}

      {!isLoading && (
        <>
          <section className="bn-members-section" aria-label="Active members">
            <h3 className="bn-section-heading">
              Active members ({members.length})
            </h3>
            <p className="bn-info-box">
              Linking a member to a person card is optional for display only and
              grants zero extra permissions.
            </p>
            <ul className="bn-member-list">
              {members.map((member) => (
                <li key={member.id} className="bn-member-card">
                  <div className="bn-member-card-head">
                    <div>
                      <strong>{member.name}</strong>
                      <div className="bn-member-email">{member.email}</div>
                    </div>
                    {member.role === "owner" ? (
                      <span className="bn-role-pill">owner</span>
                    ) : (
                      <div className="bn-member-actions">
                        <label
                          htmlFor={`role-${member.id}`}
                          className="bn-sr-only"
                        >
                          Role for {member.name}
                        </label>
                        <select
                          id={`role-${member.id}`}
                          className="bn-input bn-input--compact"
                          value={member.role}
                          disabled={isBusy}
                          onChange={(e) => {
                            void onChangeRole(
                              member.id,
                              e.target.value as "editor" | "viewer"
                            );
                          }}
                        >
                          <option value="viewer">viewer</option>
                          <option value="editor">editor</option>
                        </select>
                        <button
                          type="button"
                          className="bn-control-btn bn-control-btn--danger"
                          disabled={isBusy}
                          onClick={() => {
                            void onRevokeMember(member.id);
                          }}
                        >
                          Revoke
                        </button>
                      </div>
                    )}
                  </div>

                  <label className="bn-field bn-member-link-field">
                    <span>Linked person card (1:1 optional)</span>
                    <select
                      className="bn-input bn-input--compact"
                      value={member.linkedPersonId ?? ""}
                      disabled={isBusy}
                      onChange={(e) => {
                        const nextId = e.target.value || null;
                        void onLinkPerson(member.id, nextId);
                      }}
                    >
                      <option value="">Not linked</option>
                      {people.map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          </section>

          <section className="bn-members-section" aria-label="Pending invites">
            <h3 className="bn-section-heading">
              Pending invites ({pendingInvites.length})
            </h3>
            {pendingInvites.length === 0 ? (
              <p className="bn-relation-empty">No pending invites.</p>
            ) : (
              <ul className="bn-member-list">
                {pendingInvites.map((invite) => (
                  <li key={invite.id} className="bn-member-card">
                    <div className="bn-member-card-head">
                      <div>
                        <strong>{invite.emailNormalized}</strong>
                        <div className="bn-member-email">
                          Role: {invite.role}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="bn-control-btn bn-control-btn--danger"
                        disabled={isBusy}
                        onClick={() => {
                          void onRevokeInvite(invite.id);
                        }}
                      >
                        Revoke invite
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <section className="bn-members-section" aria-label="Space data & deletion">
        <h3 className="bn-section-heading">Space backup &amp; danger zone</h3>
        <div className="bn-space-danger-actions">
          <button
            type="button"
            className="bn-control-btn"
            disabled={isBusy}
            onClick={() => {
              void onExportJson();
            }}
          >
            Export JSON
          </button>

          <button
            type="button"
            className="bn-control-btn bn-control-btn--danger"
            disabled={isBusy}
            onClick={() => {
              setShowDeleteConfirm((prev) => !prev);
              setDeleteConfirmName("");
            }}
          >
            Delete space
          </button>
        </div>

        {showDeleteConfirm && (
          <form className="bn-form bn-delete-space-form" onSubmit={handleDeleteSubmit}>
            <p className="bn-danger-note">
              Type <strong>{spaceName}</strong> to permanently delete this
              family space, its people, relationships, invites, and memberships.
            </p>
            <label className="bn-field">
              <span>Confirm space name</span>
              <input
                type="text"
                className="bn-input"
                value={deleteConfirmName}
                onChange={(e) => setDeleteConfirmName(e.target.value)}
                required
              />
            </label>
            <button
              type="submit"
              className="bn-control-btn bn-control-btn--danger"
              disabled={isBusy || deleteConfirmName !== spaceName}
            >
              Confirm delete space
            </button>
          </form>
        )}
      </section>
    </aside>
  );
}
