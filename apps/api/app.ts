import express from "express";

export function createApp(
  database: () => "disabled" | "connected" | "unavailable",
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
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });
  return app;
}
