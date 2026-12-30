import { useState } from "react";
import { Eye, EyeOff, Check, ShieldCheck, LoaderCircle } from "lucide-react";
import { post, changePassword, type User } from "../session";

const fields = [
  ["current", "Current password"],
  ["next", "New password"],
  ["confirm", "Confirm new password"],
] as const;
const blank = { current: "", next: "", confirm: "" };

type PasswordProps =
  { user: User; demo: boolean } | { token: string; onInvalid: () => void };
export function Security(props: PasswordProps) {
  const reset = "token" in props;
  const demo = !reset && props.demo;
  const [values, setValues] = useState(blank);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const { current, next, confirm } = values;
  const tooLong = "Use no more than 256 characters.";
  const problems = {
    current: current.length > 256 ? tooLong : "",
    next: !next
      ? ""
      : next.length > 256
        ? tooLong
        : !next.trim()
          ? "Include at least one non-whitespace character."
          : next.length < 12
            ? "Use at least 12 characters."
            : current === next
              ? "Choose a different password."
              : "",
    confirm:
      confirm.length > 256
        ? tooLong
        : confirm && confirm !== next
          ? "Passwords don’t match."
          : "",
  };
  const valid =
    (reset || !!current) &&
    !!next &&
    !!confirm &&
    !Object.values(problems).some(Boolean);
  function clear() {
    setValues(blank);
    setShown({});
    setError("");
    setPreview(false);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    if (demo) {
      clear();
      setPreview(true);
      return;
    }
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    setShown({});
    try {
      if (reset)
        await post("reset-password", { token: props.token, password: next });
      else await changePassword(props.user.id, current, next);
      if (!form.isConnected) return;
      clear();
      location.replace("/sign-in?passwordChanged");
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (reset && code === "RESET_INVALID") return props.onInvalid();
      if (code === "SESSION_EXPIRED") {
        location.replace("/sign-in?expired");
        return;
      }
      if (code === "ACCOUNT_CHANGED") clear();
      setError(
        code === "INCORRECT_PASSWORD"
          ? "Your current password is incorrect."
          : code === "ACCOUNT_CHANGED"
            ? "Your account changed. Reload before continuing."
            : code === "RATE_LIMITED"
              ? "Too many attempts. Wait a minute and try again."
              : code === "INVALID_INPUT"
                ? "Choose a different password with 12–256 characters."
                : "Couldn’t confirm the change. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="security-form" method="post" onSubmit={submit}>
      <fieldset disabled={busy}>
        {!reset && (
          <div className="profile-intro">
            <div className="security-icon">
              <ShieldCheck size={25} />
            </div>
            <div>
              <h2>Change password</h2>
              <p>
                {demo
                  ? "Preview only. Use sample text. Nothing is saved."
                  : "Updating your password signs you out on all devices, including this one."}
              </p>
            </div>
          </div>
        )}
        {fields.map(([key, label]) => {
          if (reset && key === "current") return null;
          const id = "password-" + key;
          const invalid = !!problems[key];
          const matched = key === "confirm" && valid;
          const feedback =
            problems[key] ||
            (key === "next"
              ? "Use 12–256 characters."
              : matched
                ? "Passwords match"
                : "");
          return (
            <div key={key}>
              <label htmlFor={id}>{label}</label>
              <div className="field">
                <input
                  required
                  id={id}
                  type={shown[key] ? "text" : "password"}
                  value={values[key]}
                  minLength={key === "current" ? 1 : 12}
                  autoComplete={
                    demo
                      ? "off"
                      : key === "current"
                        ? "current-password"
                        : "new-password"
                  }
                  aria-invalid={invalid}
                  aria-describedby={feedback ? id + "-hint" : undefined}
                  onChange={(e) => {
                    setValues({ ...values, [key]: e.target.value });
                    setError("");
                    setPreview(false);
                  }}
                />
                <button
                  type="button"
                  aria-label={
                    (shown[key] ? "Hide " : "Show ") + label.toLowerCase()
                  }
                  onClick={() => setShown({ ...shown, [key]: !shown[key] })}
                >
                  {shown[key] ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {feedback && (
                <p
                  id={id + "-hint"}
                  className="password-feedback"
                  aria-live="polite"
                  data-error={invalid}
                >
                  {matched && <Check size={15} />}
                  {feedback}
                  {key === "next" && (
                    <span className="password-count">{next.length}/256</span>
                  )}
                </p>
              )}
            </div>
          );
        })}
        {error && <p role="alert">{error}</p>}
        {preview && (
          <p className="demo-note" role="status">
            Validation passed. <a href="/sign-in">Sign in</a> to update your
            password.
          </p>
        )}
        <div className={reset ? undefined : "profile-actions"}>
          {!reset && (
            <button type="button" onClick={clear}>
              Cancel
            </button>
          )}
          <button className="primary" disabled={!valid}>
            {busy ? (
              <>
                <LoaderCircle size={16} className="motion-safe:animate-spin" />
                Updating…
              </>
            ) : demo ? (
              "Test password form"
            ) : reset ? (
              "Save new password"
            ) : (
              "Update password"
            )}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
