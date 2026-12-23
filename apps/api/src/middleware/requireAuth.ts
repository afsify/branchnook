import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import type { Types } from "mongoose";
import type { AuthInstance } from "../auth/auth.js";

export type SpaceRole = "owner" | "editor" | "viewer";

declare module "express-serve-static-core" {
  interface Request {
    authUser?: { id: string; email: string };
    spaceContext?: { spaceId: Types.ObjectId; role: SpaceRole };
  }
}

export function requireAuth(auth: AuthInstance) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });

      if (!session || !session.user?.emailVerified) {
        res.status(401).json({
          error: "Authentication required.",
          code: "UNAUTHORIZED",
        });
        return;
      }

      req.authUser = { id: session.user.id, email: session.user.email };
      next();
    } catch (err) {
      next(err);
    }
  };
}
