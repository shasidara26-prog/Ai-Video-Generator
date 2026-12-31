import { Router, type RequestHandler, type Response } from "express";
import { memberReason } from "../../packages/runtime/member-reason.ts";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import {
  User,
  Workspace,
  Session,
  OneTimeToken,
  MemberAction,
  digest,
} from "./identity.ts";

const id = z.string().regex(/^[a-f0-9]{24}$/);
const page = z.strictObject({
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const statusChange = z.strictObject({
  status: z.enum(["active", "disabled"]),
  reason: memberReason,
});
const fields = "displayName emailNormalized role status";
function member(row: InstanceType<typeof User>) {
  return {
    id: row.id,
    displayName: row.displayName,
    email: row.emailNormalized,
    role: row.role,
    status: row.status,
  };
}
function fail(res: Response, status: number, code: string) {
  res.status(status).json({ error: { code } });
}

export function memberRoutes() {
  const router = Router();
  router.get("/", async (req, res) => {
    const parsed = page.safeParse(req.query);
    if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
    const { cursor, limit } = parsed.data;
    const rows = await User.find(cursor ? { _id: { $lt: cursor } } : {})
      .select(fields)
      .sort({ _id: -1 })
      .limit(limit + 1);
    const items = rows.slice(0, limit).map(member);
    res.json({
      items,
      nextCursor: rows.length > limit ? items.at(-1)?.id : undefined,
    });
  });
  const limit = rateLimit({
    windowMs: 60000,
    limit: 30,
    keyGenerator: (_, res) => res.locals.adminId,
    handler: (_, res) => fail(res, 429, "RATE_LIMITED"),
  });
  function handle(
    operation: "status" | "revoke-sessions",
  ): RequestHandler<{ id: string }> {
    return async (req, res) => {
      const actor: string = res.locals.adminId;
      const target = req.params.id.toLowerCase();
      const key = req.get("Idempotency-Key");
      const revoke = operation === "revoke-sessions";
      const change = revoke ? undefined : statusChange.safeParse(req.body);
      if (
        !id.safeParse(target).success ||
        !key ||
        !/^[\w.-]{1,128}$/.test(key) ||
        (change && !change.success) ||
        (revoke && !z.strictObject({}).safeParse(req.body ?? {}).success)
      )
        return fail(res, 400, "INVALID_INPUT");
      if (target === actor) return fail(res, 403, "PROTECTED_ACCOUNT");
      const action = change?.data?.status ?? "revoke-sessions";
      const reason = change?.data?.reason;
      const requestId = digest(actor + ":" + key);
      const fingerprint = digest(JSON.stringify([target, action, reason]));
      const run = () =>
        mongoose.connection.transaction(async (tx) => {
          const prior = await MemberAction.findOne({ requestId }).session(tx);
          if (prior && prior.fingerprint !== fingerprint) return "KEY_CONFLICT";
          const user = await User.findById(target).select(fields).session(tx);
          if (!user) return "MEMBER_NOT_FOUND";
          if (user.role !== "creator") return "PROTECTED_ACCOUNT";
          // A different admin may have changed access since this action was recorded.
          if (prior) return member(user);
          if (!revoke && user.status === action) return "STATUS_CHANGED";
          if (revoke && user.status !== "active") return "STATUS_CHANGED";
          if (action !== "revoke-sessions") {
            const result = await Workspace.updateOne(
              {
                ownerId: user._id,
                state: action === "disabled" ? "active" : "suspended",
              },
              {
                $set: { state: action === "disabled" ? "suspended" : "active" },
              },
              { session: tx },
            );
            if (!result.modifiedCount) return "STATUS_CHANGED";
            user.status = action;
          }
          // The epoch also invalidates logins that were still hashing at revocation.
          await User.updateOne(
            { _id: user._id },
            { $set: { status: user.status }, $inc: { sessionEpoch: 1 } },
            { session: tx },
          );
          await Session.deleteMany({ userId: user._id }, { session: tx });
          await OneTimeToken.deleteMany(
            { userId: user._id, kind: "reset" },
            { session: tx },
          );
          await new MemberAction({
            actor,
            target,
            action,
            reason,
            requestId,
            fingerprint,
            status: user.status,
          }).save({ session: tx });
          return member(user);
        });
      const result = await run().catch((err) => {
        if (err.code === 11000) return run();
        throw err;
      });
      if (typeof result === "string")
        return fail(
          res,
          result === "MEMBER_NOT_FOUND"
            ? 404
            : result === "PROTECTED_ACCOUNT"
              ? 403
              : 409,
          result,
        );
      if (revoke) res.sendStatus(204);
      else res.json(result);
    };
  }
  router.post("/:id/status", limit, handle("status"));
  router.post("/:id/revoke-sessions", limit, handle("revoke-sessions"));
  return router;
}
