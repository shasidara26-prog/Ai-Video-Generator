import { useEffect, useState, useRef, type FormEvent } from "react";
import { email as emailSchema } from "../../../../packages/runtime/email";
import { MailPlus, Mail, RefreshCw, Clock3 } from "lucide-react";
import {
  inviteCreator,
  invitations,
  revokeInvitation,
  type Invitation,
} from "../session";

const messages: Record<string, string> = {
  INVALID_INPUT: "Enter a valid email address.",
  ACCOUNT_EXISTS: "This person already has an account.",
  ACCOUNT_CHANGED: "Your account changed. Reload the studio.",
  INVITATION_PENDING: "This email already has a pending invitation.",
  INVITATION_UNAVAILABLE:
    "This invitation is no longer pending. Refresh the list.",
  RATE_LIMITED: "Please wait a minute and try again.",
  DELIVERY_IN_PROGRESS:
    "Your invitation is still being delivered. Try again shortly.",
  DELIVERY_UNAVAILABLE: "The local invitation mailbox is unavailable.",
  ADMIN_REQUIRED: "Only administrators can manage invitations.",
};
export function Team({ id, demo }: { id: string; demo: boolean }) {
  const retry = useRef<{ id: string; address: string; key: string } | null>(
    null,
  );
  const [items, setItems] = useState<Invitation[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState(!demo);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState("");
  const [email, setEmail] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (demo) return;
    let live = true;
    invitations(id)
      .then((page) => {
        if (!live) return;
        setItems(page.items);
        setCursor(page.nextCursor);
      })
      .catch(() => {
        if (live) setError("Couldn’t load invitations. Try refreshing.");
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [demo, id, refresh]);
  useEffect(() => {
    if (!items.length) return;
    const next = Math.min(...items.map((row) => Date.parse(row.expiresAt)));
    const prune = () => {
      const now = Date.now();
      setItems((rows) => rows.filter((row) => Date.parse(row.expiresAt) > now));
    };
    const timer = window.setTimeout(prune, Math.max(0, next - Date.now()));
    window.addEventListener("focus", prune);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", prune);
    };
  }, [items]);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNote("");
    setConfirm("");
    try {
      await work();
    } catch (err) {
      if (err instanceof Error && err.message === "INVITATION_UNAVAILABLE")
        retry.current = null;
      setError(
        messages[err instanceof Error ? err.message : ""] ??
          "Couldn’t confirm the request. Refresh the list and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const parsed = emailSchema.safeParse(email);
      if (!parsed.success) throw Error("INVALID_INPUT");
      const address = parsed.data;
      if (
        items.some(
          (row) =>
            row.email === address && Date.parse(row.expiresAt) > Date.now(),
        )
      )
        throw Error("INVITATION_PENDING");
      if (retry.current?.address !== address || retry.current.id !== id)
        retry.current = { id, address, key: crypto.randomUUID() };
      const item = demo
        ? {
            id: crypto.randomUUID(),
            email: address,
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
          }
        : await inviteCreator(id, address, retry.current.key);
      retry.current = null;
      setItems((rows) => [
        item,
        ...rows.filter(
          (row) => row.id !== item.id && Date.parse(row.expiresAt) > Date.now(),
        ),
      ]);
      setEmail("");
      setNote(
        demo
          ? "Preview invitation added."
          : "Invitation created. Find the private link in .local/invite-mail/.",
      );
    });
  }
  return (
    <div className="profile-page team-page">
      <h1>Team</h1>
      <p>Invite creators to Forma. Each creator gets a private studio.</p>
      <form onSubmit={submit}>
        <div className="profile-intro">
          <div className="security-icon">
            <MailPlus size={23} />
          </div>
          <h2>Invite a creator</h2>
        </div>
        <label htmlFor="invite-address">Email address</label>
        <div className="invite-entry">
          <input
            id="invite-address"
            type="email"
            required
            maxLength={254}
            disabled={busy}
            placeholder="creator@example.com"
            value={email}
            onChange={(e) => {
              const value = e.target.value;
              setEmail(value);
              if (
                retry.current &&
                value.trim().toLowerCase() !== retry.current.address
              )
                retry.current = null;
              if (
                error === messages.INVALID_INPUT &&
                emailSchema.safeParse(value).success
              )
                setError("");
              if (error === messages.INVITATION_PENDING) setError("");
            }}
          />
          <button className="primary" disabled={busy}>
            Create invitation
          </button>
        </div>
        <p>
          {demo
            ? "Preview only. Changes stay on this screen."
            : "Single-use links expire in 24 hours. Local delivery only. No email is sent."}
        </p>
      </form>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      <div className="invite-heading">
        <h2>Pending invitations</h2>
        {!demo && (
          <button
            type="button"
            aria-label="Refresh invitations"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setNote("");
              setError("");
              setConfirm("");
              setRefresh((v) => v + 1);
            }}
          >
            <RefreshCw
              size={17}
              className={busy ? "motion-safe:animate-spin" : ""}
            />
          </button>
        )}
      </div>
      {!items.length && !error && (
        <div className="invite-empty">
          <Mail size={26} />
          <p>{busy ? "Loading invitations…" : "No pending invitations"}</p>
        </div>
      )}
      {items.map((item) => (
        <div key={item.id} className="invite-row">
          <div>
            <strong>{item.email}</strong>
            <p>
              <Clock3 size={14} />
              Expires{" "}
              {new Date(item.expiresAt).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
          </div>
          {confirm === item.id ? (
            <div>
              <button onClick={() => setConfirm("")}>Cancel</button>
              <button
                className="danger"
                onClick={() =>
                  void run(async () => {
                    if (!demo) await revokeInvitation(id, item.id);
                    retry.current = null;
                    setItems((rows) =>
                      rows.filter((row) => row.id !== item.id),
                    );
                    setNote("Invitation revoked.");
                  })
                }
              >
                Confirm revoke
              </button>
            </div>
          ) : (
            <button disabled={busy} onClick={() => setConfirm(item.id)}>
              Revoke
            </button>
          )}
        </div>
      ))}
      {cursor && (
        <button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const page = await invitations(id, cursor);
              setItems((rows) => [...rows, ...page.items]);
              setCursor(page.nextCursor);
            })
          }
        >
          Load more
        </button>
      )}
    </div>
  );
}
