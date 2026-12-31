"use client";
import { useEffect, useState, useRef } from "react";
import {
  Bell,
  ChevronDown,
  LogOut,
  Search,
  UserRound,
  Menu,
  House,
  Folder,
  LayoutTemplate,
  Images,
  CalendarDays,
  Zap,
  Users,
  Settings,
  Captions,
  AudioLines,
  ArrowUpRight,
  X,
  Play,
  ArrowRight,
} from "lucide-react";
import { Theme, Logo } from "../ui";
import { post, type User } from "../session";
import { Security } from "./security";
import { Members } from "./members";
import { Team } from "./team";
import { Profile } from "./profile";
import { limits } from "../../../../packages/runtime/project";
import { Library } from "./library";
import { CreateProject } from "./create-project";
import { Film } from "./film";
const ideas = ["Product reveal", "Ocean documentary", "Excel tutorial"];
const clips = [
  {
    id: "open-water",
    title: "Open water",
    length: "00:12",
    type: "Studio reel",
  },
  { id: "solar", title: "Solar power", length: "00:24", type: "Explainer" },
  { id: "excel", title: "Excel VBA", length: "00:37", type: "Tutorial" },
];
const pages = [
  ["Home", House],
  ["Projects", Folder],
  ["Templates", LayoutTemplate],
  ["Media", Images],
  ["Calendar", CalendarDays],
  ["Automations", Zap],
  ["Team", Users],
  ["Settings", Settings],
] as const;
function canLeave(message: string) {
  return !message || window.confirm(message);
}
export function Workspace({
  user: account,
  onSaved,
  demo = false,
  sessionError,
}: {
  user: User;
  onSaved?: (user: User) => void;
  demo?: boolean;
  sessionError: string;
}) {
  const [local, setLocal] = useState(account);
  const user = demo ? local : account;
  const [fromLibrary, setFromLibrary] = useState(false);
  const leaveWarning = useRef("");
  const [settings, setSettings] = useState("");
  useEffect(() => {
    const sync = () => {
      const tab = window.location.hash.slice(1);
      if (tab !== "create-project" && !canLeave(leaveWarning.current)) {
        window.history.replaceState(null, "", "#create-project");
        return;
      }
      setSettings(
        tab === "projects" ||
          tab === "create-project" ||
          tab === "profile" ||
          tab === "security" ||
          ((tab === "team" || tab === "members") && user.role === "admin")
          ? tab
          : "",
      );
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [user.role]);
  const activePage =
    settings === "projects" || settings === "create-project"
      ? "Projects"
      : settings === "team" || settings === "members"
        ? "Team"
        : settings
          ? "Settings"
          : "Home";
  function navigate(
    tab:
      | "projects"
      | "create-project"
      | "members"
      | "team"
      | "profile"
      | "security"
      | "home",
  ) {
    if (tab === "create-project") setFromLibrary(settings === "projects");
    if (tab !== "create-project") {
      if (!canLeave(leaveWarning.current)) return false;
      leaveWarning.current = "";
    }
    setSettings(tab === "home" ? "" : tab);
    setMenu("");
    setDrawer(false);
    if (window.location.hash !== "#" + tab) window.location.hash = tab;
    return true;
  }
  const [error, setError] = useState(""),
    [menu, setMenu] = useState(""),
    [busy, setBusy] = useState(false);
  const [brief, setBrief] = useState(""),
    [term, setTerm] = useState("");
  const [compact, setCompact] = useState(false),
    [drawer, setDrawer] = useState(false),
    [panel, setPanel] = useState(""),
    [ratio, setRatio] = useState("9:16"),
    [duration, setDuration] = useState("45s"),
    [voice, setVoice] = useState("Brian"),
    [captions, setCaptions] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const clip = clips.find((c) => c.title === panel);
  useEffect(() => {
    if (panel) dialog.current?.showModal?.();
    else dialog.current?.close?.();
  }, [panel]);
  const tools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!tools.current?.contains(e.target as Node)) setMenu("");
    }
    function keys(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu("");
        setDrawer(false);
      }
    }
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", keys);
    };
  }, []);
  async function logout() {
    if (!canLeave(leaveWarning.current)) return;
    setBusy(true);
    try {
      await post("logout");
    } catch {
      setError("Sign out failed. Check your connection and try again.");
      setBusy(false);
      return;
    }
    leaveWarning.current = "";
    location.replace("/sign-in?signedout");
  }
  const toggle = (key: string) => setMenu(menu === key ? "" : key);
  return (
    <main
      className={
        "workspace" + (compact ? " compact" : "") + (drawer ? " drawer" : "")
      }
    >
      <header>
        <div className="brandgroup">
          <button
            aria-label="Toggle navigation"
            onClick={() =>
              window.matchMedia("(max-width: 950px)").matches
                ? setDrawer(!drawer)
                : setCompact(!compact)
            }
          >
            <Menu size={20} />
          </button>
          <Logo />
          <span>
            {activePage}
            {settings === "create-project" && " / Create project"}
          </span>
        </div>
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
                  <button onClick={() => navigate("profile")}>
                    <UserRound size={17} />
                    My profile
                  </button>
                  {demo ? (
                    <a href="/sign-in">Sign in</a>
                  ) : (
                    <button disabled={busy} onClick={logout}>
                      <LogOut size={17} />
                      {busy ? "Signing out…" : "Sign out"}
                    </button>
                  )}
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
                          if (!navigate("home")) return;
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
      <div className="studio-body">
        {drawer && (
          <button
            aria-label="Close navigation"
            className="shade"
            onClick={() => setDrawer(false)}
          />
        )}
        <nav aria-label="Studio">
          {pages.map(([name, Icon]) =>
            name === "Team" && user.role !== "admin" ? null : (
              <button
                title={name}
                key={name}
                aria-label={name}
                aria-current={name === activePage ? "page" : undefined}
                onClick={() => {
                  setDrawer(false);
                  if (name === "Team") navigate("team");
                  else if (name === "Projects") navigate("projects");
                  else if (name === "Home" || name === "Settings")
                    navigate(name === "Settings" ? "profile" : "home");
                  else setPanel(name);
                }}
              >
                <Icon size={18} />
                <span>{name}</span>
              </button>
            ),
          )}
        </nav>
        <section>
          {(error || sessionError) && (
            <p role="alert">{error || sessionError}</p>
          )}
          {/* Keep the same query and controls alive during a round trip to Create. */}
          {(settings === "projects" ||
            (fromLibrary && settings === "create-project")) && (
            <Library
              active={settings === "projects"}
              userId={user.id}
              demo={demo}
              onCreate={() => navigate("create-project")}
            />
          )}
          {settings === "projects" ? null : settings === "create-project" ? (
            <CreateProject
              userId={user.id}
              demo={demo}
              leaveWarning={leaveWarning}
              initial={{ brief, ratio, duration, voice, captions }}
              onLibrary={() => navigate("projects")}
              onSaved={() => {
                setBrief("");
                if (!demo) setFromLibrary(false);
              }}
              onCancel={() => navigate(fromLibrary ? "projects" : "home")}
            />
          ) : activePage === "Team" && user.role === "admin" ? (
            <div className="profile-page team-page">
              <h1>Team</h1>
              <div className="profile-tabs">
                <button
                  aria-current={settings === "team" ? "page" : undefined}
                  onClick={() => navigate("team")}
                >
                  Invitations
                </button>
                <button
                  aria-current={settings === "members" ? "page" : undefined}
                  onClick={() => navigate("members")}
                >
                  Members
                </button>
              </div>
              {settings === "members" ? (
                <Members id={user.id} demo={demo} />
              ) : (
                <Team id={user.id} demo={demo} />
              )}
            </div>
          ) : settings ? (
            <div className="profile-page">
              <h1>Settings</h1>
              <div className="profile-tabs">
                <button
                  aria-current={settings === "profile" ? "page" : undefined}
                  onClick={() => navigate("profile")}
                >
                  Profile
                </button>
                <button
                  aria-current={settings === "security" ? "page" : undefined}
                  onClick={() => navigate("security")}
                >
                  Security
                </button>
              </div>
              {settings === "security" ? (
                <Security user={user} demo={demo} />
              ) : (
                <Profile
                  user={user}
                  demo={demo}
                  onSaved={onSaved ?? setLocal}
                />
              )}
            </div>
          ) : (
            <>
              <div className="screening">
                <div className="composer">
                  <h1>Create a video</h1>
                  <textarea
                    maxLength={limits.content}
                    value={brief}
                    aria-label="Video brief"
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="Describe a video or paste a script…"
                  />
                  {brief.length >= limits.content && (
                    <p role="alert">
                      Video brief limit reached (
                      {limits.content.toLocaleString("en-US")} characters).
                      Check the ending before continuing.
                    </p>
                  )}
                  <div className="options">
                    <select
                      aria-label="Aspect ratio"
                      value={ratio}
                      onChange={(e) => setRatio(e.target.value)}
                    >
                      {["9:16", "16:9", "1:1"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Duration"
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                    >
                      {["30s", "45s", "60s"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <button
                      aria-pressed={!!voice}
                      title="Toggle Brian narration"
                      onClick={() => setVoice(voice ? "" : "Brian")}
                    >
                      <AudioLines size={15} /> Voice
                    </button>
                    <button
                      aria-pressed={captions}
                      onClick={() => setCaptions(!captions)}
                    >
                      <Captions size={16} /> Captions
                    </button>
                  </div>
                  <button
                    className="primary"
                    disabled={brief.length > limits.content}
                    onClick={() => navigate("create-project")}
                  >
                    Create project <ArrowRight size={17} />
                  </button>
                </div>
                <Film />
              </div>
              <div className="work-heading">
                <h2>Recent work</h2>
                <button onClick={() => navigate("projects")}>
                  All projects <ArrowUpRight size={16} />
                </button>
              </div>
              <div className="shelf">
                {clips.map((c) => (
                  <button key={c.id} onClick={() => setPanel(c.title)}>
                    <span
                      className="poster"
                      style={{
                        backgroundImage: "url(/media/" + c.id + ".jpg)",
                      }}
                    >
                      <Play size={18} fill="white" />
                    </span>
                    <span>
                      <b>{c.title}</b>
                      <time>{c.length}</time>
                      <em>{c.type}</em>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}{" "}
        </section>
      </div>
      <dialog
        ref={dialog}
        onCancel={() => setPanel("")}
        onClick={(e) => {
          if (e.target === dialog.current) setPanel("");
        }}
      >
        <div className="panel-content">
          <div className="work-heading">
            <h2>{panel}</h2>
            <button aria-label="Close" onClick={() => setPanel("")}>
              <X size={20} />
            </button>
          </div>
          {clip ? (
            <video
              key={clip.id}
              controls
              autoPlay
              playsInline
              src={"/media/" + clip.id + ".mp4"}
            />
          ) : panel === "Templates" ? (
            <>
              <p>Choose a starting point for your video.</p>
              {ideas.map((x) => (
                <button
                  className="row"
                  key={x}
                  onClick={() => {
                    if (!navigate("home")) return;
                    setBrief(x);
                    setPanel("");
                  }}
                >
                  {x}
                  <ArrowRight size={16} />
                </button>
              ))}
            </>
          ) : panel === "Media" ? (
            <>
              <p>Sample videos</p>
              {clips.map((c) => (
                <button
                  className="row"
                  key={c.id}
                  onClick={() => setPanel(c.title)}
                >
                  {c.title}
                  <Play size={16} />
                </button>
              ))}
            </>
          ) : panel ? (
            <p>{panel} is planned for a future release.</p>
          ) : null}
        </div>
      </dialog>
    </main>
  );
}
