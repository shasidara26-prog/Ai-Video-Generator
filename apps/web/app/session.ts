import type {
  ProjectInput,
  ProjectFilters,
  ProjectPage,
} from "../../../packages/runtime/project";
export type User = {
  id: string;
  email: string;
  displayName: string;
  zone: string;
  emailReminders: boolean;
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
  const send = () => write("/auth/" + path, body);
  const result = await (navigator.locks
    ? navigator.locks.request("forma-post", send)
    : send());
  if (["login", "register"].includes(path)) notifyTabs("forma-login");
  if (path === "logout") notifyTabs("forma-logout");
  return result;
}
function notifyTabs(key: "forma-login" | "forma-logout") {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // Storage is optional. Other tabs also revalidate on focus.
  }
}
async function write(
  path: string,
  body: object,
  profileId?: string,
  key?: string,
) {
  const { csrfToken } = await data(
    await fetch(base + "/auth/csrf", { cache: "no-store" }),
  );
  const response = await fetch(base + path, {
    method:
      path === "/me"
        ? "PATCH"
        : path.startsWith("/invitations/")
          ? "DELETE"
          : "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
      ...(key ? { "Idempotency-Key": key } : {}),
      ...(profileId ? { "X-Profile-Id": profileId } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await data(response);
  if (
    path === "/auth/reset-password" &&
    response.headers.get("X-Session-Cleared") === "true"
  )
    notifyTabs("forma-logout");
  return result;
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
      if (
        error instanceof AuthError &&
        ["REFRESH_IN_PROGRESS", "CSRF_INVALID"].includes(error.message)
      ) {
        // Wait for the winning tab's cookies. Never rotate the stale token again.
        for (const delay of [50, 150, 300, 500, 1000]) {
          await new Promise((resolve) => setTimeout(resolve, delay));
          const retry = await fetch(base + "/me", { cache: "no-store" });
          if (retry.status !== 401) return data(retry);
        }
      }
      throw error;
    }
  }
  // Check again inside the browser-wide lock before spending a rotating token.
  return navigator.locks
    ? navigator.locks.request("forma-refresh", read)
    : read();
}

export type Preferences = Pick<User, "displayName" | "zone" | "emailReminders">;
export async function updateProfile(
  id: string,
  changes: Partial<Preferences>,
): Promise<User> {
  return accountWrite("/me", id, changes);
}
export async function changePassword(
  id: string,
  currentPassword: string,
  newPassword: string,
) {
  await accountWrite("/auth/change-password", id, {
    currentPassword,
    newPassword,
  });
  notifyTabs("forma-logout");
}
async function accountWrite(
  path: string,
  id: string,
  body: object,
  key?: string,
) {
  const save = () => write(path, body, id, key);
  const submit = () =>
    navigator.locks ? navigator.locks.request("forma-post", save) : save();
  return withAccount(id, submit);
}
export type Invitation = { id: string; email: string; expiresAt: string };
export function invitations(
  id: string,
  cursor = "",
): Promise<{ items: Invitation[]; nextCursor?: string }> {
  return withAccount(id, async () =>
    data(
      await fetch(
        base +
          "/invitations" +
          (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
        { cache: "no-store", headers: { "X-Profile-Id": id } },
      ),
    ),
  );
}
export function inviteCreator(
  id: string,
  email: string,
  key: string,
): Promise<Invitation> {
  return accountWrite("/invitations", id, { email }, key);
}
export function revokeInvitation(id: string, inviteId: string) {
  return accountWrite("/invitations/" + encodeURIComponent(inviteId), id, {});
}
async function withAccount<T>(id: string, submit: () => Promise<T>) {
  try {
    return await submit();
  } catch (error) {
    if (!(error instanceof AuthError) || error.message !== "SESSION_EXPIRED")
      throw error;
    const user = await session();
    if (!user) throw error;
    if (user.id !== id) throw new AuthError("ACCOUNT_CHANGED");
    return submit();
  }
}

export type Member = Pick<User, "id" | "displayName" | "email" | "role"> & {
  status: "active" | "disabled";
};
export function listMembers(
  id: string,
  cursor = "",
): Promise<{ items: Member[]; nextCursor?: string }> {
  return withAccount(id, async () =>
    data(
      await fetch(
        base +
          "/admin/users" +
          (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
        { cache: "no-store", headers: { "X-Profile-Id": id } },
      ),
    ),
  );
}
export type MemberAction = "revoke-sessions" | Member["status"];
export function manageMember(
  id: string,
  target: string,
  action: MemberAction,
  reason: string,
  key: string,
) {
  const revoke = action === "revoke-sessions";
  return accountWrite(
    "/admin/users/" +
      encodeURIComponent(target) +
      (revoke ? "/revoke-sessions" : "/status"),
    id,
    revoke ? {} : { status: action, reason },
    key,
  );
}

export function createProject(
  id: string,
  input: ProjectInput,
  key: string,
): Promise<{
  id: string;
  title: string;
  revision: number;
  state: "draft";
  updatedAt: string;
}> {
  return accountWrite("/projects", id, input, key);
}

export function listProjects(
  id: string,
  filters: ProjectFilters,
  cursor: string,
  signal: AbortSignal,
): Promise<ProjectPage> {
  const params = new URLSearchParams({ limit: "6", sort: filters.sort });
  if (filters.q) params.set("q", filters.q);
  if (filters.format) params.set("format", filters.format);
  if (cursor) params.set("cursor", cursor);
  return withAccount(id, async () =>
    data(
      await fetch(base + "/projects?" + params, {
        signal,
        cache: "no-store",
        headers: { "X-Profile-Id": id },
      }),
    ),
  );
}
