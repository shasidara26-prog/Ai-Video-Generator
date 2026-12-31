import { createDraft, libraryQuery, listProjects } from "./projects.ts";
import { projectInput } from "../../packages/runtime/project.ts";
import { memberRoutes } from "./members.ts";
import { invitationRoutes, type InviteDelivery } from "./invitations.ts";
import { resetLifetime } from "./reset-mail.ts";
import {
  Router,
  type Request,
  type Response,
  type ErrorRequestHandler,
} from "express";
import { rateLimit } from "express-rate-limit";
import { parse } from "cookie";
import { SignJWT, jwtVerify } from "jose";
import mongoose from "mongoose";
import { z } from "zod";
import {
  digest,
  email,
  hashPassword,
  verifyPassword,
  randomToken,
  User,
  Workspace,
  Invitation,
  OneTimeToken,
  Session,
} from "./identity.ts";

const accessMs = 10 * 60 * 1000,
  refreshMs = 7 * 86400000;
const login = z.strictObject({ email, password: z.string().min(1).max(256) });
const link = z.strictObject({ token: z.string().regex(/^[\w-]{43}$/) });
const displayName = z.string().trim().min(1).max(80);
const preferences = z
  .strictObject({
    displayName: displayName.optional(),
    zone: z
      .string()
      .max(100)
      .regex(/^[A-Za-z][A-Za-z0-9_+./-]*$/)
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      })
      .optional(),
    emailReminders: z.boolean().optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0);
const newPassword = z.string().min(12).max(256).regex(/\S/);
const passwordChange = z
  .strictObject({
    currentPassword: login.shape.password,
    newPassword,
  })
  .refine((input) => input.currentPassword !== input.newPassword);
