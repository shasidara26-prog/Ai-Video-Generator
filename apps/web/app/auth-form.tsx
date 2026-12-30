"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { Logo, Theme } from "./ui";
import { post, session } from "./session";
const messages: Record<string, string> = {
  INVALID_CREDENTIALS: "Email or password is incorrect.",
  RATE_LIMITED: "Too many attempts. Please wait a minute and try again.",
  CSRF_INVALID: "Please reload the page and try again.",
  INVALID_INPUT: "Check your details and try again.",
  ACCOUNT_EXISTS: "This account already exists. Please sign in.",
};
export function Access({ join = false }: { join?: boolean }) {
  const [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [invalid, setInvalid] = useState(false);
  const [invite, setInvite] = useState<{
    token: string;
    email: string;
    role: string;
  }>();
  useEffect(() => {
    let alive = true;
    if (join) {
      const token = location.hash.slice(1);
      if (!token) {
        setInvalid(true);
        return;
      }
      post("invitation", { token })
        .then(({ email, role }) => {
          if (alive) setInvite({ token, email, role });
        })
        .catch((e) => {
          if (!alive) return;
          if (e.message === "INVITATION_INVALID") setInvalid(true);
          else
            setError(
              "Unable to verify invitation. Please reload to try again.",
            );
        });
    } else {
      const state = new URLSearchParams(location.search);
      if (state.has("passwordChanged"))
        setNote("Password updated. Sign in with your new password.");
      if (state.has("signedout")) setNote("You’ve signed out.");
      if (state.has("expired"))
        setNote("Your session expired. Sign in again to continue.");
      session()
        .then((user) => {
          if (alive && user) location.replace("/studio");
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [join]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setNote("");
    setError("");
    try {
      const password = fields.get("password");
      if (join)
        await post("register", {
          token: invite?.token,
          displayName: fields.get("displayName"),
          password,
        });
      else await post("login", { email: fields.get("email"), password });
      location.replace("/studio");
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "INVITATION_INVALID") setInvalid(true);
      else
        setError(
          messages[code] ||
            "Can’t reach the sign-in service. Please try again.",
        );
      setBusy(false);
    }
  }
  return (
    <main className="access">
      <div className="entry">
        <header>
          <Logo />
          <div className="inline-tools">
            <a href="/">
              <ArrowLeft size={15} />
              Back to home
            </a>
            <Theme />
          </div>
        </header>
        <div className="form-wrap">
          <h1>
            {invalid
              ? "Invitation unavailable"
              : join
                ? "Join Forma"
                : "Welcome back"}
          </h1>
          <p>
            {invalid
              ? "This link has expired or has already been used. Ask your administrator for a new invitation."
              : join
                ? invite
                  ? "Create your " +
                    invite.role +
                    " account to enter the studio."
                  : "Checking your invitation…"
                : "Sign in to your Forma studio workspace."}
          </p>
          {note && <p role="status">{note}</p>}
          {!invalid && (!join || invite) && (
            <form method="post" onSubmit={submit}>
              <label>
                Email address
                <span className="field">
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                    readOnly={join}
                    defaultValue={invite?.email}
                  />
                  {join && <LockKeyhole size={16} />}
                </span>
              </label>
              {join && (
                <label>
                  Display name
                  <input
                    name="displayName"
                    autoComplete="name"
                    placeholder="Your name"
                    required
                    maxLength={80}
                  />
                </label>
              )}
              <label htmlFor="password">Password</label>
              <div className="field">
                <input
                  id="password"
                  type={visible ? "text" : "password"}
                  name="password"
                  required
                  autoComplete={join ? "new-password" : "current-password"}
                  maxLength={256}
                  pattern={join ? ".*\\S.*" : undefined}
                  title={
                    join
                      ? "Include at least one non-whitespace character."
                      : undefined
                  }
                  minLength={join ? 12 : 1}
                  placeholder={
                    join ? "At least 12 characters" : "Enter your password"
                  }
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <button className="primary" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : join
                    ? "Create account and join"
                    : "Sign in"}
              </button>
            </form>
          )}
          {error && <p role="alert">{error}</p>}
          {join ? (
            <p>
              Already a member? <a href="/sign-in">Sign in</a>
            </p>
          ) : (
            <>
              <p>New to Forma? Open your invitation link to join.</p>
              <details>
                <summary>Forgot password?</summary>Contact your workspace
                administrator for help with account access.
              </details>
            </>
          )}
        </div>
      </div>
      <div className="art" aria-hidden="true">
        <div className="sculpture">
          {Array.from({ length: 20 }, (_, i) => (
            <i
              key={i}
              style={{
                transform:
                  "translateY(" +
                  (i - 9.5) * 3.1 +
                  "%) rotate(" +
                  (i - 9.5) * 6 +
                  "deg) rotateY(" +
                  (-40 + i * 4) +
                  "deg)",
              }}
            />
          ))}
        </div>
      </div>
    </main>
  );
}
