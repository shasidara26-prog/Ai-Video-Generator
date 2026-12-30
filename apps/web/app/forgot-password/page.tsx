"use client";
import { useState, type FormEvent } from "react";
import { AccessLayout } from "../auth-form";
import { post } from "../session";

export default function ForgotPassword() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await post("forgot-password", {
        email: new FormData(e.currentTarget).get("email"),
      });
      setSent(true);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      setError(
        code === "INVALID_INPUT"
          ? "Enter a valid email address."
          : code === "RATE_LIMITED"
            ? "Too many requests. Try again in a minute."
            : "Password recovery is unavailable. Please try again later.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AccessLayout>
      {sent ? (
        <>
          <h1>Reset requested</h1>
          <p role="status">
            If that email belongs to an active account, check the local mailbox
            in <code>.local/reset-mail/</code> for a link. No email is sent
            during the pilot. Only the latest link works, and it expires in 15
            minutes.
          </p>
          <p>
            <a href="/forgot-password">Try another email</a>
          </p>
        </>
      ) : (
        <>
          <h1>Forgot password?</h1>
          <p>Enter your studio email to request a password reset link.</p>
          <form method="post" onSubmit={submit}>
            <label>
              Email address
              <span className="field">
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="you@example.com"
                />
              </span>
            </label>
            <button className="primary" disabled={busy}>
              {busy ? "Requesting…" : "Request reset link"}
            </button>
          </form>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      <p>
        <a href="/sign-in">Back to sign in</a>
      </p>
    </AccessLayout>
  );
}
