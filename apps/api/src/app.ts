import { toNodeHandler } from "better-auth/node";
import express, { type Express } from "express";
import mongoose from "mongoose";
import type { Logger } from "pino";
import type { AuthInstance } from "./auth/auth.js";
import { noStoreCacheControl } from "./middleware/cacheControl.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { createInviteRouter } from "./routes/inviteRoutes.js";
import { createSpaceRouter } from "./routes/spaceRoutes.js";

export function createApp(auth?: AuthInstance, logger?: Logger): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use((_req, res, next) => {
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.get("/api/healthz", (_req, res) => {
    res.status(200).json({
      ok: true,
      service: "branchnook-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/readyz", noStoreCacheControl, (_req, res) => {
    const isUp = mongoose.connection.readyState === 1;
    res.status(isUp ? 200 : 503).json({
      ok: isUp,
      db: isUp ? "up" : "down",
    });
  });

  if (auth) {
    app.use("/api/auth", noStoreCacheControl);
    // Mount Better Auth handler BEFORE express.json() on Express v4.
    app.all("/api/auth/*", toNodeHandler(auth));
  }

  app.use(express.json({ limit: "64kb" }));

  if (auth) {
    app.use(
      "/api",
      noStoreCacheControl,
      requireAuth(auth),
      createInviteRouter(),
      createSpaceRouter(logger)
    );
  } else {
    app.use("/api", noStoreCacheControl, (_req, res) => {
      res.status(401).json({
        error: "Authentication required.",
        code: "UNAUTHORIZED",
      });
    });
  }

  return app;
}
