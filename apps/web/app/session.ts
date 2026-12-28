export type User = {
  id: string;
  email: string;
  displayName: string;
  role: "admin" | "creator";
};
export class AuthError extends Error {}
const base = "/api/v1";
async function data(response: Response) {
  if (response.status === 204) return;
  const body = await response.json().catch(() => null);
  if (!response.ok || !body)
    throw new AuthError(body?.error?.code || "AUTH_UNAVAILABLE");
  return body;
}
export async function post(path: string, body: object = {}) {
  const send = () => sendPost(path, body);
  return navigator.locks ? navigator.locks.request("forma-post", send) : send();
}
async function sendPost(path: string, body: object) {
  const { csrfToken } = await data(
    await fetch(base + "/auth/csrf", { cache: "no-store" }),
  );
  return data(
    await fetch(base + "/auth/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify(body),
    }),
  );
}
export async function session(): Promise<User | null> {
  async function read() {
    const res = await fetch(base + "/me", { cache: "no-store" });
    if (res.status !== 401) return data(res);
    try {
      return (await post("refresh")).user;
    } catch (error) {
      if (error instanceof AuthError && error.message === "SESSION_EXPIRED")
        return null;
      throw error;
    }
  }
  // Check again inside the browser-wide lock before spending a rotating token.
  return navigator.locks
    ? navigator.locks.request("forma-refresh", read)
    : read();
}
