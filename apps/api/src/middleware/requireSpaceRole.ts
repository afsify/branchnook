import type { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import { MembershipModel } from "../db/models.js";
import type { SpaceRole } from "./requireAuth.js";

export function requireSpaceRole(allowedRoles: readonly SpaceRole[]) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = req.authUser?.id;
      if (!userId) {
        res.status(401).json({
          error: "Authentication required.",
          code: "UNAUTHORIZED",
        });
        return;
      }

      const rawSpaceId = req.params.spaceId;
      if (typeof rawSpaceId !== "string" || !Types.ObjectId.isValid(rawSpaceId)) {
        res.status(400).json({
          error: "Invalid spaceId.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const spaceId = new Types.ObjectId(rawSpaceId);
      const membership = await MembershipModel.findOne({
        familySpaceId: spaceId,
        userId,
        status: "active",
      }).lean();

      if (!membership) {
        res.status(403).json({
          error: "You do not have access to this family space.",
          code: "FORBIDDEN",
        });
        return;
      }

      const role = membership.role as SpaceRole;
      if (!allowedRoles.includes(role)) {
        res.status(403).json({
          error: "You do not have permission for this action.",
          code: "FORBIDDEN",
        });
        return;
      }

      req.spaceContext = { spaceId, role };
      next();
    } catch (err) {
      next(err);
    }
  };
}
