import { Router } from "express";
import {
  acceptSpaceInviteAtomic,
  InviteAndMemberError,
} from "../services/inviteAndMemberService.js";

export function createInviteRouter(): Router {
  const router = Router();

  router.post("/invites/accept", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const token = typeof body.token === "string" ? body.token : "";
      const userId = req.authUser?.id ?? "";
      const userEmail = req.authUser?.email ?? "";

      if (!userId || !userEmail) {
        res.status(401).json({
          error: "Authentication required.",
          code: "UNAUTHORIZED",
        });
        return;
      }

      const result = await acceptSpaceInviteAtomic({
        token,
        userId,
        userEmail,
      });
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof InviteAndMemberError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  });

  return router;
}
