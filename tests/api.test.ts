import { readHealth } from "../apps/web/app/status/health.ts";
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../apps/api/app.ts";
import { apiConfig, workerConfig } from "../packages/runtime/index.ts";

test("validate local settings", () => {
  assert.equal(apiConfig.parse({}).API_PORT, 4000);
  assert.equal(apiConfig.safeParse({ API_PORT: 70000 }).success, false);
  assert.equal(
    workerConfig.safeParse({ REDIS_URL: "https://example.com" }).success,
    false,
  );
});
test("API distinguishes optional and disconnected MongoDB", async () => {
  let state: "disabled" | "connected" | "unavailable" = "disabled";
  const server = createApp(() => state).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr !== "string");
    const base = "http://127.0.0.1:" + addr.port + "/api/v1";
    for (state of ["disabled", "connected", "unavailable"] as const) {
      const response = await fetch(base + "/health");
      assert.equal(response.status, state === "unavailable" ? 503 : 200);
      assert.deepEqual(await readHealth(response), {
        mongo: state,
        degraded: state === "unavailable",
      });
    }
    assert.equal((await fetch(base + "/missing")).status, 404);
  } finally {
    server.close();
  }
});

test("status rejects errors and never treats 503 as healthy", async () => {
  const body = { mongo: "connected", status: "ok" };
  assert.equal(
    (await readHealth(Response.json(body, { status: 503 }))).degraded,
    true,
  );
  await assert.rejects(readHealth(Response.json(body, { status: 500 })));
});

test("profile writes use access cookies and require account and CSRF headers", () => {
  const spec = JSON.parse(
    readFileSync(new URL("../docs/openapi.json", import.meta.url), "utf8"),
  );
  assert.equal(
    spec.components.securitySchemes.accessCookie.name,
    "forma_access",
  );
  for (const operation of [
    spec.paths["/me"].patch,
    spec.paths["/auth/change-password"].post,
  ]) {
    assert.deepEqual(operation.security ?? spec.security, [
      { accessCookie: [] },
    ]);
    assert.equal(operation["x-access"], "creator");
    for (const name of ["X-Profile-Id", "X-CSRF-Token"]) {
      assert.ok(
        operation.parameters.some(
          (p: { in: string; name: string; required: boolean }) =>
            p.in === "header" && p.name === name && p.required,
        ),
      );
    }
  }
});

test("create project contract exposes only pilot settings", () => {
  const spec = JSON.parse(
    readFileSync(new URL("../docs/openapi.json", import.meta.url), "utf8"),
  );
  const request =
    spec.paths["/projects"].post.requestBody.content["application/json"].schema;
  const brief =
    spec.components.schemas[request.properties.brief.$ref.split("/").pop()];
  const settings = brief.properties.settings;
  assert.equal(settings.additionalProperties, false);
  assert.deepEqual(Object.keys(settings.properties).sort(), [
    "aspectRatio",
    "style",
    "subtitles",
    "targetSeconds",
    "voiceId",
  ]);
  assert.deepEqual(settings.properties.voiceId.enum, [
    "nPczCjzI2devNBz1zQrb",
    "none",
  ]);
});
