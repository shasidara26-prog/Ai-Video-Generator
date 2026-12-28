"use client";
import { useEffect, useState } from "react";
import { Workspace } from "./workspace";
import { session, type User } from "../session";

export default function Studio() {
  const [user, setUser] = useState<User | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    let latest = 0;
    async function load() {
      const check = ++latest;
      try {
        const current = await session();
        if (!alive || check !== latest) return;
        if (!current) {
          setUser(null);
          location.replace("/sign-in?expired");
          return;
        }
        setError("");
        setUser(current);
      } catch {
        if (alive && check === latest)
          setError("Unable to check your session. Reload to retry.");
      }
    }
    const other = (event: StorageEvent) => {
      if (event.key === "forma-login") void load();
      if (event.key === "forma-logout") {
        latest++;
        setUser(null);
        location.replace("/sign-in?signedout");
      }
    };
    void load();
    const timer = setInterval(load, 5 * 60 * 1000);
    window.addEventListener("pageshow", load);
    window.addEventListener("storage", other);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearInterval(timer);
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
  return <Workspace key={user.id} user={user} sessionError={error} />;
}
