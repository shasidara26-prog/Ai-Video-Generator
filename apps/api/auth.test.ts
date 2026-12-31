import { Project, VideoVersion, backfillProjectSummaries } from "./projects.ts";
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
  Workspace,
  MemberAction,
  Invitation,
  OneTimeToken,
  digest,
  Session,
} from "./identity.ts";

test("auth and account recovery", { timeout: 30000 }, async (t) => {
  const uri = process.env.MONGODB_URI;
  assert.ok(
    uri && /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//.test(uri),
    "Set a local replica set URI",
  );
  const dbName = "auth_test_" + randomToken();
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 4000 });
  const origin = "http://127.0.0.1:3000";
  let deliver: (value: string) => void | Promise<void>;
  const links: string[] = [];
  let hold: ((url: string) => Promise<void>) | undefined;

  const server = createApp(() => "connected", {
    origin,
    deliverInvite: async (address, url) => {
      if (hold) return hold(url);
      if (address === "fail@example.com") throw Error("Delivery failed");
      links.push(url);
    },
    deliverReset: async (address, url) => {
      await deliver(address + " " + url);
    },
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
      method: path.startsWith("invitations/")
        ? "DELETE"
        : body
          ? path === "me"
            ? "PATCH"
            : "POST"
          : "GET",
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
  const draftHeaders = { ...headers, "idempotency-key": randomToken() };
  const draft = {
    title: " Alpine light ",
    brief: {
      inputType: "topic",
      content: "Why are the peaks pink?",
      audience: "Beginners",
      sources: [{ id: "ref1", source: "Notes", excerpt: "a".repeat(8000) }],
      settings: {
        aspectRatio: "9:16",
        style: "animated_diagram",
        targetSeconds: 45,
        voiceId: "none",
        subtitles: true,
      },
    },
  };
  assert.equal(
    (await request("projects", draft, { ...draftHeaders, "x-csrf-token": "" }))
      .status,
    403,
  );
  for (const bad of [
    { ...draft, workspaceId: profile.id },
    { ...draft, title: " " },
    { ...draft, brief: { ...draft.brief, content: " " } },
  ]) {
    assert.equal((await request("projects", bad, draftHeaders)).status, 400);
  }
  const saves = await Promise.all([
    request("projects", draft, draftHeaders),
    request("projects", draft, draftHeaders),
  ]);
  assert.deepEqual(
    saves.map((r) => r.status),
    [201, 201],
  );
  const receipt = await saves[0].json();
  assert.deepEqual(await saves[1].json(), receipt);
  assert.equal(receipt.title, "Alpine light");
  assert.equal(
    (await request("projects", { ...draft, title: "Changed" }, draftHeaders))
      .status,
    409,
  );
  const owner = await Workspace.findOne({ ownerId: profile.id }).orFail();
  assert.equal(await Project.countDocuments(), 1);
  assert.equal(await VideoVersion.countDocuments(), 1);
  const snapshot = await VideoVersion.findOne({
    workspaceId: owner.id,
    projectId: receipt.id,
    revision: 1,
  }).orFail();
  assert.deepEqual(snapshot.brief, draft.brief);
  const summary = await Project.findById(receipt.id).orFail();
  assert.equal(summary.aspectRatio, "9:16");
  assert.equal(summary.targetSeconds, 45);
  // Simulate an F25 draft, then repeat startup without changing the sort timestamp.
  await Project.collection.updateOne(
    { _id: summary._id },
    { $unset: { aspectRatio: "", targetSeconds: "" } },
  );
  await backfillProjectSummaries();
  await backfillProjectSummaries();
  const indexes = await Project.collection.indexes();
  for (const key of [
    { workspaceId: 1, title: 1, _id: 1 },
    { workspaceId: 1, aspectRatio: 1, title: 1, _id: 1 },
  ]) {
    const index = indexes.find(
      (entry) => JSON.stringify(entry.key) === JSON.stringify(key),
    );
    assert.equal(index?.collation?.locale, "en");
    assert.equal(index?.collation?.strength, 2);
  }
  assert.ok(
    indexes.some(
      (entry) => entry.key.aspectRatio === 1 && entry.key.updatedAt === -1,
    ),
  );
  const library = async (query = "") => {
    const response = await request("projects" + query, undefined, headers);
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await request("projects")).status, 409);
  assert.equal(
    (await request("projects", undefined, { ...headers, cookie: "" })).status,
    401,
  );
  assert.deepEqual((await library()).items, [
    { ...receipt, aspectRatio: "9:16", targetSeconds: 45 },
  ]);
  for (const title of ["Zinc [1]", "amber", "amber"]) {
    const created = await request(
      "projects",
      {
        title,
        brief: {
          ...draft.brief,
          settings: { ...draft.brief.settings, aspectRatio: "16:9" },
        },
      },
      { ...headers, "idempotency-key": randomToken() },
    );
    assert.equal(created.status, 201);
  }
  assert.equal((await library("?q=ZINC%20%5B1%5D")).items.length, 1);
  assert.equal((await library("?q=.*")).items.length, 0);
  assert.equal((await library("?format=16:9")).items.length, 3);
  assert.deepEqual(
    (await library("?sort=title&format=16:9")).items.map(
      (item: { title: string }) => item.title,
    ),
    ["amber", "amber", "Zinc [1]"],
  );
  assert.equal((await library("?sort=oldest")).items[0].id, receipt.id);
  const firstPage = await library("?sort=title&limit=2");
  const secondPage = await library(
    "?sort=title&limit=2&cursor=" + firstPage.nextCursor,
  );
  const rows = [...firstPage.items, ...secondPage.items];
  assert.deepEqual(
    rows.map((item) => item.title),
    ["Alpine light", "amber", "amber", "Zinc [1]"],
  );
  assert.equal(new Set(rows.map((item) => item.id)).size, 4);
  assert.equal(secondPage.nextCursor, undefined);
  for (const query of [
    "?cursor=invalid",
    "?limit=101",
    "?format=other",
    "?cursor=" + firstPage.nextCursor,
    "?workspaceId=wrong",
  ]) {
    assert.equal(
      (await request("projects" + query, undefined, headers)).status,
      400,
    );
  }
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
  const forgot = "auth/forgot-password",
    reset = "auth/reset-password";
  async function issue() {
    const mail = new Promise<string>((resolve) => {
      deliver = resolve;
    });
    const response = await request(forgot, { email: email.toUpperCase() });
    assert.equal(response.status, 204);
    assert.equal(await response.text(), "");
    const delivered = await Promise.race([
      mail,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(Error("Missing reset delivery")), 3000).unref(),
      ),
    ]);
    const prefix = email + " " + origin + "/reset-password#";
    assert.ok(delivered.startsWith(prefix));
    const token = delivered.slice(prefix.length);
    assert.ok(await OneTimeToken.exists({ digest: digest(token) }));
    return { token, password: randomToken() };
  }
  assert.equal(
    (await request(forgot, { email: "missing@example.com" })).status,
    204,
  );
  const check = (value: { token: string }) =>
    request("auth/validate-reset", { token: value.token });
  assert.equal((await request(forgot, { email: "user@example" })).status, 400);
  const beforeChange = await issue();
  assert.equal((await check(beforeChange)).status, 204);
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
  assert.equal((await request(reset, beforeChange)).status, 410);
  const expiredReset = await issue();
  await OneTimeToken.updateOne({}, { $set: { expiresAt: new Date(0) } });
  assert.equal((await check(expiredReset)).status, 410);
  assert.equal((await request(reset, expiredReset)).status, 410);
  const replaced = await issue();
  const valid = await issue();
  assert.equal((await request(reset, replaced)).status, 410);
  assert.equal(
    (await request(reset, { ...valid, password: " ".repeat(12) })).status,
    400,
  );
  assert.equal((await check(valid)).status, 204);
  const preReset = { ...jar };
  const results = await Promise.all([
    request(reset, valid),
    request(reset, valid),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 410]);
  assert.equal(await Session.countDocuments({ userId: profile.id }), 0);
  const success = results.find((r) => r.status === 204)!;
  assert.equal(success.headers.get("X-Session-Cleared"), "true");
  assert.equal(jar.forma_access, "forma_access=");
  jar = preReset;
  assert.equal((await request("me")).status, 401);
  assert.equal((await request(reset, valid)).status, 410);
  assert.equal((await request("auth/login", credentials)).status, 401);
  credentials.password = valid.password;
  assert.equal((await request("auth/login", credentials)).status, 200);
  // Hold the first delivery open while a second request is accepted.
  const primary = { ...jar };
  const other = "alternate@example.com";
  const adminHeaders = { ...headers, "idempotency-key": randomToken() };
  const create = (address: string, key = randomToken()) =>
    request(
      "invitations",
      { email: address },
      { ...headers, "idempotency-key": key },
    );
  assert.equal((await request("invitations")).status, 409);
  assert.equal((await create(email)).status, 409);
  assert.equal((await create("fail@example.com")).status, 503);
  assert.equal(
    await Invitation.countDocuments({ emailNormalized: "fail@example.com" }),
    0,
  );
  for (const failDelivery of [true, false]) {
    const address = "blocked@example.com";
    const key = randomToken();
    let start!: (url: string) => void, releaseDelivery!: () => void;
    const started = new Promise<string>((resolve) => {
      start = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      releaseDelivery = resolve;
    });
    hold = async (url) => {
      start(url);
      await gate;
      if (failDelivery) throw Error("Delivery failed");
    };
    const original = create(address, key);
    const url = await started;
    const duplicate = await create(address, key);
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, "DELIVERY_IN_PROGRESS");
    assert.deepEqual(
      (await (await request("invitations", undefined, headers)).json()).items,
      [],
    );
    assert.equal(
      (await request("auth/invitation", { token: url.split("#")[1] })).status,
      410,
    );
    releaseDelivery();
    const delivered = await original;
    assert.equal(delivered.status, failDelivery ? 503 : 201);
    hold = undefined;
    if (failDelivery) {
      assert.equal(
        await Invitation.countDocuments({ emailNormalized: address }),
        0,
      );
    } else {
      const receipt = await delivered.json();
      assert.deepEqual(await (await create(address, key)).json(), receipt);
      assert.equal(
        (await request("invitations/" + receipt.id, undefined, headers)).status,
        204,
      );
    }
  }
  const raced = await Promise.all([
    create("race@example.com"),
    create("RACE@example.com"),
  ]);
  assert.deepEqual(raced.map((r) => r.status).sort(), [201, 409]);
  assert.equal(
    (await raced.find((r) => r.status === 409)!.json()).error.code,
    "INVITATION_PENDING",
  );
  const winner = await raced.find((r) => r.status === 201)!.json();
  assert.equal(links.length, 1);
  links.length = 0;
  assert.equal(
    (await request("invitations/" + winner.id, undefined, headers)).status,
    204,
  );
  const created = await request("invitations", { email: other }, adminHeaders);
  assert.equal(created.status, 201);
  const item = await created.json();
  assert.deepEqual(Object.keys(item).sort(), [
    "email",
    "expiresAt",
    "id",
    "state",
  ]);
  assert.deepEqual(
    await (await request("invitations", { email: other }, adminHeaders)).json(),
    item,
  );
  assert.equal(links.length, 1);
  assert.equal(
    (
      await request(
        "invitations",
        { email: "another@example.com" },
        adminHeaders,
      )
    ).status,
    409,
  );
  assert.equal((await create(other.toUpperCase())).status, 409);
  assert.equal((await create("second@example.com")).status, 201);
  const page = await (
    await request("invitations?limit=1", undefined, headers)
  ).json();
  assert.equal(page.items.length, 1);
  assert.deepEqual(
    (
      await (
        await request(
          "invitations?cursor=" + page.nextCursor,
          undefined,
          headers,
        )
      ).json()
    ).items,
    [item],
  );
  const revoke = "invitations/" + page.items[0].id;
  assert.equal(
    (await request(revoke, undefined, { ...headers, "x-csrf-token": "bad" }))
      .status,
    403,
  );
  assert.equal((await request(revoke, undefined, headers)).status, 204);
  assert.equal(
    (await request("auth/invitation", { token: links[1].split("#")[1] }))
      .status,
    410,
  );
  const otherInvite = links[0].split("#")[1];
  assert.equal(
    (
      await request("auth/register", {
        token: otherInvite,
        password,
        displayName: "Alternate",
      })
    ).status,
    200,
  );
  assert.equal((await request("invitations", undefined, headers)).status, 403);
  assert.equal((await create("denied@example.com")).status, 403);
  assert.equal((await request(revoke, undefined, headers)).status, 403);
  const creatorJar = { ...jar };
  const creator = await (await request("me")).json();
  assert.equal((await request("projects", draft, draftHeaders)).status, 409);
  const creatorDraft = await request("projects", draft, {
    ...draftHeaders,
    "x-profile-id": creator.id,
  });
  assert.equal(creatorDraft.status, 201);
  const otherId = (await creatorDraft.json()).id;
  assert.notEqual(otherId, receipt.id);
  assert.equal(
    await Project.exists({ _id: otherId, workspaceId: owner.id }),
    null,
  );
  const creatorHeaders = { "x-profile-id": creator.id };
  const own = await (
    await request("projects", undefined, creatorHeaders)
  ).json();
  assert.equal(own.items.length, 1);
  assert.equal(own.items[0].id, otherId);
  assert.equal((await request("projects", undefined, headers)).status, 409);
  assert.equal(
    (
      await request(
        "projects?sort=title&cursor=" + firstPage.nextCursor,
        undefined,
        creatorHeaders,
      )
    ).status,
    400,
  );
  const users = "admin/users";
  const status = users + "/" + creator.id + "/status";
  const endSessions = users + "/" + creator.id + "/revoke-sessions";
  const disable = { status: "disabled", reason: "Access under review" };
  const enable = { status: "active", reason: "Approved" };
  const adminAction = () => ({ ...headers, "idempotency-key": randomToken() });
  assert.equal((await request(users, undefined, headers)).status, 403);
  assert.equal((await request(status, disable, adminAction())).status, 403);
  jar = primary;
  assert.equal((await request(users)).status, 409);
  const directory = await (
    await request(users + "?limit=1", undefined, headers)
  ).json();
  assert.equal(directory.items.length, 1);
  assert.deepEqual(Object.keys(directory.items[0]).sort(), [
    "displayName",
    "email",
    "id",
    "role",
    "status",
  ]);
  assert.equal(
    (
      await (
        await request(
          users + "?cursor=" + directory.nextCursor,
          undefined,
          headers,
        )
      ).json()
    ).items.length,
    1,
  );
  assert.equal(
    (
      await request(
        users + "/" + profile.id + "/status",
        disable,
        adminAction(),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(status, disable, {
        ...adminAction(),
        "x-csrf-token": "wrong",
      })
    ).status,
    403,
  );
  assert.equal(
    (await request(status, { ...disable, reason: " " }, adminAction())).status,
    400,
  );
  assert.equal(
    (await request(status, { ...disable, role: "admin" }, adminAction()))
      .status,
    400,
  );
  for (const reason of [
    "x",
    "  abcd  ",
    "x".repeat(301),
    "x".repeat(300) + " ",
  ]) {
    assert.equal(
      (await request(status, { ...disable, reason }, adminAction())).status,
      400,
    );
  }
  const resetMessage = new Promise<string>((resolve) => {
    deliver = resolve;
  });
  assert.equal((await request(forgot, { email: other })).status, 204);
  const resetBeforeRevocation = { token: (await resetMessage).split("#")[1] };
  assert.equal((await check(resetBeforeRevocation)).status, 204);
  const onceKey = adminAction();
  const attempts = await Promise.all([
    request(endSessions.toUpperCase(), {}, onceKey),
    request(endSessions, {}, onceKey),
  ]);
  assert.deepEqual(
    attempts.map((r) => r.status),
    [204, 204],
  );
  assert.equal(await MemberAction.countDocuments({ target: creator.id }), 1);
  assert.equal((await check(resetBeforeRevocation)).status, 410);
  assert.equal(
    (
      await request(reset, {
        ...resetBeforeRevocation,
        password: randomToken(),
      })
    ).status,
    410,
  );
  assert.equal((await request(status, disable, onceKey)).status, 409);
  jar = creatorJar;
  assert.equal((await request("me")).status, 401);
  assert.equal((await request("auth/refresh", {})).status, 401);
  assert.equal(
    (await request("auth/login", { email: other, password })).status,
    200,
  );
  const afterRevoke = { ...jar };
  jar = primary;
  assert.equal((await request(endSessions, {}, onceKey)).status, 204);
  jar = afterRevoke;
  assert.equal((await request("me")).status, 200);
  jar = primary;
  // Race two independent admins, reverse the winner's change using the
  // other admin, then retry the original request without repeating it.
  jar = {};
  await request("auth/csrf");
  const secondAdmin = await request("auth/register", {
    token: await invite("admin-two@example.com", "admin"),
    password: randomToken(),
    displayName: "Second admin",
  });
  assert.equal(secondAdmin.status, 200);
  const adminTwo = {
    "x-profile-id": (await secondAdmin.json()).user.id,
    cookie: Object.values(jar).join("; "),
    "x-csrf-token": jar.forma_csrf.split("=")[1],
    "idempotency-key": randomToken(),
  };
  jar = primary;
  const actors = [adminAction(), adminTwo];
  const competingStatus = await Promise.all(
    actors.map((actor) => request(status, disable, actor)),
  );
  assert.deepEqual(competingStatus.map((r) => r.status).sort(), [200, 409]);
  const index = competingStatus.findIndex((r) => r.ok);
  assert.equal((await competingStatus[index].json()).status, "disabled");
  assert.equal(
    (await competingStatus[1 - index].json()).error.code,
    "STATUS_CHANGED",
  );
  assert.ok(
    await Workspace.exists({ ownerId: creator.id, state: "suspended" }),
  );
  jar = afterRevoke;
  assert.equal((await request("me")).status, 401);
  assert.equal(
    (await request("auth/login", { email: other, password })).status,
    401,
  );
  jar = primary;
  const reverse = { ...actors[1 - index], "idempotency-key": randomToken() };
  assert.equal(
    (await request(status, { ...enable, reason: "a".repeat(300) }, reverse))
      .status,
    200,
  );
  const replay = await request(status, disable, actors[index]);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).status, "active");
  assert.equal(await MemberAction.countDocuments({ target: creator.id }), 3);
  assert.ok(await Workspace.exists({ ownerId: creator.id, state: "active" }));
  jar = afterRevoke;
  assert.equal((await request("me")).status, 401);
  assert.equal(
    (await request("auth/login", { email: other, password })).status,
    200,
  );
  jar = primary;

  assert.deepEqual(
    (await (await request("invitations", undefined, headers)).json()).items,
    [],
  );
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  let received!: (value: string) => void;
  const first = new Promise<string>((resolve) => {
    received = resolve;
  });
  deliver = async (value) => {
    received(value);
    await blocked;
  };
  assert.equal((await request(forgot, { email: other })).status, 204);
  const firstToken = (await first).split("#")[1];
  const second = new Promise<string>((resolve) => {
    deliver = resolve;
  });
  assert.equal(
    (await request(forgot, { email: other.toUpperCase() })).status,
    204,
  );
  assert.equal((await check({ token: firstToken })).status, 204);
  release();
  const lastToken = (await second).split("#")[1];
  assert.equal((await check({ token: firstToken })).status, 410);
  const recovered = await request(reset, {
    token: lastToken,
    password: randomToken(),
  });
  assert.equal(recovered.status, 204);
  assert.equal(recovered.headers.has("X-Session-Cleared"), false);
  assert.equal(recovered.headers.has("set-cookie"), false);
  assert.equal((await (await request("me")).json()).id, profile.id);
  await User.updateOne({ _id: profile.id }, { $set: { status: "disabled" } });
  assert.equal((await request(forgot, { email })).status, 204);
  assert.equal((await request(forgot, { email })).status, 429);
  assert.equal((await request("auth/login", credentials)).status, 401);
});
