import { Project, VideoVersion } from "./projects.ts";
import { argon2, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Schema, model } from "mongoose";
import { email } from "../../packages/runtime/email.ts";

const required = { type: String, required: true } as const;
const expiresAt = { type: Date, required: true, expires: 0 } as const;
export const User = model(
  "User",
  new Schema(
    {
      emailNormalized: { ...required, unique: true },
      displayName: required,
      passwordHash: { ...required, select: false },
      role: { ...required, enum: ["admin", "creator"] },
      status: { ...required, default: "active", enum: ["active", "disabled"] },
      sessionEpoch: { type: Number, required: true, default: 0 },
      zone: { ...required, default: "UTC" },
      emailReminders: { type: Boolean, default: false },
    },
    { timestamps: true },
  ),
);
export const Workspace = model(
  "Workspace",
  new Schema(
    {
      ownerId: { type: Schema.Types.ObjectId, required: true, unique: true },
      state: { ...required, default: "active" },
    },
    { timestamps: true },
  ),
);
export const Invitation = model(
  "Invitation",
  new Schema(
    {
      emailNormalized: { ...required, unique: true },
      tokenDigest: { ...required, unique: true },
      invitedBy: Schema.Types.ObjectId,
      delivering: Boolean,
      role: { ...required, enum: ["admin", "creator"] },
      expiresAt,
    },
    { timestamps: true },
  ),
);
// One document per browser session family. The signed refresh JWT identifies the
// family, and only the most recently issued refresh digest may rotate it.
export const Session = model(
  "Session",
  new Schema(
    {
      userId: { type: Schema.Types.ObjectId, required: true, index: true },
      refreshDigest: required,
      previousDigest: String,
      rotatedAt: Date,
      epoch: { type: Number, required: true },
      expiresAt,
    },
    { timestamps: true },
  ),
);
const oneTimeToken = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    kind: { ...required, enum: ["reset"] },
    digest: required,
    epoch: { type: Number, required: true },
    expiresAt,
  },
  { timestamps: true, collection: "oneTimeTokens" },
);
oneTimeToken.index({ kind: 1, digest: 1 }, { unique: true });
oneTimeToken.index(
  { kind: 1, userId: 1 },
  { unique: true, partialFilterExpression: { kind: "reset" } },
);
export const OneTimeToken = model("OneTimeToken", oneTimeToken);

export const InviteReceipt = model(
  "InviteReceipt",
  new Schema({
    requestId: { ...required, unique: true },
    emailNormalized: required,
    invitationId: { type: Schema.Types.ObjectId, required: true },
    expiresAt,
  }),
);
// Private administration audit and retry receipts. Never expose reasons in member lists.
export const MemberAction = model(
  "MemberAction",
  new Schema(
    {
      actor: { type: Schema.Types.ObjectId, required: true },
      target: { type: Schema.Types.ObjectId, required: true },
      action: required,
      reason: String,
      requestId: { ...required, unique: true },
      fingerprint: required,
      status: required,
    },
    { timestamps: true },
  ),
);
export async function prepareIdentity() {
  await Promise.all([
    User.init(),
    Project.init(),
    VideoVersion.init(),
    MemberAction.init(),
    Invitation.init(),
    InviteReceipt.init(),
    Workspace.init(),
    Session.init(),
    OneTimeToken.init(),
  ]);
}
export { email };
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");
export async function invite(address: string, role: "creator" | "admin") {
  const emailNormalized = email.parse(address);
  if (await User.exists({ emailNormalized }))
    throw Error("An account already exists");
  const token = randomToken();
  await Invitation.findOneAndUpdate(
    { emailNormalized },
    {
      role,
      delivering: false,
      tokenDigest: digest(token),
      expiresAt: new Date(Date.now() + 86400000),
    },
    { upsert: true },
  );
  return token;
}

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2(
      "argon2id",
      {
        message: password,
        nonce: salt,
        memory: 65536,
        passes: 3,
        parallelism: 1,
        tagLength: 32,
      },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return [
    "argon2id-v1",
    salt.toString("base64url"),
    (await derive(password, salt)).toString("base64url"),
  ].join("$");
}
export async function verifyPassword(password: string, hash?: string) {
  const [version, salt, key] = hash?.split("$") ?? [];
  const actual = await derive(
    password,
    salt ? Buffer.from(salt, "base64url") : randomBytes(16),
  );
  const expected = Buffer.from(key ?? "", "base64url");
  return (
    version === "argon2id-v1" &&
    actual.length === expected.length &&
    timingSafeEqual(actual, expected)
  );
}
