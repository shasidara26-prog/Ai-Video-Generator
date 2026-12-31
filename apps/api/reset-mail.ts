import { mkdir, writeFile, readdir, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";

export const resetLifetime = 15 * 60_000;

export async function purgeExpiredMail(
  dir: URL,
  now = Date.now(),
  lifetime = resetLifetime,
) {
  const files = await readdir(dir, { withFileTypes: true });
  for (const file of files) {
    const match =
      /^(\d{13})-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.txt$/.exec(
        file.name,
      );
    if (file.isFile() && match && Number(match[1]) + lifetime <= now)
      await unlink(new URL(file.name, dir));
  }
}

export async function localMailboxDelivery(dir: URL, lifetime = resetLifetime) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const clean = () =>
    purgeExpiredMail(dir, Date.now(), lifetime).catch(() =>
      console.error("Could not clean expired local mail"),
    );
  await clean();
  setInterval(clean, 60_000).unref();
  return async (email: string, url: string) => {
    await writeFile(
      new URL(Date.now() + "-" + randomUUID() + ".txt", dir),
      "To: " + email + "\n" + url + "\n",
      { mode: 0o600, flag: "wx" },
    );
  };
}
