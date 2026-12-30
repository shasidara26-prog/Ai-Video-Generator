import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import mongoose from "mongoose";
import { createApp } from "./app.ts";
import {
  invite,
  prepareIdentity,
  randomToken,
  User,
  Invitation,
  Session,
} from "./identity.ts";

test("invitation, session rotation, replay, logout and account suspension", async (t) => {
  const uri = process.env.MONGODB_URI;
  assert.ok(
    uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//.test(uri),
    "Set a local replica set URI",
  );
  const dbName = "auth_test_" + randomToken();
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 4000 });
  const origin = "http://127.0.0.1:3000";
  const server = createApp(() => "connected", {
    origin,
    secret: randomToken(),
  }).listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    try {
      if (mongoose.connection.name === dbName)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await once(server, "listening");
  await prepareIdentity();
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = "http://127.0.0.1:" + addr.port + "/api/v1/";
  let jar: Record<string, string> = {};
  async function request(
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ) {
    const response = await fetch(base + path, {
      method: body ? (path === "me" ? "PATCH" : "POST") : "GET",
      headers: {
        origin,
        cookie: Object.values(jar).join("; "),
        "content-type": "application/json",
        "x-csrf-token": jar.forma_csrf?.split("=")[1] || "",
        ...headers,
      },
      body: JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie()) {
      assert.match(cookie, /HttpOnly/);
      jar[cookie.split("=")[0]] = cookie.split(";")[0];
    }
    return response;
  }
  const email = "test@example.com",
    password = randomToken();
  const credentials = { email, password };
  assert.equal((await request("auth/login", credentials)).status, 403);
  await request("auth/csrf");
  assert.equal(
    (
      await request("auth/login", credentials, {
        origin: "https://other.example",
      })
    ).status,
    403,
  );
  const expired = await invite(email, "creator");
  await Invitation.updateOne({}, { $set: { expiresAt: new Date(0) } });
  assert.equal(
    (await request("auth/invitation", { token: expired })).status,
    410,
  );
  assert.equal(
    (
      await request("auth/register", {
        token: expired,
        password,
        displayName: "Expired",
      })
    ).status,
    410,
  );
  const token = await invite(email, "admin");
  const registration = { token, password, displayName: "Local Test" };
  for (const invalid of ["short", " ".repeat(12), "a".repeat(257)]) {
    assert.equal(
      (await request("auth/register", { ...registration, password: invalid }))
        .status,
      400,
    );
  }
  assert.equal((await request("auth/register", registration)).status, 200);
  assert.equal((await request("auth/register", registration)).status, 410);
  const profile = await (await request("me")).json();
  assert.equal(profile.role, "admin");
  assert.equal(profile.passwordHash, undefined);
  const headers = { "x-profile-id": profile.id };
  const edits = {
    displayName: "  Maya Patel  ",
    zone: "Asia/Kolkata",
    emailReminders: true,
  };
  assert.equal(
    (await request("me", edits, { "x-csrf-token": "wrong" })).status,
    403,
  );
  assert.equal(
    (await request("me", edits, { "x-profile-id": "different" })).status,
    409,
  );
  assert.equal((await request("me", edits)).status, 409);
  assert.equal(
    (await request("me", edits, { "x-profile-id": "" })).status,
    409,
  );
  assert.deepEqual(await (await request("me")).json(), profile);
  for (const invalid of [
    {},
    { role: "creator" },
    { email: "new@example.com" },
    { displayName: "  " },
    { zone: "Unknown/Place" },
    { emailReminders: "false" },
  ]) {
    assert.equal((await request("me", invalid, headers)).status, 400);
  }
  const saved = await request("me", edits, { "x-profile-id": profile.id });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), {
    ...profile,
    ...edits,
    displayName: "Maya Patel",
  });
  assert.equal(
    (await request("me", { emailReminders: false }, headers)).status,
    200,
  );
  assert.deepEqual(await (await request("me")).json(), {
    ...profile,
    displayName: "Maya Patel",
    zone: "Asia/Kolkata",
  });
  assert.equal((await User.findById(profile.id))?.displayName, "Maya Patel");
  const old = { ...jar };
  const race = await Promise.all([
    request("auth/refresh", {}),
    request("auth/refresh", {}),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  const loser = race.find((r) => r.status === 409)!;
  assert.deepEqual(loser.headers.getSetCookie(), []);
  assert.equal((await loser.json()).error.code, "REFRESH_IN_PROGRESS");
  assert.equal((await request("me")).status, 200);
  await Session.updateOne(
    { userId: profile.id },
    { $set: { rotatedAt: new Date(Date.now() - 10000) } },
  );
  const current = { ...jar };
  assert.notEqual(old.forma_refresh, current.forma_refresh);
  jar = old;
  assert.equal((await request("auth/refresh", {})).status, 401);
  jar = current;
  assert.equal((await request("me")).status, 401);
  assert.equal(
    (await request("auth/login", { email, password: "incorrect" })).status,
    401,
  );
  assert.equal((await request("auth/login", credentials)).status, 200);
  assert.equal((await (await request("me")).json()).zone, "Asia/Kolkata");
  const beforeLogout = { ...jar };
  assert.equal((await request("auth/logout", {})).status, 204);
  assert.equal(jar.forma_access, "forma_access=");
  jar = beforeLogout;
  assert.equal((await request("me", edits)).status, 401);
  assert.equal((await request("me")).status, 401);
  assert.equal((await request("auth/refresh", {})).status, 401);
  // Same proxy address, distinct normalized accounts. Invalid bodies avoid hashing.
  for (let i = 0; i < 15; i++) {
    assert.equal(
      (await request("auth/login", { email: "other@example.com" })).status,
      400,
    );
  }
  assert.equal(
    (
      await request(
        "auth/login",
        { email: " OTHER@example.com " },
        { "x-forwarded-for": "192.0.2.1" },
      )
    ).status,
    429,
  );
  assert.equal((await request("auth/login", credentials)).status, 200);
  const path = "auth/change-password";
  const change = { currentPassword: password, newPassword: randomToken() };
  const secondSession = { ...jar };
  assert.equal((await request("auth/login", credentials)).status, 200);
  const firstSession = { ...jar };
  assert.equal(
    (await request(path, change, { ...headers, "x-csrf-token": "bad" })).status,
    403,
  );
  assert.equal(
    (await request(path, change, { "x-profile-id": "someone-else" })).status,
    409,
  );
  assert.equal(
    (await request(path, { ...change, newPassword: " ".repeat(12) }, headers))
      .status,
    400,
  );
  assert.equal(
    (await request(path, { ...change, newPassword: password }, headers)).status,
    400,
  );
  const rejected = await request(
    path,
    { ...change, currentPassword: "wrong" },
    headers,
  );
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).error.code, "INCORRECT_PASSWORD");
  assert.equal((await request("me")).status, 200);
  const competing = await Promise.all([
    request(path, change, headers),
    request(path, change, headers),
  ]);
  assert.deepEqual(competing.map((r) => r.status).sort(), [204, 401]);
  assert.equal(jar.forma_access, "forma_access=");
  assert.equal(jar.forma_refresh, "forma_refresh=");
  assert.equal(await Session.countDocuments({ userId: profile.id }), 0);
  for (const oldSession of [firstSession, secondSession]) {
    jar = oldSession;
    assert.equal((await request("me")).status, 401);
    assert.equal((await request("auth/refresh", {})).status, 401);
    assert.equal((await request(path, change, headers)).status, 401);
  }
  assert.equal((await request("auth/login", credentials)).status, 401);
  credentials.password = change.newPassword;
  assert.equal((await request("auth/login", credentials)).status, 200);
  assert.equal((await request(path, change, headers)).status, 429);
  await User.updateOne({}, { $set: { status: "disabled" } });
  assert.equal((await request("auth/login", credentials)).status, 401);
});
