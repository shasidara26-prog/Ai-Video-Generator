import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { purgeExpiredMail, resetLifetime } from "../apps/api/reset-mail.ts";

test("only expired reset messages are removed at the 15 minute boundary", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "reset-mail-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const dir = pathToFileURL(folder + "/");
  const now = Date.now();
  const file = now + "-" + crypto.randomUUID() + ".txt";
  await writeFile(new URL(file, dir), "test");
  await writeFile(new URL("notes.txt", dir), "keep");
  await purgeExpiredMail(dir, now + resetLifetime - 1);
  assert.equal((await readdir(dir)).length, 2);
  await purgeExpiredMail(dir, now + 15 * 60000);
  assert.deepEqual(await readdir(dir), ["notes.txt"]);
});
