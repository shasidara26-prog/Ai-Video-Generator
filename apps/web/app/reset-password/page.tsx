"use client";
import { useEffect, useState } from "react";
import { post } from "../session";
import { AccessLayout } from "../auth-form";
import { Security } from "../studio/security";

export default function ResetPassword() {
  const [token, setToken] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let version = 0;
    function openLink() {
      const value = window.location.hash.slice(1);
      const id = ++version;
      if (value)
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname,
        );
      setError("");
      if (!/^[\w-]{43}$/.test(value)) {
        setToken("");
        return;
      }
      setToken(undefined);
      post("validate-reset", { token: value })
        .then(() => {
          if (id === version) setToken(value);
        })
        .catch((err) => {
          if (id !== version) return;
          if (err.message === "RESET_INVALID") setToken("");
          else
            setError(
              err.message === "RATE_LIMITED"
                ? "Too many attempts. Reopen your link in a minute."
                : "Unable to verify this link. Reopen it and try again.",
            );
        });
    }
    // Wait until Strict Mode's initial setup/cleanup has finished before consuming the fragment.
    queueMicrotask(() => {
      if (version === 0) openLink();
    });
    window.addEventListener("hashchange", openLink);
    return () => {
      version++;
      window.removeEventListener("hashchange", openLink);
    };
  }, []);
  return (
    <AccessLayout>
      {error ? (
        <p role="alert">{error}</p>
      ) : token === undefined ? (
        <p role="status">Opening reset link…</p>
      ) : token ? (
        <>
          <h1>Reset password</h1>
          <p>
            Choose a new password for your studio. This will sign you out on all
            devices.
          </p>
          <Security
            key={token}
            token={token}
            onInvalid={() =>
              setToken((current) => (current === token ? "" : current))
            }
          />
        </>
      ) : (
        <>
          <h1>Reset link unavailable</h1>
          <p role="alert">This link is invalid, expired or already used.</p>
          <p>
            <a href="/forgot-password">Request a new link</a>
          </p>
        </>
      )}
      <p>
        <a href="/sign-in">Back to sign in</a>
      </p>
    </AccessLayout>
  );
}
