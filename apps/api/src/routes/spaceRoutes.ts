import { Router } from "express";
import type { Logger } from "pino";
import { FamilySpaceModel } from "../db/models.js";
import { requireSpaceRole } from "../middleware/requireSpaceRole.js";
import {
  createSpaceInviteOwnerOnly,
  deleteSpaceOwnerOnly,
  exportSpaceJsonOwnerOnly,
  InviteAndMemberError,
  linkMemberToPersonOwnerOnly,
  listSpaceMembersAndInvitesOwnerOnly,
  revokeMemberOwnerOnly,
  revokeSpaceInviteOwnerOnly,
  updateMemberRoleOwnerOnly,
} from "../services/inviteAndMemberService.js";
import {
  createSpaceAtomic,
  leaveSpace,
  listSpacesForUser,
  renameSpaceOwnerOnly,
} from "../services/spaceService.js";
import {
  addRelativeAtomic,
  archivePersonAtomic,
  createFirstPerson,
  getActiveTree,
  linkExistingRelationshipAtomic,
  listArchivedPeople,
  restorePersonAtomic,
  TreeValidationError,
  unlinkRelationshipAtomic,
  updatePersonOptimistic,
  type LifeStatus,
  type ParentChildKind,
  type RelativeRelation,
} from "../services/treeService.js";

function parsePersonBody(body: Record<string, unknown>) {
  const displayName =
    typeof body.displayName === "string" ? body.displayName : "";
  const lifeStatus = body.lifeStatus as LifeStatus;
  const birthYear =
    body.birthYear === undefined ? null : (body.birthYear as number | null);
  const deathYear =
    body.deathYear === undefined ? null : (body.deathYear as number | null);
  const place =
    typeof body.place === "string" || body.place === null ? body.place : null;

  return { displayName, lifeStatus, birthYear, deathYear, place };
}

