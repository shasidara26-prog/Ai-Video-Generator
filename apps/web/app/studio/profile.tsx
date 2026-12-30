import { useEffect, useState } from "react";
import { Check, LockKeyhole, Globe2, Mail, LoaderCircle } from "lucide-react";
import { updateProfile, type User, type Preferences } from "../session";

export function Profile({
  user: account,
  demo,
  onSaved,
}: {
  user: User;
  demo: boolean;
  onSaved: (user: User) => void;
}) {
  const user = {
    ...account,
    zone: account.zone || "UTC",
    emailReminders: account.emailReminders ?? false,
  };
  const [edits, setEdits] = useState<Partial<Preferences>>({});
  const [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false),
    [error, setError] = useState("");
  const [zones, setZones] = useState<string[]>([]);
  useEffect(() => {
    setZones(Intl.supportedValuesOf?.("timeZone") ?? []);
  }, []);
  const form = { ...user, ...edits };
  const dirty =
    form.displayName.trim() !== user.displayName ||
    form.zone !== user.zone ||
    form.emailReminders !== user.emailReminders;
  const initials = form.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  function change(fields: Partial<Preferences>) {
    setEdits({ ...edits, ...fields });
    setError("");
    setSaved(false);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !dirty) return;
    if (!form.displayName.trim()) {
      setError("Enter a display name.");
      return;
    }
    const changes: Partial<Preferences> = {};
    if (form.displayName.trim() !== user.displayName)
      changes.displayName = form.displayName.trim();
    if (form.zone !== user.zone) changes.zone = form.zone;
    if (form.emailReminders !== user.emailReminders)
      changes.emailReminders = form.emailReminders;
    setSaving(true);
    setError("");
    try {
      const updated = demo
        ? { ...user, ...changes }
        : await updateProfile(user.id, changes);
      onSaved(updated);
      setEdits({});
      setSaved(true);
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "SESSION_EXPIRED") {
        window.location.replace("/sign-in?expired");
        return;
      }
      setError(
        code === "ACCOUNT_CHANGED"
          ? "Your account changed. Reload to see your current profile."
          : code === "INVALID_INPUT"
            ? "Check your display name and time zone."
            : "Couldn’t save your changes. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <form onSubmit={save}>
      <fieldset disabled={saving}>
        <div className="profile-intro">
          <b aria-hidden>{initials || "?"}</b>
          <div>
            <h2>My profile</h2>
            <p>{user.email}</p>
          </div>
        </div>
        <label htmlFor="profile-name">Display name</label>
        <input
          id="profile-name"
          required
          maxLength={80}
          autoComplete="name"
          value={form.displayName}
          onChange={(e) => change({ displayName: e.target.value })}
        />
        <div className="profile-pair">
          <div>
            <label htmlFor="profile-email">Email address</label>
            <div className="locked">
              <input id="profile-email" readOnly value={user.email} />
              <LockKeyhole size={15} />
            </div>
          </div>
          <div>
            <label htmlFor="profile-role">Role</label>
            <div className="locked">
              <input
                id="profile-role"
                readOnly
                value={user.role === "admin" ? "Admin" : "Creator"}
              />
              <LockKeyhole size={15} />
            </div>
          </div>
        </div>
        <label htmlFor="profile-zone">Time zone</label>
        <div className="zone-field">
          <Globe2 size={17} />
          <select
            id="profile-zone"
            value={form.zone}
            onChange={(e) => change({ zone: e.target.value })}
          >
            {Array.from(
              new Set(["UTC", "Asia/Kolkata", user.zone, ...zones]),
            ).map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </div>
        <div className="reminders">
          <Mail size={19} />
          <div>
            <strong>Email reminders</strong>
            <p>
              You can save this preference now. Email delivery isn’t available
              yet.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Email reminders"
            aria-checked={form.emailReminders}
            onClick={() => change({ emailReminders: !form.emailReminders })}
          >
            <span />
          </button>
        </div>
        {demo && (
          <p className="demo-note">
            Preview only. <a href="/sign-in">Sign in</a> to save changes to your
            account.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="profile-actions">
          <span role="status">
            {saved && (
              <>
                <Check size={17} />
                {demo ? "Preview updated" : "Changes saved"}
              </>
            )}
          </span>
          <button
            type="button"
            disabled={!Object.keys(edits).length}
            onClick={() => {
              setEdits({});
              setError("");
              setSaved(false);
            }}
          >
            Cancel
          </button>
          <button className="primary" disabled={!dirty}>
            {saving ? (
              <>
                <LoaderCircle size={16} className="motion-safe:animate-spin" />{" "}
                Saving…
              </>
            ) : demo ? (
              "Update preview"
            ) : (
              "Save changes"
            )}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
