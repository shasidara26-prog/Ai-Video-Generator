"use client";
import { useEffect, useState, useRef } from "react";
import { Workspace } from "./workspace";
import { session, type User } from "../session";

export default function Studio() {
  const [user, setUser] = useState<User | null>(null),
    [error, setError] = useState("");
  const latest = useRef(0);
  const lastSave = useRef<User | null>(null);
  useEffect(() => {
    let alive = true;
    let pending = 0;

    async function load() {
      pending++;
      const check = ++latest.current;
      const savedAtStart = lastSave.current;
      try {
        const current = await session();
        if (!alive || check !== latest.current) return;
        if (!current) {
          setUser(null);
          location.replace("/sign-in?expired");
          return;
        }
        // An overlapping GET may have read the profile before PATCH committed.
        // Recheck only that account. Never suppress a different account or logout.
        if (
          savedAtStart !== lastSave.current &&
          current.id === lastSave.current?.id
        ) {
          void load();
          return;
        }
        setError("");
        setUser(current);
      } catch {
        if (alive && check === latest.current)
          setError("Unable to check your session. Reload to retry.");
      } finally {
        pending--;
      }
    }
    const other = (event: StorageEvent) => {
      if (event.key === "forma-login") void load();
      if (event.key === "forma-logout") {
        latest.current++;
        setUser(null);
        location.replace("/sign-in?signedout");
      }
    };
    void load();
    // Check visible studios promptly without queuing polls behind a slow request.
    const visible = () => {
      if (!document.hidden) void load();
    };
    const timer = window.setInterval(() => {
      if (!pending) visible();
    }, 10_000);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", load);
    window.addEventListener("storage", other);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", load);
      window.removeEventListener("storage", other);
      window.removeEventListener("focus", load);
    };
  }, []);
  if (!user)
    return (
      <main className="p-10" role="status">
        {error || "Checking your session…"} <a href="/">Back to home</a>
      </main>
    );
  return (
    <Workspace
      key={user.id}
      onSaved={(updated) => {
        lastSave.current = updated;
        setUser((previous) =>
          previous?.id === updated.id ? updated : previous,
        );
      }}
      user={user}
      sessionError={error}
    />
  );
}
