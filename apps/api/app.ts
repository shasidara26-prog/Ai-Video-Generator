import type { InviteDelivery } from "./invitations.ts";
import express from "express";

import { authRouter, type ResetDelivery } from "./auth.ts";
export function createApp(
  database: () => "disabled" | "connected" | "unavailable",
  auth?: {
    secret: string;
    origin: string;
    deliverReset?: ResetDelivery;
    deliverInvite?: InviteDelivery;
  },
) {
  const app = express();
  app.disable("x-powered-by");
  app.get("/api/v1/health", (_req, res) => {
    const mongo = database();
    res
      .set("Cache-Control", "no-store")
      .status(mongo === "unavailable" ? 503 : 200)
      .json({ status: mongo === "unavailable" ? "degraded" : "ok", mongo });
  });
  if (auth)
    app.post("/api/v1/projects", express.json({ limit: "768kb" }), ((
      error,
      _req,
      res,
      next,
    ) => {
      if (error.status === 413 || error.status === 400)
        res.status(error.status).json({ error: { code: "INVALID_INPUT" } });
      else next(error);
    }) as express.ErrorRequestHandler);
  if (auth)
    app.use(
      "/api/v1",
      express.json({ limit: "8kb" }),
      authRouter(
        auth.secret,
        auth.origin,
        auth.deliverReset,
        auth.deliverInvite,
      ),
    );
  else
    app.use(
      [
        "/api/v1/auth",
        "/api/v1/me",
        "/api/v1/projects",
        "/api/v1/admin/users",
        "/api/v1/invitations",
      ],
      (_req, res) => {
        res.status(503).json({ error: { code: "AUTH_UNAVAILABLE" } });
      },
    );
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });
  return app;
}