const registration = link.extend({
  displayName,
  password: newPassword,
});
type Account = InstanceType<typeof User>;
function profile(user: Account) {
  const { displayName, role, status, zone, emailReminders } = user;
  return {
    id: user.id,
    email: user.emailNormalized,
    displayName,
    role,
    status,
    zone,
    emailReminders,
  };
}
function fail(res: Response, status: number, code: string) {
  res.status(status).json({ error: { code } });
}
export type ResetDelivery = (email: string, url: string) => Promise<void>;
const forgot = z.strictObject({ email });
const reset = link.extend({ password: newPassword });
async function replacePassword(
  filter: { _id: Account["_id"]; status: "active"; sessionEpoch: number },
  password: string,
  resetDigest?: string,
) {
  const passwordHash = await hashPassword(password);
  return mongoose.connection.transaction(async (tx) => {
    const userId = filter._id;
    if (resetDigest) {
      const redeemed = await OneTimeToken.findOneAndDelete(
        {
          userId,
          kind: "reset",
          digest: resetDigest,
          epoch: filter.sessionEpoch,
          expiresAt: { $gt: new Date() },
        },
        { session: tx },
      );
      if (!redeemed) return false;
    }
    const result = await User.updateOne(
      filter,
      { $set: { passwordHash }, $inc: { sessionEpoch: 1 } },
      { session: tx },
    );
    if (!result.modifiedCount) return false;
    await Session.deleteMany(
      { userId, epoch: { $lte: filter.sessionEpoch } },
      { session: tx },
    );
    await OneTimeToken.deleteMany(
      { userId, kind: "reset", epoch: { $lte: filter.sessionEpoch } },
      { session: tx },
    );
    return true;
  });
}
export function authRouter(
  secret: string,
  origin: string,
  deliverReset?: ResetDelivery,
  deliverInvite?: InviteDelivery,
) {
  if (secret.length < 32)
    throw Error("AUTH_SECRET must contain at least 32 characters");
  const secure = origin.startsWith("https://");
  if (
    new URL(origin).origin !== origin ||
    (!secure && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  )
    throw Error("Invalid WEB_ORIGIN");
  const key = new TextEncoder().encode(secret);
  const cookie = {
    path: "/",
    secure,
    httpOnly: true,
    sameSite: "lax" as const,
  };
  const name = (kind: string) => (secure ? "__Host-" : "") + "forma_" + kind;
  const get = (req: Request, kind: string) =>
    parse(req.headers.cookie ?? "")[name(kind)];
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.get("/auth/csrf", (req, res) => {
    const value = get(req, "csrf");
    const csrfToken =
      value && /^[\w-]{43}$/.test(value) ? value : randomToken();
    res.cookie(name("csrf"), csrfToken, cookie).json({ csrfToken });
  });
  router.use((req, res, next) => {
    if (!["POST", "PATCH", "DELETE"].includes(req.method)) return next();
    const token = get(req, "csrf");
    if (
      req.get("origin") !== origin ||
      !token ||
      req.get("x-csrf-token") !== token
    )
      return fail(res, 403, "CSRF_INVALID");
    next();
  });
  // Next forwards requests over loopback. Never trust client-supplied IP headers.
  const limits = {
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => fail(res, 429, "RATE_LIMITED"),
  } as const;
  // Bound aggregate work even when a caller keeps changing addresses or tokens.
  const capacity = rateLimit({
    ...limits,
    windowMs: 60000,
    limit: 300,
    keyGenerator: () => "pilot",
  });
  const limit = rateLimit({
    ...limits,
    keyGenerator(req) {
      const parsed =
        req.route.path === "/auth/login"
          ? email.safeParse(req.body?.email)
          : link.safeParse(req.body);
      if (!parsed.success) return "invalid";
      return typeof parsed.data === "string"
        ? "email:" + digest(parsed.data)
        : "invite:" + digest(parsed.data.token);
    },
    windowMs: 60000,
    limit: 15,
  });
  const invalid = (res: Response) => fail(res, 401, "SESSION_EXPIRED");
  async function claims(req: Request, kind: "access" | "refresh") {
    const token = get(req, kind);
    if (!token) return;
    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ["HS256"],
        issuer: "forma",
        audience: kind,
        requiredClaims: ["exp", "sub", "jti"],
      });
      if (
        typeof payload.sub === "string" &&
        mongoose.isObjectIdOrHexString(payload.sub)
      )
        return { id: payload.sub, hash: digest(token) };
    } catch {
      return;
    }
  }
  async function issue(id: string, expiration: Date) {
    const sign = (kind: string, expires: Date) =>
      new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setIssuer("forma")
        .setAudience(kind)
        .setSubject(id)
        .setJti(randomToken())
        .setIssuedAt()
        .setExpirationTime(Math.floor(expires.getTime() / 1000))
        .sign(key);
    const expiresAt = new Date(
      Math.min(Date.now() + accessMs, expiration.getTime()),
    );
    return {
      access: await sign("access", expiresAt),
      refresh: await sign("refresh", expiration),
      expiresAt,
      expiration,
    };
  }
  async function start(user: Account, transaction?: mongoose.ClientSession) {
    const record = new Session({
      userId: user._id,
      epoch: user.sessionEpoch,
      expiresAt: new Date(Date.now() + refreshMs),
    });
    const tokens = await issue(record.id, record.expiresAt);
    record.refreshDigest = digest(tokens.refresh);
    await record.save({ session: transaction });
    return tokens;
  }
  function deliver(
    res: Response,
    user: Account,
    workspaceId: string,
    tokens: Awaited<ReturnType<typeof issue>>,
  ) {
    const csrfToken = randomToken();
    res
      .cookie(name("access"), tokens.access, {
        ...cookie,
        expires: tokens.expiresAt,
      })
      .cookie(name("refresh"), tokens.refresh, {
        ...cookie,
        expires: tokens.expiration,
      })
      .cookie(name("csrf"), csrfToken, cookie)
      .json({
        user: profile(user),
        workspaceId,
        expiresAt: tokens.expiresAt,
        csrfToken,
      });
  }
  async function account(userId: mongoose.Types.ObjectId, epoch: number) {
    const user = await User.findOne({
      _id: userId,
      status: "active",
      sessionEpoch: epoch,
    });
    const workspace =
      user && (await Workspace.findOne({ ownerId: userId, state: "active" }));
    if (user && workspace) return { user, workspaceId: workspace.id };
  }
  router.post("/auth/invitation", capacity, limit, async (req, res) => {
    const input = link.safeParse(req.body);
    const invite =
      input.success &&
      (await Invitation.findOne({
        tokenDigest: digest(input.data.token),
        delivering: { $ne: true },
        expiresAt: { $gt: new Date() },
      }));
    if (!invite) return fail(res, 410, "INVITATION_INVALID");
    res.json({ email: invite.emailNormalized, role: invite.role });
  });
  router.post("/auth/register", capacity, limit, async (req, res) => {
    const input = registration.safeParse(req.body);
    if (!input.success) return fail(res, 400, "INVALID_INPUT");
    const { token, displayName, password } = input.data;
    const tokenDigest = digest(token);
    if (
      !(await Invitation.exists({
        tokenDigest,
        delivering: { $ne: true },
        expiresAt: { $gt: new Date() },
      }))
    )
      return fail(res, 410, "INVITATION_INVALID");
    // Recheck and consume inside the transaction after the expensive hash.
    const passwordHash = await hashPassword(password);
    const result = await mongoose.connection.transaction(async (tx) => {
      const invitation = await Invitation.findOneAndDelete(
        {
          tokenDigest,
          delivering: { $ne: true },
          expiresAt: { $gt: new Date() },
        },
        { session: tx },
      );
      if (!invitation) return;
      const user = await new User({
        emailNormalized: invitation.emailNormalized,
        displayName,
        passwordHash,
        role: invitation.role,
      }).save({ session: tx });
      const workspace = await new Workspace({ ownerId: user._id }).save({
        session: tx,
      });
      return { user, workspaceId: workspace.id, tokens: await start(user, tx) };
    });
    if (!result) return fail(res, 410, "INVITATION_INVALID");
    deliver(res, result.user, result.workspaceId, result.tokens);
  });
  router.post("/auth/login", capacity, limit, async (req, res) => {
    const input = login.safeParse(req.body);
    if (!input.success) return fail(res, 400, "INVALID_INPUT");
    const user = await User.findOne({
      emailNormalized: input.data.email,
    }).select("+passwordHash");
    const valid = await verifyPassword(input.data.password, user?.passwordHash);
    const workspace =
      user && (await Workspace.findOne({ ownerId: user._id, state: "active" }));
    if (!valid || !user || user.status !== "active" || !workspace)
      return fail(res, 401, "INVALID_CREDENTIALS");
    deliver(res, user, workspace.id, await start(user));
  });
  async function currentAccount(req: Request) {
    const token = await claims(req, "access");
    const session =
      token &&
      (await Session.findOne({
        _id: token.id,
        expiresAt: { $gt: new Date() },
      }));
    return session && account(session.userId, session.epoch);
  }
  router.use(["/invitations", "/admin/users"], async (req, res, next) => {
    const current = await currentAccount(req);
    if (!current) return invalid(res);
    if (current.user.role !== "admin") return fail(res, 403, "ADMIN_REQUIRED");
    if (req.get("X-Profile-Id") !== current.user.id)
      return fail(res, 409, "ACCOUNT_CHANGED");
    res.locals.adminId = current.user.id;
    next();
  });
  router.use("/invitations", invitationRoutes(origin, deliverInvite));
  router.use("/admin/users", memberRoutes());
  router.get("/projects", async (req, res) => {
    const current = await currentAccount(req);
    if (!current) return invalid(res);
    if (req.get("X-Profile-Id") !== current.user.id)
      return fail(res, 409, "ACCOUNT_CHANGED");
    const parsed = libraryQuery.safeParse(req.query);
    if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
    const result = await listProjects(current.workspaceId, parsed.data);
    if (!result) return fail(res, 400, "INVALID_CURSOR");
    res.json(result);
  });
  router.post("/projects", async (req, res) => {
    const current = await currentAccount(req);
    if (!current) return invalid(res);
    if (req.get("X-Profile-Id") !== current.user.id)
      return fail(res, 409, "ACCOUNT_CHANGED");
    const key = req.get("Idempotency-Key");
    const input = projectInput.safeParse(req.body);
    if (!key || !/^[\w-]{1,128}$/.test(key) || !input.success)
      return fail(res, 400, "INVALID_INPUT");
    const draft = await createDraft(current.workspaceId, key, input.data);
    if (!draft) return fail(res, 409, "IDEMPOTENCY_CONFLICT");
    res.status(201).set("ETag", '"1"').json(draft);
  });
  router.get("/me", async (req, res) => {
    const current = await currentAccount(req);
    if (!current) return invalid(res);
    res.json(profile(current.user));
  });
  router.patch("/me", async (req, res) => {
    const current = await currentAccount(req);
    if (!current) return invalid(res);
    // A tab may still contain a form for the previously signed-in account.
    const expected = req.get("X-Profile-Id");
    if (expected !== current.user.id) return fail(res, 409, "ACCOUNT_CHANGED");
    const fields = preferences.safeParse(req.body);
    if (!fields.success) return fail(res, 400, "INVALID_INPUT");
    const updated = await User.findOneAndUpdate(
      {
        _id: current.user._id,
        status: "active",
        sessionEpoch: current.user.sessionEpoch,
      },
      { $set: fields.data },
      { returnDocument: "after", runValidators: true },
    );
    if (!updated) return invalid(res);
    res.json(profile(updated));
  });
  const recoveryLimit = (field: "email" | "token") =>
    rateLimit({
      ...limits,
      windowMs: 60000,
      limit: 5,
      keyGenerator(req) {
        const parsed = (field === "email" ? email : link.shape.token).safeParse(
          req.body?.[field],
        );
        return parsed.success ? digest(parsed.data) : "invalid";
      },
    });
  // Serialize lookup, issuance and delivery per address in the single pilot API.
  const deliveries = new Map<string, Promise<void>>();
  async function activeReset(token: string) {
    const record = await OneTimeToken.findOne({
      kind: "reset",
      digest: digest(token),
      expiresAt: { $gt: new Date() },
    });
    if (
      record &&
      (await User.exists({
        _id: record.userId,
        status: "active",
        sessionEpoch: record.epoch,
      }))
    )
      return record;
  }
  router.post(
    "/auth/validate-reset",
    capacity,
    recoveryLimit("token"),
    async (req, res) => {
      const input = link.safeParse(req.body);
      if (!input.success || !(await activeReset(input.data.token)))
        return fail(res, 410, "RESET_INVALID");
      res.sendStatus(204);
    },
  );
  router.post(
    "/auth/forgot-password",
    capacity,
    recoveryLimit("email"),
    async (req, res) => {
      const input = forgot.safeParse(req.body);
      if (!input.success) return fail(res, 400, "INVALID_INPUT");
      if (!deliverReset) return fail(res, 503, "RECOVERY_UNAVAILABLE");
      // Respond before the account lookup so eligibility and delivery are private.
      res.sendStatus(204);
      const address = input.data.email;
      const previous = deliveries.get(address) ?? Promise.resolve();
      const job = previous
        .then(async () => {
          const user = await User.findOne({
            emailNormalized: address,
            status: "active",
          });
          if (!user) return;
          const token = randomToken();
          await OneTimeToken.findOneAndUpdate(
            { userId: user._id, kind: "reset" },
            {
              digest: digest(token),
              epoch: user.sessionEpoch,
              expiresAt: new Date(Date.now() + resetLifetime),
            },
            { upsert: true },
          );
          await deliverReset(
            user.emailNormalized,
            origin + "/reset-password#" + token,
          );
        })
        .catch(() => {
          console.error("Password recovery delivery failed");
        });
      deliveries.set(address, job);
      await job;
      if (deliveries.get(address) === job) deliveries.delete(address);
    },
  );
  router.post(
    "/auth/reset-password",
    capacity,
    recoveryLimit("token"),
    async (req, res) => {
      const input = reset.safeParse(req.body);
      if (!input.success) return fail(res, 400, "INVALID_INPUT");
      const record = await activeReset(input.data.token);
      if (!record) return fail(res, 410, "RESET_INVALID");
      // A reset link can be opened in a browser signed in to another account.
      const access = await claims(req, "access");
      const refresh = await claims(req, "refresh");
      const browser = access ?? refresh;
      const matching =
        browser &&
        (!refresh || refresh.id === browser.id) &&
        (await Session.exists({
          _id: browser.id,
          userId: record.userId,
          epoch: record.epoch,
          expiresAt: { $gt: new Date() },
          ...(!access && refresh ? { refreshDigest: refresh.hash } : {}),
        }));
      const changed = await replacePassword(
        { _id: record.userId, sessionEpoch: record.epoch, status: "active" },
        input.data.password,
        record.digest,
      );
      if (!changed) return fail(res, 410, "RESET_INVALID");
      if (!matching) {
        res.sendStatus(204);
        return;
      }
      res.set("X-Session-Cleared", "true");
      clearSession(res);
    },
  );
  const passwordLimit = rateLimit({
    ...limits,
    windowMs: 60_000,
    limit: 5,
    keyGenerator: (_req, res) => res.locals.passwordUser.id,
  });
  function clearSession(res: Response) {
    for (const kind of ["access", "refresh", "csrf"])
      res.clearCookie(name(kind), cookie);
    res.sendStatus(204);
  }
  router.post(
    "/auth/change-password",
    async (req, res, next) => {
      const current = await currentAccount(req);
      if (!current) return invalid(res);
      if (req.get("X-Profile-Id") !== current.user.id)
        return fail(res, 409, "ACCOUNT_CHANGED");
      res.locals.passwordUser = current.user;
      next();
    },
    passwordLimit,
    async (req, res) => {
      const input = passwordChange.safeParse(req.body);
      if (!input.success) return fail(res, 400, "INVALID_INPUT");
      const user: Account = res.locals.passwordUser;
      const filter = {
        _id: user._id,
        status: "active" as const,
        sessionEpoch: user.sessionEpoch,
      };
      const record = await User.findOne(filter).select("+passwordHash");
      if (!record) return invalid(res);
      if (
        !(await verifyPassword(input.data.currentPassword, record.passwordHash))
      )
        return fail(res, 400, "INCORRECT_PASSWORD");
      const changed = await replacePassword(filter, input.data.newPassword);
      if (!changed) return invalid(res);
      clearSession(res);
    },
  );
  router.post("/auth/refresh", async (req, res) => {
    const token = await claims(req, "refresh");
    if (!token) return invalid(res);
    const session = await Session.findOne({
      _id: token.id,
      expiresAt: { $gt: new Date() },
    });
    if (!session) return invalid(res);
    const current = await account(session.userId, session.epoch);
    const tokens = await issue(session.id, session.expiresAt);
    if (
      !current ||
      !(
        await Session.updateOne(
          { _id: session._id, refreshDigest: token.hash },
          {
            $set: {
              refreshDigest: digest(tokens.refresh),
              previousDigest: token.hash,
              rotatedAt: new Date(),
            },
          },
        )
      ).matchedCount
    ) {
      // A second tab can submit the same cookie before the first response
      // arrives. Never return credentials to the loser or clear its cookies.
      if (
        current &&
        (await Session.exists({
          _id: session._id,
          previousDigest: token.hash,
          rotatedAt: { $gte: new Date(Date.now() - 5000) },
        }))
      )
        return fail(res, 409, "REFRESH_IN_PROGRESS");
      await Session.deleteOne({ _id: session._id });
      return invalid(res);
    }
    deliver(res, current.user, current.workspaceId, tokens);
  });
  router.post("/auth/logout", async (req, res) => {
    const token =
      (await claims(req, "refresh")) ?? (await claims(req, "access"));
    if (token) await Session.deleteOne({ _id: token.id });
    clearSession(res);
  });
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    void _next;
    if (error.code === 11000) return fail(res, 409, "ACCOUNT_EXISTS");
    fail(res, 503, "AUTH_UNAVAILABLE");
  };
  router.use(errorHandler);
  return router;
}