export function createSpaceRouter(logger?: Logger): Router {
  const router = Router();

  router.get("/spaces", async (req, res, next) => {
    try {
      const result = await listSpacesForUser(req.authUser!.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/spaces", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = typeof body.name === "string" ? body.name : "";
      const result = await createSpaceAtomic(req.authUser!.id, name);
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof TreeValidationError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  });

  router.patch(
    "/spaces/:spaceId",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const name = typeof body.name === "string" ? body.name : "";
        const result = await renameSpaceOwnerOnly(
          req.spaceContext!.spaceId,
          name
        );
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/leave",
    requireSpaceRole(["owner", "editor", "viewer"]),
    async (req, res, next) => {
      try {
        const result = await leaveSpace(
          req.spaceContext!.spaceId,
          req.authUser!.id
        );
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.get(
    "/spaces/:spaceId/tree",
    requireSpaceRole(["owner", "editor", "viewer"]),
    async (req, res, next) => {
      try {
        const spaceId = req.spaceContext!.spaceId;
        const spaceDoc = await FamilySpaceModel.findById(spaceId).lean();
        if (!spaceDoc) {
          res.status(404).json({
            error: "Family space not found.",
            code: "SPACE_NOT_FOUND",
          });
          return;
        }

        const tree = await getActiveTree(spaceId);
        res.status(200).json({
          space: {
            id: spaceDoc._id.toHexString(),
            name: spaceDoc.name,
            myRole: req.spaceContext!.role,
          },
          people: tree.people,
          relationships: tree.relationships,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/people",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const result = await createFirstPerson(
          req.spaceContext!.spaceId,
          parsePersonBody(body)
        );
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.patch(
    "/spaces/:spaceId/people/:personId",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const version =
          typeof body.version === "number" ? body.version : Number.NaN;
        const personId =
          typeof req.params.personId === "string" ? req.params.personId : "";
        const result = await updatePersonOptimistic({
          familySpaceId: req.spaceContext!.spaceId,
          personId,
          version,
          ...parsePersonBody(body),
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/relationships",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const type = body.type as "parent_child" | "partner";
        const fromPersonId =
          typeof body.fromPersonId === "string" ? body.fromPersonId : "";
        const toPersonId =
          typeof body.toPersonId === "string" ? body.toPersonId : "";
        const kind = body.kind as ParentChildKind | undefined;

        const result = await linkExistingRelationshipAtomic({
          familySpaceId: req.spaceContext!.spaceId,
          type,
          fromPersonId,
          toPersonId,
          ...(kind !== undefined ? { kind } : {}),
        });
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/relatives",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const anchorPersonId =
          typeof body.anchorPersonId === "string" ? body.anchorPersonId : "";
        const relation = body.relation as RelativeRelation;
        const parentChildKind = body.parentChildKind as
          | ParentChildKind
          | undefined;
        const selectedParentIds = Array.isArray(body.selectedParentIds)
          ? body.selectedParentIds.filter(
              (id): id is string => typeof id === "string"
            )
          : undefined;

        const result = await addRelativeAtomic({
          familySpaceId: req.spaceContext!.spaceId,
          anchorPersonId,
          relation,
          ...(parentChildKind !== undefined ? { parentChildKind } : {}),
          ...(selectedParentIds !== undefined ? { selectedParentIds } : {}),
          ...parsePersonBody(body),
        });

        res.status(201).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.delete(
    "/spaces/:spaceId/relationships/:relId",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const relId =
          typeof req.params.relId === "string" ? req.params.relId : "";
        const result = await unlinkRelationshipAtomic(
          req.spaceContext!.spaceId,
          relId
        );
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/people/:personId/archive",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const version =
          typeof body.version === "number" ? body.version : Number.NaN;
        const personId =
          typeof req.params.personId === "string" ? req.params.personId : "";
        const result = await archivePersonAtomic({
          familySpaceId: req.spaceContext!.spaceId,
          personId,
          version,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.get(
    "/spaces/:spaceId/archived",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const result = await listArchivedPeople(req.spaceContext!.spaceId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/people/:personId/restore",
    requireSpaceRole(["owner", "editor"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const version =
          typeof body.version === "number" ? body.version : Number.NaN;
        const personId =
          typeof req.params.personId === "string" ? req.params.personId : "";
        const result = await restorePersonAtomic({
          familySpaceId: req.spaceContext!.spaceId,
          personId,
          version,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof TreeValidationError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.get(
    "/spaces/:spaceId/members",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const result = await listSpaceMembersAndInvitesOwnerOnly(
          req.spaceContext!.spaceId
        );
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/invites",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const email = typeof body.email === "string" ? body.email : "";
        const role = typeof body.role === "string" ? body.role : "";
        const result = await createSpaceInviteOwnerOnly({
          familySpaceId: req.spaceContext!.spaceId,
          invitedByUserId: req.authUser!.id,
          email,
          role,
          ...(logger ? { logger } : {}),
        });
        res.status(201).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.post(
    "/spaces/:spaceId/invites/:inviteId/revoke",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const inviteId =
          typeof req.params.inviteId === "string" ? req.params.inviteId : "";
        const result = await revokeSpaceInviteOwnerOnly({
          familySpaceId: req.spaceContext!.spaceId,
          inviteId,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.patch(
    "/spaces/:spaceId/members/:memberId",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const memberId =
          typeof req.params.memberId === "string" ? req.params.memberId : "";
        const body = (req.body ?? {}) as Record<string, unknown>;
        const role = typeof body.role === "string" ? body.role : "";
        const result = await updateMemberRoleOwnerOnly({
          familySpaceId: req.spaceContext!.spaceId,
          memberId,
          role,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.delete(
    "/spaces/:spaceId/members/:memberId",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const memberId =
          typeof req.params.memberId === "string" ? req.params.memberId : "";
        const result = await revokeMemberOwnerOnly({
          familySpaceId: req.spaceContext!.spaceId,
          memberId,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.patch(
    "/spaces/:spaceId/members/:memberId/person-link",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const memberId =
          typeof req.params.memberId === "string" ? req.params.memberId : "";
        const body = (req.body ?? {}) as Record<string, unknown>;
        let personId: string | null;
        if (body.personId === null) {
          personId = null;
        } else if (typeof body.personId === "string") {
          personId = body.personId;
        } else {
          res.status(400).json({
            error: "personId must be a string or null.",
            code: "VALIDATION_ERROR",
          });
          return;
        }

        const result = await linkMemberToPersonOwnerOnly({
          familySpaceId: req.spaceContext!.spaceId,
          memberId,
          personId,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.get(
    "/spaces/:spaceId/export",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const { filename, payload } = await exportSpaceJsonOwnerOnly(
          req.spaceContext!.spaceId
        );
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${filename}"`
        );
        res.status(200).json(payload);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  router.delete(
    "/spaces/:spaceId",
    requireSpaceRole(["owner"]),
    async (req, res, next) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const confirmName =
          typeof body.confirmName === "string" ? body.confirmName : "";
        const result = await deleteSpaceOwnerOnly({
          familySpaceId: req.spaceContext!.spaceId,
          confirmName,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof InviteAndMemberError) {
          res.status(err.statusCode).json({ error: err.message, code: err.code });
          return;
        }
        next(err);
      }
    }
  );

  return router;
}
