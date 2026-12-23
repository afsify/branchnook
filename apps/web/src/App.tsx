import { useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "./auth/authClient";
import {
  AddRelativeSheet,
  type AddRelativePayload,
  type LinkExistingPayload,
} from "./components/AddRelativeSheet";
import { ArchivedPeopleDrawer } from "./components/ArchivedPeopleDrawer";
import { AuthPanel } from "./components/AuthPanel";
import {
  EmptyTreeState,
  type CreateFirstPersonPayload,
} from "./components/EmptyTreeState";
import { InviteAcceptBanner } from "./components/InviteAcceptBanner";
import {
  MembersAndInvitesDrawer,
  type SpaceMemberItem,
  type SpacePendingInviteItem,
} from "./components/MembersAndInvitesDrawer";
import {
  PersonDetailsPanel,
  type UpdatePersonPayload,
} from "./components/PersonDetailsPanel";
import { SpaceHub } from "./components/SpaceHub";
import {
  SpaceSwitcher,
  type SpaceSummaryItem,
} from "./components/SpaceSwitcher";
import { TreeCanvas, type CenterRequest } from "./components/TreeCanvas";
import { TreeListView } from "./components/TreeListView";
import { TreeSearchBar } from "./components/TreeSearchBar";
import { useTheme, type ThemePreference } from "./theme/useTheme";
import { getCollapsedAncestorsToExpand } from "./tree/searchAndLineage";
import type {
  CanonicalFamilyTree,
  CanonicalPerson,
  CanonicalRelationship,
} from "./tree/types";

type HealthState =
  | { status: "loading" }
  | { status: "ok"; service: string }
  | { status: "error"; message: string };

type SpacesLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; spaces: SpaceSummaryItem[] }
  | { status: "error"; message: string };

type TreeLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      space: { id: string; name: string; myRole: "owner" | "editor" | "viewer" };
      tree: CanonicalFamilyTree;
    }
  | { status: "error"; message: string };

type ViewMode = "tree" | "list";

