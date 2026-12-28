"use client";
import { useEffect, useState, useRef } from "react";
import { Bell, ChevronDown, LogOut, Search, UserRound } from "lucide-react";
import { session, post, type User } from "../session";
import { Theme, Logo } from "../ui";

const ideas = ["Product reveal", "Ocean documentary", "Excel tutorial"];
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

function Workspace({
  user,
  sessionError,
}: {
  user: User;
  sessionError: string;
}) {
  const [error, setError] = useState(""),
    [menu, setMenu] = useState(""),
    [busy, setBusy] = useState(false);
  const [brief, setBrief] = useState(""),
    [preview, setPreview] = useState(""),
    [term, setTerm] = useState("");
  const tools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!tools.current?.contains(e.target as Node)) setMenu("");
    }
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu("");
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", keys);
    };
  }, []);
  async function logout() {
    setBusy(true);
    try {
      await post("logout");
    } catch {
      setError("Sign out failed. Check your connection and try again.");
      setBusy(false);
      return;
    }
    location.replace("/sign-in?signedout");
  }
  const toggle = (key: string) => setMenu(menu === key ? "" : key);
  return (
    <main className="workspace">
      <header>
        <Logo />
        <div ref={tools} className="inline-tools">
          <button
            className="tool"
            aria-label="Search ideas"
            onClick={() => toggle("search")}
          >
            <Search size={18} />
          </button>
          <Theme />
          <button
            className="tool"
            aria-label="Notifications"
            onClick={() => toggle("alerts")}
          >
            <Bell size={18} />
          </button>
          <button
            className="identity"
            aria-label="Account menu"
            aria-expanded={menu === "account"}
            onClick={() => toggle("account")}
          >
            <span>
              {user.displayName}
              <small>{user.role}</small>
            </span>
            <b>
              {user.displayName
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join("")
                .toUpperCase()}
            </b>
            <ChevronDown size={15} />
          </button>
          {menu && (
            <div className="popover">
              {menu === "account" && (
                <>
                  <button onClick={() => setMenu("profile")}>
                    <UserRound size={17} />
                    My profile
                  </button>
                  <button disabled={busy} onClick={logout}>
                    <LogOut size={17} />
                    {busy ? "Signing out…" : "Sign out"}
                  </button>
                </>
              )}
              {menu === "profile" && (
                <>
                  <strong>{user.displayName}</strong>
                  <p>{user.email}</p>
                  <p>Role · {user.role}</p>
                  <button onClick={() => setMenu("account")}>
                    Back to account
                  </button>
                </>
              )}
              {menu === "alerts" && <p>No notifications yet.</p>}
              {menu === "search" && (
                <>
                  <input
                    autoFocus
                    aria-label="Search ideas"
                    value={term}
                    placeholder="Search ideas"
                    onChange={(e) => setTerm(e.target.value)}
                  />
                  {ideas
                    .filter((x) => x.toLowerCase().includes(term.toLowerCase()))
                    .map((x) => (
                      <button
                        key={x}
                        onClick={() => {
                          setBrief(x);
                          setMenu("");
                        }}
                      >
                        {x}
                      </button>
                    ))}
                </>
              )}
            </div>
          )}
        </div>
      </header>
      <section>
        {(error || sessionError) && <p role="alert">{error || sessionError}</p>}
        <h1>What will you create?</h1>
        <div className="brief">
          <textarea
            aria-label="Video brief"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="Describe a video or paste your script…"
          />
          <div>
            <span>9:16 · 45 sec · Brian</span>
            <button
              className="primary"
              disabled={!brief.trim()}
              onClick={() => setPreview(brief)}
            >
              Preview brief
            </button>
          </div>
        </div>
        <div className="ideas">
          {ideas.map((x) => (
            <button key={x} onClick={() => setBrief(x)}>
              {x}
            </button>
          ))}
        </div>
        {preview && (
          <article>
            <strong>Brief preview</strong>
            <p>{preview}</p>
          </article>
        )}
        <small>
          Local preview only. Briefs are not saved or sent for generation.
        </small>
      </section>
    </main>
  );
}
