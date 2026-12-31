import {
  memberReason,
  reasonLimit,
} from "../../../../packages/runtime/member-reason";
import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw, ShieldCheck, MonitorOff } from "lucide-react";
import {
  listMembers,
  manageMember,
  type Member,
  type MemberAction,
} from "../session";
const sample: Member[] = [
  {
    id: "demo",
    displayName: "Maya Lin",
    email: "maya@example.com",
    role: "admin",
    status: "active",
  },
  {
    id: "1",
    displayName: "Aarav Rao",
    email: "aarav@example.com",
    role: "creator",
    status: "active",
  },
  {
    id: "2",
    displayName: "Nina Shah",
    email: "nina@example.com",
    role: "creator",
    status: "disabled",
  },
];
const labels = {
  active: "Re-enable",
  disabled: "Disable",
  "revoke-sessions": "Sign out everywhere",
};
type Selection = { row: Member; action: MemberAction; key: string };
export function Members({ id, demo }: { id: string; demo: boolean }) {
  const [rows, setRows] = useState<Member[]>(demo ? sample : []);
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState(!demo);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [selection, select] = useState<Selection>();
  const [reason, setReason] = useState("");
  const validation = memberReason.safeParse(reason);
  const invalidReason = !validation.success;
  useEffect(() => {
    if (demo) return;
    let active = true;
    listMembers(id)
      .then((page) => {
        if (active) {
          setRows(page.items);
          setCursor(page.nextCursor);
        }
      })
      .catch(() => {
        if (active) setError("Unable to load members. Refresh to try again.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [id, demo, refresh]);
  function choose(row: Member, action: MemberAction) {
    setNote("");
    setError("");
    setReason("");
    select({ row, action, key: crypto.randomUUID() });
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!selection || busy) return;
    const { row, action, key } = selection;
    const revoke = action === "revoke-sessions";
    if (!revoke && invalidReason) return;
    setBusy(true);
    setError("");
    try {
      const updated: Member | undefined = demo
        ? revoke
          ? undefined
          : { ...row, status: action }
        : await manageMember(id, row.id, action, reason.trim(), key);
      if (!revoke) {
        if (
          updated?.id !== row.id ||
          !["active", "disabled"].includes(updated.status)
        )
          throw Error("INVALID_RESPONSE");
        setRows((old) =>
          old.map((item) => (item.id === row.id ? updated : item)),
        );
      }
      const message = revoke
        ? " has been signed out on all devices."
        : updated?.status !== action
          ? " is currently " +
            updated?.status +
            ". Access changed since the original request."
          : action === "disabled"
            ? " has been disabled."
            : " can sign in again.";
      setNote((demo ? "Preview only. " : "") + row.displayName + message);
      select(undefined);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(
        code === "RATE_LIMITED"
          ? "Too many changes. Try again in a minute."
          : code === "STATUS_CHANGED"
            ? "Access changed. Cancel and refresh the list."
            : "Couldn’t confirm this change. Retry or refresh the list.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function more() {
    if (!cursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const page = await listMembers(id, cursor);
      setRows((old) => [...old, ...page.items]);
      setCursor(page.nextCursor);
    } catch {
      setError("Unable to load more members. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="members">
      <div className="invite-heading">
        <h2>Member access</h2>
        {!demo && (
          <button
            disabled={busy || !!selection}
            aria-label="Refresh members"
            onClick={() => {
              setBusy(true);
              setError("");
              setNote("");
              setRefresh((n) => n + 1);
            }}
          >
            <RefreshCw
              size={17}
              className={busy ? "motion-safe:animate-spin" : ""}
            />
          </button>
        )}
      </div>
      <p>
        {demo
          ? "Preview only. These sample accounts reset when you leave the page."
          : "Manage creator access. Each member’s projects stay private."}
      </p>
      {note && <p role="status">{note}</p>}
      {error && !selection && <p role="alert">{error}</p>}
      {busy && !rows.length && <p role="status">Loading members…</p>}
      {rows.map((row) => (
        <div className="member" key={row.id}>
          <div className="member-line">
            <div className="member-name">
              <span aria-hidden="true">
                {row.displayName.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <strong>
                  {row.displayName}
                  {row.id === id ? " (you)" : ""}
                </strong>
                <p>{row.email}</p>
              </div>
            </div>
            <div className="member-tags">
              {row.role === "admin" ? (
                <>
                  <ShieldCheck size={16} />
                  Admin
                </>
              ) : (
                "Creator"
              )}
              <span data-active={row.status === "active"}>
                {row.status === "active" ? "Active" : "Disabled"}
              </span>
            </div>
          </div>
          {row.role === "creator" &&
            row.id !== id &&
            selection?.row.id !== row.id && (
              <div className="member-actions">
                {row.status === "active" && (
                  <button
                    disabled={!!selection || busy}
                    aria-label={`Sign out everywhere for ${row.displayName} (${row.email})`}
                    onClick={() => choose(row, "revoke-sessions")}
                  >
                    <MonitorOff size={15} />
                    Sign out everywhere
                  </button>
                )}
                <button
                  disabled={!!selection || busy}
                  aria-label={`${row.status === "active" ? "Disable" : "Re-enable"} ${row.displayName} (${row.email})`}
                  onClick={() =>
                    choose(row, row.status === "active" ? "disabled" : "active")
                  }
                >
                  {row.status === "active" ? "Disable" : "Re-enable"}
                </button>
              </div>
            )}
          {selection?.row.id === row.id && (
            <form onSubmit={submit}>
              <strong>
                {labels[selection.action]} · {row.email}
              </strong>
              <p>
                {selection.action === "disabled"
                  ? "This signs the creator out and suspends their studio. Their projects are preserved."
                  : selection.action === "active"
                    ? "This restores studio access. The creator must sign in again."
                    : "All sessions and password reset links will expire. The creator can sign in again."}
              </p>
              {selection.action !== "revoke-sessions" && (
                <>
                  <label htmlFor="member-reason">Reason for this change</label>
                  <input
                    id="member-reason"
                    required
                    aria-invalid={reason.length > 0 && invalidReason}
                    aria-describedby="member-reason-feedback"
                    disabled={busy}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      select({ ...selection, key: crypto.randomUUID() });
                    }}
                  />
                  <p
                    id="member-reason-feedback"
                    className="reason-feedback"
                    aria-live="polite"
                  >
                    <span>
                      {invalidReason
                        ? validation.error.issues[0].message
                        : "Reason for the audit record"}
                    </span>
                    <span>
                      {reason.length}/{reasonLimit}
                    </span>
                  </p>
                </>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="member-actions">
                <button
                  type="button"
                  aria-label={`Cancel ${labels[selection.action]} for ${row.displayName}`}
                  disabled={busy}
                  onClick={() => {
                    select(undefined);
                    setError("");
                  }}
                >
                  Cancel
                </button>
                <button
                  className="primary"
                  aria-label={`Confirm ${labels[selection.action]} for ${row.displayName}`}
                  disabled={
                    busy ||
                    (selection.action !== "revoke-sessions" && invalidReason)
                  }
                >
                  {busy ? "Saving…" : "Confirm"}
                </button>
              </div>
            </form>
          )}
        </div>
      ))}
      {cursor && (
        <button onClick={more} disabled={busy || !!selection}>
          Load more members
        </button>
      )}
    </div>
  );
}