interface UndoUnlinkState {
  label: string;
  personIds: [string, string];
  payload: LinkExistingPayload;
}

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export function App() {
  const {
    data: sessionData,
    isPending: isSessionPending,
    refetch: refetchSession,
  } = authClient.useSession();
  const isAuthenticated = Boolean(sessionData?.user);
  const [hasResolvedInitialSession, setHasResolvedInitialSession] =
    useState(false);

  useEffect(() => {
    if (!isSessionPending) {
      setHasResolvedInitialSession(true);
    }
  }, [isSessionPending]);

  const [health, setHealth] = useState<HealthState>({ status: "loading" });
  const [isColdStartSlow, setIsColdStartSlow] = useState(false);
  const [spacesState, setSpacesState] = useState<SpacesLoadState>({
    status: "idle",
  });
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [treeState, setTreeState] = useState<TreeLoadState>({ status: "idle" });
  const [viewMode, setViewMode] = useState<ViewMode>("tree");
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [addingForPersonId, setAddingForPersonId] = useState<string | null>(
    null
  );
  const [showArchived, setShowArchived] = useState(false);
  const [archivedPeople, setArchivedPeople] = useState<CanonicalPerson[]>([]);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [archivedError, setArchivedError] = useState<string | null>(null);
  const [restoringPersonId, setRestoringPersonId] = useState<string | null>(
    null
  );
  const [showMembers, setShowMembers] = useState(false);
  const [members, setMembers] = useState<SpaceMemberItem[]>([]);
  const [pendingInvites, setPendingInvites] = useState<
    SpacePendingInviteItem[]
  >([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(
    () => {
      if (typeof window === "undefined") return null;
      const params = new URLSearchParams(window.location.search);
      const token = params.get("token");
      return token && token.trim() ? token.trim() : null;
    }
  );
  const [inviteAccepting, setInviteAccepting] = useState(false);
  const [inviteAcceptError, setInviteAcceptError] = useState<string | null>(
    null
  );
  const [undoUnlink, setUndoUnlink] = useState<UndoUnlinkState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [spaceError, setSpaceError] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [centerRequest, setCenterRequest] = useState<CenterRequest | null>(
    null
  );
  const centerNonceRef = useRef(0);
  const lastInitiatorRef = useRef<HTMLElement | null>(null);
  const activeSpaceIdRef = useRef<string | null>(activeSpaceId);
  activeSpaceIdRef.current = activeSpaceId;
  const archivedRequestIdRef = useRef(0);
  const membersRequestIdRef = useRef(0);
  const { preference, setPreference } = useTheme();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("token") || window.location.pathname === "/invite") {
      window.history.replaceState(null, "", "/");
    }
  }, []);

  const resetSpaceTransientUi = useCallback(() => {
    archivedRequestIdRef.current += 1;
    membersRequestIdRef.current += 1;
    setSelectedPersonId(null);
    setAddingForPersonId(null);
    setShowArchived(false);
    setArchivedPeople([]);
    setArchivedLoading(false);
    setArchivedError(null);
    setShowMembers(false);
    setMembers([]);
    setPendingInvites([]);
    setMembersLoading(false);
    setMembersError(null);
    setUndoUnlink(null);
    setFormError(null);
    setCollapsedIds([]);
  }, []);

  const loadSpaces = useCallback(async (signal?: { active: boolean }) => {
    setSpacesState({ status: "loading" });
    try {
      const res = await fetch("/api/spaces");
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { spaces?: SpaceSummaryItem[] };
      if (signal && !signal.active) return;
      const spaces = data.spaces ?? [];
      setSpacesState({ status: "ready", spaces });
      setActiveSpaceId((prev) =>
        prev && spaces.some((s) => s.id === prev) ? prev : (spaces[0]?.id ?? null)
      );
    } catch (err) {
      if (signal && !signal.active) return;
      setSpacesState({
        status: "error",
        message: err instanceof Error ? err.message : "Failed to load spaces",
      });
    }
  }, []);

  const loadTree = useCallback(
    async (spaceId: string, signal?: { active: boolean }) => {
      setTreeState({ status: "loading" });
      try {
        const res = await fetch(`/api/spaces/${spaceId}/tree`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          space?: {
            id: string;
            name: string;
            myRole: "owner" | "editor" | "viewer";
          };
          people?: CanonicalPerson[];
          relationships?: CanonicalRelationship[];
        };
        if (signal && !signal.active) return;
        if (!data.space) {
          throw new Error("Missing space metadata");
        }
        setTreeState({
          status: "ready",
          space: data.space,
          tree: {
            people: data.people ?? [],
            relationships: data.relationships ?? [],
          },
        });
      } catch (err) {
        if (signal && !signal.active) return;
        setTreeState({
          status: "error",
          message: err instanceof Error ? err.message : "Failed to load tree",
        });
      }
    },
    []
  );

  const loadArchived = useCallback(async () => {
    const requestedSpaceId = activeSpaceId;
    if (!requestedSpaceId || activeSpaceIdRef.current !== requestedSpaceId) {
      return;
    }
    const reqId = ++archivedRequestIdRef.current;
    setArchivedLoading(true);
    setArchivedError(null);
    try {
      const res = await fetch(`/api/spaces/${requestedSpaceId}/archived`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { people?: CanonicalPerson[] };
      if (
        activeSpaceIdRef.current !== requestedSpaceId ||
        archivedRequestIdRef.current !== reqId
      ) {
        return;
      }
      setArchivedPeople(data.people ?? []);
    } catch (err) {
      if (
        activeSpaceIdRef.current !== requestedSpaceId ||
        archivedRequestIdRef.current !== reqId
      ) {
        return;
      }
      setArchivedError(
        err instanceof Error ? err.message : "Failed to load archived people"
      );
    } finally {
      if (
        activeSpaceIdRef.current === requestedSpaceId &&
        archivedRequestIdRef.current === reqId
      ) {
        setArchivedLoading(false);
      }
    }
  }, [activeSpaceId]);

  const loadMembersAndInvites = useCallback(async () => {
    const requestedSpaceId = activeSpaceId;
    if (!requestedSpaceId || activeSpaceIdRef.current !== requestedSpaceId) {
      return;
    }
    const reqId = ++membersRequestIdRef.current;
    setMembersLoading(true);
    setMembersError(null);
    try {
      const res = await fetch(`/api/spaces/${requestedSpaceId}/members`);
      const data = (await res.json()) as {
        members?: SpaceMemberItem[];
        pendingInvites?: SpacePendingInviteItem[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      if (
        activeSpaceIdRef.current !== requestedSpaceId ||
        membersRequestIdRef.current !== reqId
      ) {
        return;
      }
      setMembers(data.members ?? []);
      setPendingInvites(data.pendingInvites ?? []);
    } catch (err) {
      if (
        activeSpaceIdRef.current !== requestedSpaceId ||
        membersRequestIdRef.current !== reqId
      ) {
        return;
      }
      setMembersError(
        err instanceof Error ? err.message : "Failed to load members"
      );
    } finally {
      if (
        activeSpaceIdRef.current === requestedSpaceId &&
        membersRequestIdRef.current === reqId
      ) {
        setMembersLoading(false);
      }
    }
  }, [activeSpaceId]);

  const handleAcceptInvite = useCallback(async () => {
    if (!pendingInviteToken) return;
    setInviteAccepting(true);
    setInviteAcceptError(null);
    try {
      const res = await fetch("/api/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: pendingInviteToken }),
      });
      const data = (await res.json()) as {
        space?: SpaceSummaryItem;
        error?: string;
      };
      if (!res.ok || !data.space) {
        throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
      }
      const joinedSpace = data.space;
      setPendingInviteToken(null);
      resetSpaceTransientUi();
      await loadSpaces();
      setActiveSpaceId(joinedSpace.id);
    } catch (err) {
      setInviteAcceptError(
        err instanceof Error ? err.message : "Failed to accept invitation"
      );
    } finally {
      setInviteAccepting(false);
    }
  }, [pendingInviteToken, loadSpaces, resetSpaceTransientUi]);

  const handleInviteMember = useCallback(
    async (email: string, role: "editor" | "viewer"): Promise<boolean> => {
      if (!activeSpaceId) return false;
      setMembersError(null);
      try {
        const res = await fetch(`/api/spaces/${activeSpaceId}/invites`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, role }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        await loadMembersAndInvites();
        return true;
      } catch (err) {
        setMembersError(
          err instanceof Error ? err.message : "Failed to send invite"
        );
        return false;
      }
    },
    [activeSpaceId, loadMembersAndInvites]
  );

  const handleRevokeInvite = useCallback(
    async (inviteId: string) => {
      if (!activeSpaceId) return;
      setMembersError(null);
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/invites/${inviteId}/revoke`,
          { method: "POST" }
        );
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        await loadMembersAndInvites();
      } catch (err) {
        setMembersError(
          err instanceof Error ? err.message : "Failed to revoke invite"
        );
      }
    },
    [activeSpaceId, loadMembersAndInvites]
  );

  const handleChangeMemberRole = useCallback(
    async (memberId: string, role: "editor" | "viewer") => {
      if (!activeSpaceId) return;
      setMembersError(null);
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/members/${memberId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role }),
          }
        );
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        await loadMembersAndInvites();
      } catch (err) {
        setMembersError(
          err instanceof Error ? err.message : "Failed to update member role"
        );
      }
    },
    [activeSpaceId, loadMembersAndInvites]
  );

  const handleRevokeMember = useCallback(
    async (memberId: string) => {
      if (!activeSpaceId) return;
      setMembersError(null);
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/members/${memberId}`,
          { method: "DELETE" }
        );
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        await loadMembersAndInvites();
      } catch (err) {
        setMembersError(
          err instanceof Error ? err.message : "Failed to revoke member"
        );
      }
    },
    [activeSpaceId, loadMembersAndInvites]
  );

  const handleLinkMemberPerson = useCallback(
    async (memberId: string, personId: string | null) => {
      if (!activeSpaceId) return;
      setMembersError(null);
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/members/${memberId}/person-link`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ personId }),
          }
        );
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        await loadMembersAndInvites();
      } catch (err) {
        setMembersError(
          err instanceof Error ? err.message : "Failed to update person link"
        );
      }
    },
    [activeSpaceId, loadMembersAndInvites]
  );

  const handleExportSpaceJson = useCallback(async () => {
    if (!activeSpaceId) return;
    setMembersError(null);
    try {
      const res = await fetch(`/api/spaces/${activeSpaceId}/export`);
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
      }
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] ?? "branchnook-space.json";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMembersError(
        err instanceof Error ? err.message : "Failed to export space"
      );
    }
  }, [activeSpaceId]);

  const handleDeleteSpace = useCallback(
    async (confirmName: string): Promise<boolean> => {
      if (!activeSpaceId) return false;
      setMembersError(null);
      try {
        const res = await fetch(`/api/spaces/${activeSpaceId}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmName }),
        });
        const data = (await res.json()) as {
          deletedSpaceId?: string;
          error?: string;
        };
        if (!res.ok || !data.deletedSpaceId) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        const deletedId = data.deletedSpaceId;
        resetSpaceTransientUi();
        setSpacesState((prev) => {
          if (prev.status !== "ready") return prev;
          const remaining = prev.spaces.filter((s) => s.id !== deletedId);
          setActiveSpaceId(remaining[0]?.id ?? null);
          return { status: "ready", spaces: remaining };
        });
        return true;
      } catch (err) {
        setMembersError(
          err instanceof Error ? err.message : "Failed to delete space"
        );
        return false;
      }
    },
    [activeSpaceId, resetSpaceTransientUi]
  );

  useEffect(() => {
    const signal = { active: true };
    const slowTimer = window.setTimeout(() => {
      if (signal.active) {
        setIsColdStartSlow(true);
      }
    }, 3000);

    async function checkHealth() {
      try {
        const res = await fetch("/api/healthz");
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { ok?: boolean; service?: string };
        if (!signal.active) return;
        window.clearTimeout(slowTimer);
        setIsColdStartSlow(false);
        if (data.ok) {
          setHealth({
            status: "ok",
            service: data.service ?? "branchnook-api",
          });
        } else {
          setHealth({ status: "error", message: "Unexpected API response" });
        }
      } catch (err) {
        if (!signal.active) return;
        window.clearTimeout(slowTimer);
        setIsColdStartSlow(false);
        setHealth({
          status: "error",
          message: err instanceof Error ? err.message : "Health check failed",
        });
      }
    }

    void checkHealth();
    return () => {
      signal.active = false;
      window.clearTimeout(slowTimer);
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setSpacesState({ status: "idle" });
      setActiveSpaceId(null);
      setTreeState({ status: "idle" });
      resetSpaceTransientUi();
      return;
    }
    const signal = { active: true };
    void loadSpaces(signal);
    return () => {
      signal.active = false;
    };
  }, [isAuthenticated, loadSpaces, resetSpaceTransientUi]);

  useEffect(() => {
    if (!isAuthenticated || !activeSpaceId) {
      setTreeState({ status: "idle" });
      return;
    }
    const signal = { active: true };
    void loadTree(activeSpaceId, signal);
    return () => {
      signal.active = false;
    };
  }, [isAuthenticated, activeSpaceId, loadTree]);

  const captureInitiator = () => {
    if (document.activeElement instanceof HTMLElement) {
      lastInitiatorRef.current = document.activeElement;
    }
  };

  const handleSelectSpace = useCallback(
    (spaceId: string) => {
      if (spaceId === activeSpaceId) return;
      resetSpaceTransientUi();
      setActiveSpaceId(spaceId);
    },
    [activeSpaceId, resetSpaceTransientUi]
  );

  const handleCreateSpace = useCallback(
    async (name: string): Promise<boolean> => {
      setIsSubmitting(true);
      setSpaceError(null);
      try {
        const res = await fetch("/api/spaces", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        const data = (await res.json()) as {
          space?: SpaceSummaryItem;
          error?: string;
        };
        if (!res.ok || !data.space) {
          throw new Error(data.error ?? `Failed (HTTP ${res.status})`);
        }
        const createdSpace = data.space;
        setSpacesState((prev) => ({
          status: "ready",
          spaces:
            prev.status === "ready"
              ? [...prev.spaces, createdSpace]
              : [createdSpace],
        }));
        resetSpaceTransientUi();
        setActiveSpaceId(createdSpace.id);
        return true;
      } catch (err) {
        setSpaceError(
          err instanceof Error ? err.message : "Failed to create space"
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [resetSpaceTransientUi]
  );

  const handleRenameSpace = useCallback(
    async (spaceId: string, name: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/spaces/${spaceId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        const data = (await res.json()) as {
          space?: { id: string; name: string };
        };
        if (!res.ok || !data.space) return false;
        const renamed = data.space;
        setSpacesState((prev) =>
          prev.status === "ready"
            ? {
                status: "ready",
                spaces: prev.spaces.map((s) =>
                  s.id === renamed.id ? { ...s, name: renamed.name } : s
                ),
              }
            : prev
        );
        setTreeState((prev) =>
          prev.status === "ready" && prev.space.id === renamed.id
            ? { ...prev, space: { ...prev.space, name: renamed.name } }
            : prev
        );
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const handleSelectPerson = useCallback((personId: string) => {
    captureInitiator();
    setAddingForPersonId(null);
    setShowArchived(false);
    setFormError(null);
    setSelectedPersonId(personId);
  }, []);

  const handleToggleCollapse = useCallback((personId: string) => {
    setCollapsedIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  }, []);

  const handleOpenAndCenterPerson = useCallback(
    (personId: string) => {
      if (treeState.status !== "ready") return;
      captureInitiator();
      const ancestorsToExpand = getCollapsedAncestorsToExpand(
        treeState.tree,
        personId,
        collapsedIds
      );
      if (ancestorsToExpand.length > 0) {
        const expandSet = new Set(ancestorsToExpand);
        setCollapsedIds((prev) => prev.filter((id) => !expandSet.has(id)));
      }
      setAddingForPersonId(null);
      setShowArchived(false);
      setFormError(null);
      setViewMode("tree");
      setSelectedPersonId(personId);
      centerNonceRef.current += 1;
      setCenterRequest({ personId, nonce: centerNonceRef.current });
    },
    [treeState, collapsedIds]
  );

  const handleCloseDetails = useCallback(() => {
    setSelectedPersonId(null);
    setAddingForPersonId(null);
    setShowArchived(false);
    setFormError(null);
    const initiator = lastInitiatorRef.current;
    if (initiator && initiator.isConnected) {
      requestAnimationFrame(() => {
        initiator.focus();
      });
    }
  }, []);

  const handleCreateFirstPerson = useCallback(
    async (payload: CreateFirstPersonPayload) => {
      if (!activeSpaceId) return;
      setIsSubmitting(true);
      setFormError(null);
      try {
        const res = await fetch(`/api/spaces/${activeSpaceId}/people`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          person?: CanonicalPerson;
          error?: string;
        };
        if (!res.ok || !data.person) {
          throw new Error(data.error ?? `Save failed (HTTP ${res.status})`);
        }
        const created = data.person;
        setTreeState((prev) =>
          prev.status === "ready"
            ? {
                ...prev,
                tree: { people: [created], relationships: [] },
              }
            : prev
        );
        setSelectedPersonId(created.id);
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Failed to add first person"
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeSpaceId]
  );

  const handleUpdatePerson = useCallback(
    async (
      payload: UpdatePersonPayload
    ): Promise<{ ok: boolean; code?: string; error?: string }> => {
      if (!activeSpaceId) return { ok: false, error: "No active space" };
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/people/${payload.personId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }
        );
        const data = (await res.json()) as {
          person?: CanonicalPerson;
          code?: string;
          error?: string;
        };
        if (!res.ok || !data.person) {
          return {
            ok: false,
            ...(data.code !== undefined ? { code: data.code } : {}),
            error: data.error ?? `Update failed (HTTP ${res.status})`,
          };
        }
        const updatedPerson = data.person;
        setTreeState((prev) => {
          if (prev.status !== "ready") return prev;
          return {
            ...prev,
            tree: {
              ...prev.tree,
              people: prev.tree.people.map((p) =>
                p.id === updatedPerson.id ? updatedPerson : p
              ),
            },
          };
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Failed to update person",
        };
      }
    },
    [activeSpaceId]
  );

  const handleAddRelativeSubmit = useCallback(
    async (payload: AddRelativePayload) => {
      if (!activeSpaceId) return;
      setIsSubmitting(true);
      setFormError(null);
      try {
        const res = await fetch(`/api/spaces/${activeSpaceId}/relatives`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          person?: CanonicalPerson;
          relationship?: CanonicalRelationship;
          relationships?: CanonicalRelationship[];
          error?: string;
        };
        const createdRels =
          data.relationships ?? (data.relationship ? [data.relationship] : []);
        if (!res.ok || !data.person || createdRels.length === 0) {
          throw new Error(data.error ?? `Save failed (HTTP ${res.status})`);
        }
        const createdPerson = data.person;
        setTreeState((prev) => {
          if (prev.status !== "ready") return prev;
          return {
            ...prev,
            tree: {
              people: [...prev.tree.people, createdPerson],
              relationships: [...prev.tree.relationships, ...createdRels],
            },
          };
        });
        setAddingForPersonId(null);
        setSelectedPersonId(createdPerson.id);
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Failed to save relative"
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeSpaceId]
  );

  const handleLinkExistingSubmit = useCallback(
    async (payload: LinkExistingPayload) => {
      if (!activeSpaceId) return;
      setIsSubmitting(true);
      setFormError(null);
      try {
        const res = await fetch(`/api/spaces/${activeSpaceId}/relationships`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          relationship?: CanonicalRelationship;
          error?: string;
        };
        if (!res.ok || !data.relationship) {
          throw new Error(data.error ?? `Link failed (HTTP ${res.status})`);
        }
        const createdRel = data.relationship;
        setTreeState((prev) => {
          if (prev.status !== "ready") return prev;
          return {
            ...prev,
            tree: {
              ...prev.tree,
              relationships: [...prev.tree.relationships, createdRel],
            },
          };
        });
        setAddingForPersonId(null);
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Failed to link person"
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeSpaceId]
  );

  const handleUnlinkRelationship = useCallback(
    async (relationship: CanonicalRelationship, otherPersonName: string) => {
      if (!activeSpaceId) return;
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/relationships/${relationship.id}`,
          {
            method: "DELETE",
          }
        );
        if (!res.ok) {
          return;
        }
        setTreeState((prev) => {
          if (prev.status !== "ready") return prev;
          return {
            ...prev,
            tree: {
              ...prev.tree,
              relationships: prev.tree.relationships.filter(
                (r) => r.id !== relationship.id
              ),
            },
          };
        });

        const payload: LinkExistingPayload =
          relationship.type === "partner"
            ? {
                type: "partner",
                fromPersonId: relationship.personAId,
                toPersonId: relationship.personBId,
              }
            : {
                type: "parent_child",
                fromPersonId: relationship.parentId,
                toPersonId: relationship.childId,
                kind: relationship.kind,
              };

        setUndoUnlink({
          label: `Removed link with ${otherPersonName}.`,
          personIds: [payload.fromPersonId, payload.toPersonId],
          payload,
        });
      } catch {
        // Ignore transient network errors
      }
    },
    [activeSpaceId]
  );

  const handleUndoUnlink = useCallback(async () => {
    if (!undoUnlink) return;
    const toRestore = undoUnlink;
    setUndoUnlink(null);
    await handleLinkExistingSubmit(toRestore.payload);
  }, [undoUnlink, handleLinkExistingSubmit]);

  const handleArchivePerson = useCallback(
    async (
      person: CanonicalPerson
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!activeSpaceId) return { ok: false, error: "No active space" };
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/people/${person.id}/archive`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: person.version ?? 1 }),
          }
        );
        const data = (await res.json()) as {
          archivedPersonId?: string;
          error?: string;
        };
        if (!res.ok) {
          return {
            ok: false,
            error: data.error ?? `Archive failed (HTTP ${res.status})`,
          };
        }

        setTreeState((prev) => {
          if (prev.status !== "ready") return prev;
          return {
            ...prev,
            tree: {
              people: prev.tree.people.filter((p) => p.id !== person.id),
              relationships: prev.tree.relationships.filter((r) =>
                r.type === "partner"
                  ? r.personAId !== person.id && r.personBId !== person.id
                  : r.parentId !== person.id && r.childId !== person.id
              ),
            },
          };
        });

        setSelectedPersonId(null);
        setAddingForPersonId(null);
        setUndoUnlink((prev) =>
          prev && prev.personIds.includes(person.id) ? null : prev
        );
        if (showArchived) {
          void loadArchived();
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Failed to archive person",
        };
      }
    },
    [activeSpaceId, showArchived, loadArchived]
  );

  const handleRestorePerson = useCallback(
    async (person: CanonicalPerson) => {
      if (!activeSpaceId) return;
      setRestoringPersonId(person.id);
      setArchivedError(null);
      try {
        const res = await fetch(
          `/api/spaces/${activeSpaceId}/people/${person.id}/restore`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: person.version ?? 1 }),
          }
        );
        const data = (await res.json()) as {
          person?: CanonicalPerson;
          error?: string;
        };
        if (!res.ok || !data.person) {
          throw new Error(data.error ?? `Restore failed (HTTP ${res.status})`);
        }
        const restored = data.person;
        setArchivedPeople((prev) => prev.filter((p) => p.id !== restored.id));
        setTreeState((prev) => {
          if (prev.status !== "ready") return prev;
          return {
            ...prev,
            tree: {
              ...prev.tree,
              people: [...prev.tree.people, restored],
            },
          };
        });
        setShowArchived(false);
        setSelectedPersonId(restored.id);
      } catch (err) {
        setArchivedError(
          err instanceof Error ? err.message : "Failed to restore person"
        );
      } finally {
        setRestoringPersonId(null);
      }
    },
    [activeSpaceId]
  );

  const activeTree = treeState.status === "ready" ? treeState.tree : null;
  const activeSpaceMeta = treeState.status === "ready" ? treeState.space : null;
  const canEdit =
    activeSpaceMeta?.myRole === "owner" || activeSpaceMeta?.myRole === "editor";

  const selectedPerson =
    activeTree && selectedPersonId !== null
      ? (activeTree.people.find((p) => p.id === selectedPersonId) ?? null)
      : null;

  const addingAnchorPerson =
    activeTree && addingForPersonId !== null
      ? (activeTree.people.find((p) => p.id === addingForPersonId) ?? null)
      : null;

  return (
    <div className="bn-shell">
      <header className="bn-header">
        <div className="bn-header-left">
          <div className="bn-brand">
            <span className="bn-brand-mark" aria-hidden="true" />
            <span>BranchNook</span>
          </div>

          <div className="bn-status-pill" role="status" aria-live="polite">
            <span
              className={`bn-status-dot ${
                health.status === "ok"
                  ? "bn-status-dot--ok"
                  : health.status === "error"
                    ? "bn-status-dot--error"
                    : ""
              }`}
              aria-hidden="true"
            />
            {health.status === "loading" && (
              <span>
                {isColdStartSlow
                  ? "Waking up server..."
                  : "Checking API health (/api/healthz)..."}
              </span>
            )}
            {health.status === "ok" && (
              <span>API healthy ({health.service})</span>
            )}
            {health.status === "error" && (
              <span>API unavailable ({health.message})</span>
            )}
          </div>
        </div>

        <div className="bn-header-controls">
          {isAuthenticated &&
            spacesState.status === "ready" &&
            spacesState.spaces.length > 0 &&
            activeSpaceId && (
              <SpaceSwitcher
                spaces={spacesState.spaces}
                activeSpaceId={activeSpaceId}
                onSelectSpace={handleSelectSpace}
                onCreateSpace={handleCreateSpace}
                onRenameSpace={handleRenameSpace}
              />
            )}

          {isAuthenticated && activeSpaceId && (
            <>
              <div className="bn-segmented" role="group" aria-label="View mode">
                <button
                  type="button"
                  className="bn-theme-btn"
                  onClick={() => setViewMode("tree")}
                  aria-pressed={viewMode === "tree"}
                >
                  Tree
                </button>
                <button
                  type="button"
                  className="bn-theme-btn"
                  onClick={() => setViewMode("list")}
                  aria-pressed={viewMode === "list"}
                >
                  List
                </button>
              </div>

              {canEdit && (
                <button
                  type="button"
                  className="bn-control-btn"
                  aria-pressed={showArchived}
                  onClick={() => {
                    const next = !showArchived;
                    setShowArchived(next);
                    setShowMembers(false);
                    setAddingForPersonId(null);
                    if (next) {
                      void loadArchived();
                    }
                  }}
                >
                  Archived
                </button>
              )}

              {activeSpaceMeta?.myRole === "owner" && (
                <button
                  type="button"
                  className="bn-control-btn"
                  aria-pressed={showMembers}
                  onClick={() => {
                    const next = !showMembers;
                    setShowMembers(next);
                    setShowArchived(false);
                    setAddingForPersonId(null);
                    if (next) {
                      void loadMembersAndInvites();
                    }
                  }}
                >
                  Members &amp; Invites
                </button>
              )}
            </>
          )}

          <div
            className="bn-theme-switcher"
            role="group"
            aria-label="Theme preference"
          >
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className="bn-theme-btn"
                onClick={() => setPreference(opt.value)}
                aria-pressed={preference === opt.value}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isAuthenticated && (
            <button
              type="button"
              className="bn-control-btn"
              onClick={() => {
                void authClient.signOut().then(() => refetchSession());
              }}
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      {!hasResolvedInitialSession && isSessionPending ? (
        <main className="bn-auth-wrap">
          <div className="bn-tree-state" role="status">
            {isColdStartSlow ? "Waking up server..." : "Checking session..."}
          </div>
        </main>
      ) : !isAuthenticated ? (
        <main className="bn-auth-wrap">
          <div style={{ width: "100%", maxWidth: "420px", display: "grid", gap: "1rem" }}>
            <InviteAcceptBanner
              pendingToken={pendingInviteToken}
              isAuthenticated={false}
              isAccepting={inviteAccepting}
              error={inviteAcceptError}
              onAccept={handleAcceptInvite}
              onDismiss={() => {
                setPendingInviteToken(null);
                setInviteAcceptError(null);
              }}
            />
            <AuthPanel
              onAuthenticated={async () => {
                await refetchSession();
              }}
            />
          </div>
        </main>
      ) : spacesState.status === "loading" || spacesState.status === "idle" ? (
        <main className="bn-auth-wrap">
          <div className="bn-tree-state" role="status">
            Loading Family Spaces...
          </div>
        </main>
      ) : spacesState.status === "error" ? (
        <main className="bn-auth-wrap">
          <div className="bn-tree-state bn-tree-state--error" role="alert">
            <p>Unable to load Family Spaces: {spacesState.message}</p>
            <button
              type="button"
              className="bn-control-btn bn-control-btn--accent"
              onClick={() => void loadSpaces()}
            >
              Retry
            </button>
          </div>
        </main>
      ) : spacesState.spaces.length === 0 ? (
        <main className="bn-auth-wrap">
          <div style={{ width: "100%", maxWidth: "480px", display: "grid", gap: "1rem" }}>
            <InviteAcceptBanner
              pendingToken={pendingInviteToken}
              isAuthenticated={true}
              isAccepting={inviteAccepting}
              error={inviteAcceptError}
              onAccept={handleAcceptInvite}
              onDismiss={() => {
                setPendingInviteToken(null);
                setInviteAcceptError(null);
              }}
            />
            <SpaceHub
              isSubmitting={isSubmitting}
              error={spaceError}
              onCreateSpace={async (name) => {
                await handleCreateSpace(name);
              }}
            />
          </div>
        </main>
      ) : (
        <main className="bn-workspace">
          <div>
            <InviteAcceptBanner
              pendingToken={pendingInviteToken}
              isAuthenticated={true}
              isAccepting={inviteAccepting}
              error={inviteAcceptError}
              onAccept={handleAcceptInvite}
              onDismiss={() => {
                setPendingInviteToken(null);
                setInviteAcceptError(null);
              }}
            />
            <div className="bn-workspace-intro">
              <div>
                <h1 className="bn-title">
                  {activeSpaceMeta?.name ?? "Family Space"}
                </h1>
                <p className="bn-subtitle">
                  {activeSpaceMeta?.myRole === "viewer"
                    ? "Read-only viewer · Latin & Malayalam"
                    : "Latin & Malayalam · Private Family Space"}
                </p>
              </div>

              {activeTree && activeTree.people.length > 0 && (
                <TreeSearchBar
                  key={activeSpaceId ?? "no-space"}
                  tree={activeTree}
                  onSelectResult={handleOpenAndCenterPerson}
                />
              )}
            </div>

            {undoUnlink && (
              <div className="bn-undo-toast" role="status" aria-live="polite">
                <span>{undoUnlink.label}</span>
                <div className="bn-inline-actions">
                  <button
                    type="button"
                    className="bn-control-btn bn-control-btn--accent"
                    onClick={() => void handleUndoUnlink()}
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    className="bn-control-btn"
                    onClick={() => setUndoUnlink(null)}
                    aria-label="Dismiss undo"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {treeState.status === "loading" && (
              <div className="bn-tree-state" role="status">
                Loading family tree...
              </div>
            )}

            {treeState.status === "error" && (
              <div className="bn-tree-state bn-tree-state--error" role="alert">
                <p>Unable to load family tree: {treeState.message}</p>
                <button
                  type="button"
                  className="bn-control-btn bn-control-btn--accent"
                  onClick={() => {
                    if (activeSpaceId) void loadTree(activeSpaceId);
                  }}
                >
                  Retry
                </button>
              </div>
            )}

            {activeTree &&
              activeTree.people.length === 0 &&
              (canEdit ? (
                <EmptyTreeState
                  isSubmitting={isSubmitting}
                  serverError={formError}
                  onSubmit={handleCreateFirstPerson}
                />
              ) : (
                <div className="bn-tree-state" role="status">
                  This Family Space has no people yet. Ask an editor or owner to
                  add the first person.
                </div>
              ))}

            {activeTree &&
              activeTree.people.length > 0 &&
              (viewMode === "tree" ? (
                <TreeCanvas
                  tree={activeTree}
                  selectedPersonId={selectedPersonId}
                  collapsedIds={collapsedIds}
                  centerRequest={centerRequest}
                  onSelectPerson={handleSelectPerson}
                  onToggleCollapse={handleToggleCollapse}
                />
              ) : (
                <TreeListView
                  tree={activeTree}
                  selectedPersonId={selectedPersonId}
                  onSelectPerson={handleSelectPerson}
                  onOpenOnTree={handleOpenAndCenterPerson}
                />
              ))}
          </div>

          {activeTree &&
            (activeSpaceMeta?.myRole === "owner" && showMembers ? (
              <MembersAndInvitesDrawer
                spaceName={activeSpaceMeta.name}
                people={activeTree.people}
                members={members}
                pendingInvites={pendingInvites}
                isLoading={membersLoading}
                error={membersError}
                onInvite={handleInviteMember}
                onRevokeInvite={handleRevokeInvite}
                onChangeRole={handleChangeMemberRole}
                onRevokeMember={handleRevokeMember}
                onLinkPerson={handleLinkMemberPerson}
                onExportJson={handleExportSpaceJson}
                onDeleteSpace={handleDeleteSpace}
                onClose={() => setShowMembers(false)}
              />
            ) : canEdit && showArchived ? (
              <ArchivedPeopleDrawer
                people={archivedPeople}
                isLoading={archivedLoading}
                error={archivedError}
                restoringPersonId={restoringPersonId}
                onRestorePerson={handleRestorePerson}
                onClose={() => setShowArchived(false)}
              />
            ) : canEdit && addingAnchorPerson ? (
              <AddRelativeSheet
                anchorPerson={addingAnchorPerson}
                tree={activeTree}
                isSubmitting={isSubmitting}
                serverError={formError}
                onSubmitNew={handleAddRelativeSubmit}
                onSubmitLink={handleLinkExistingSubmit}
                onCancel={() => {
                  setAddingForPersonId(null);
                  setFormError(null);
                }}
              />
            ) : activeTree.people.length > 0 ? (
              <PersonDetailsPanel
                person={selectedPerson}
                tree={activeTree}
                canEdit={canEdit}
                onClose={handleCloseDetails}
                onUpdatePerson={handleUpdatePerson}
                onRefreshLatest={async () => {
                  if (activeSpaceId) await loadTree(activeSpaceId);
                }}
                onUnlinkRelationship={handleUnlinkRelationship}
                onArchivePerson={handleArchivePerson}
                onAddRelative={(personId) => {
                  setFormError(null);
                  setAddingForPersonId(personId);
                }}
              />
            ) : null)}
        </main>
      )}
    </div>
  );
}
