import { backfillProjectSummaries } from "./projects.ts";
import { localMailboxDelivery } from "./reset-mail.ts";
import { prepareIdentity } from "./identity.ts";
import { apiConfig } from "@video/runtime";
import mongoose from "mongoose";
import { createApp } from "./app.ts";

const { API_PORT, MONGODB_URI } = apiConfig.parse(process.env);
if (MONGODB_URI) {
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await prepareIdentity();
    await backfillProjectSummaries();
  } catch {
    console.error(
      "MongoDB connection failed. Check MONGODB_URI and local services.",
    );
    process.exit(1);
  }
}
const origin = process.env.WEB_ORIGIN || "http://127.0.0.1:3000";
const localMailbox =
  process.env.NODE_ENV !== "production" &&
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin) &&
  /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//.test(MONGODB_URI ?? "");
const deliverReset =
  localMailbox && process.env.AUTH_SECRET
    ? await localMailboxDelivery(
        new URL("../../.local/reset-mail/", import.meta.url),
      )
    : undefined;
const app = createApp(
  () =>
    !MONGODB_URI
      ? "disabled"
      : mongoose.connection.readyState === 1
        ? "connected"
        : "unavailable",
  MONGODB_URI && process.env.AUTH_SECRET
    ? {
        secret: process.env.AUTH_SECRET,
        origin,
        deliverReset,
        deliverInvite: localMailbox
          ? await localMailboxDelivery(
              new URL("../../.local/invite-mail/", import.meta.url),
              86400000,
            )
          : undefined,
      }
    : undefined,
);
const server = app.listen(API_PORT, "127.0.0.1", () =>
  console.log("API listening on port", API_PORT),
);
function shutdown() {
  server.close(() => {
    void mongoose.disconnect();
  });
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
