import { mkdirSync, writeFileSync } from "node:fs";
import mongoose from "mongoose";
import { invite, prepareIdentity } from "./identity.ts";
const [address, role = "creator"] = process.argv.slice(2);
if (!address || !["creator", "admin"].includes(role))
  throw Error("Usage: pnpm invite user@example.com [creator|admin]");
const uri = process.env.MONGODB_URI;
const origin = process.env.WEB_ORIGIN || "http://127.0.0.1:3000";
if (
  !uri ||
  !/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//.test(uri) ||
  !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin) ||
  process.env.NODE_ENV === "production"
)
  throw Error("Local invitation tool requires loopback development services");
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await prepareIdentity();
  const token = await invite(address, role === "admin" ? "admin" : "creator");
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  const file = ".local/invitation-" + Date.now() + ".txt";
  writeFileSync(file, origin + "/join#" + token + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  console.log("Private one-time invitation (24 hours): " + file);
} finally {
  await mongoose.disconnect();
}
