import { Router, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import mongoose from "mongoose";
import { z } from "zod";
import {
  Invitation,
  InviteReceipt,
  User,
  digest,
  email,
  randomToken,
} from "./identity.ts";

export type InviteDelivery = (email: string, url: string) => Promise<void>;
const id = z.string().regex(/^[0-9a-f]{24}$/);
const page = z.strictObject({
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const issue = z.strictObject({ email });
function fail(res: Response, status: number, code: string) {
  res.status(status).json({ error: { code } });
}
function summary(row: InstanceType<typeof Invitation>) {
  return {
    id: row._id.toString(),
    email: row.emailNormalized,
    state: "pending",
    expiresAt: row.expiresAt,
  };
}
export function invitationRoutes(origin: string, deliver?: InviteDelivery) {
  const router = Router();
  router.get("/", async (req, res) => {
    const parsed = page.safeParse(req.query);
    if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
    const { cursor, limit } = parsed.data;
    const rows = await Invitation.find({
      role: "creator",
      delivering: { $ne: true },
      expiresAt: { $gt: new Date() },
      ...(cursor ? { _id: { $lt: cursor } } : {}),
    })
      .sort({ _id: -1 })
      .limit(limit + 1);
    const items = rows.slice(0, limit).map(summary);
    res.json({
      items,
      nextCursor: rows.length > limit ? items.at(-1)?.id : undefined,
    });
  });
  const limit = rateLimit({
    windowMs: 60000,
    limit: 20,
    keyGenerator: (_, res) => res.locals.adminId,
    handler: (_, res) => fail(res, 429, "RATE_LIMITED"),
  });
  router.post("/", limit, async (req, res) => {
    const input = issue.safeParse(req.body);
    const key = req.get("Idempotency-Key");
    if (!input.success || !key || !/^[\w.-]{1,128}$/.test(key))
      return fail(res, 400, "INVALID_INPUT");
    if (!deliver) return fail(res, 503, "DELIVERY_UNAVAILABLE");
    const address = input.data.email;
    const requestId = digest(res.locals.adminId + ":" + key);
    const token = randomToken();
    const reserve = (): Promise<
      { error: string } | { item: ReturnType<typeof summary>; created: boolean }
    > =>
      mongoose.connection.transaction(async (session) => {
        const prior = await InviteReceipt.findOne({ requestId }).session(
          session,
        );
        if (prior) {
          if (prior.emailNormalized !== address)
            return { error: "KEY_CONFLICT" };
          const row = await Invitation.findById(prior.invitationId).session(
            session,
          );
          if (!row || row.expiresAt.getTime() <= Date.now())
            return { error: "INVITATION_UNAVAILABLE" };
          if (row.delivering) return { error: "DELIVERY_IN_PROGRESS" };
          return { item: summary(row), created: false };
        }
        if (await User.exists({ emailNormalized: address }).session(session))
          return { error: "ACCOUNT_EXISTS" };
        await Invitation.deleteOne(
          { emailNormalized: address, expiresAt: { $lte: new Date() } },
          { session },
        );
        if (
          await Invitation.exists({ emailNormalized: address }).session(session)
        )
          return { error: "INVITATION_PENDING" };
        const row = await new Invitation({
          emailNormalized: address,
          role: "creator",
          invitedBy: res.locals.adminId,
          delivering: true,
          tokenDigest: digest(token),
          expiresAt: new Date(Date.now() + 86400000),
        }).save({ session });
        await new InviteReceipt({
          requestId,
          emailNormalized: address,
          invitationId: row._id,
          expiresAt: row.expiresAt,
        }).save({ session });
        return { item: summary(row), created: true };
      });
    // A competing insert can win after our snapshot. Re-read its receipt
    // or address in a fresh transaction instead of treating it as a user.
    const result = await reserve().catch(async (error) => {
      if (error?.code !== 11000) throw error;
      return reserve().catch((retryError) => {
        if (retryError?.code !== 11000) throw retryError;
        return { error: "INVITATION_PENDING" } as const;
      });
    });
    if ("error" in result) return fail(res, 409, result.error);
    if (result.created) {
      try {
        await deliver(address, origin + "/join#" + token);
        const completed = await Invitation.updateOne(
          { _id: result.item.id, tokenDigest: digest(token), delivering: true },
          { $unset: { delivering: 1 } },
        );
        if (!completed.modifiedCount) throw Error("Invitation replaced");
      } catch {
        await mongoose.connection.transaction(async (session) => {
          await Invitation.deleteOne(
            { tokenDigest: digest(token) },
            { session },
          );
          await InviteReceipt.deleteOne(
            { requestId, invitationId: result.item.id },
            { session },
          );
        });
        return fail(res, 503, "DELIVERY_UNAVAILABLE");
      }
    }
    res.status(201).json(result.item);
  });
  router.delete("/:id", async (req, res) => {
    const parsed = id.safeParse(req.params.id);
    if (!parsed.success) return fail(res, 400, "INVALID_INPUT");
    const removed = await Invitation.deleteOne({
      _id: parsed.data,
      role: "creator",
      delivering: { $ne: true },
      expiresAt: { $gt: new Date() },
    });
    if (!removed.deletedCount) return fail(res, 404, "INVITATION_UNAVAILABLE");
    res.sendStatus(204);
  });
  return router;
}
