import {
  useEffect,
  type RefObject,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  CheckCircle2,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  X,
} from "lucide-react";
import {
  brian,
  durations,
  limits,
  projectInput,
  ratios,
  styles,
  type ProjectInput,
} from "../../../../packages/runtime/project";
import { createProject } from "../session";

const sample =
  "Explain why mountain peaks turn pink just before sunrise, using a simple diagram of scattered sunlight.";
const formatNames = ["Portrait", "Landscape", "Square"];
const styleNames = ["Animated diagram", "Infographic", "Kinetic text"];

function VoiceSample() {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <audio
        ref={audio}
        preload="none"
        src="/media/solar.mp4"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= 6) e.currentTarget.pause();
        }}
      />
      <button
        type="button"
        className="sample-play"
        aria-label={playing ? "Pause Brian sample" : "Play Brian sample"}
        onClick={() => {
          const player = audio.current!;
          if (playing) player.pause();
          else {
            player.currentTime = 0;
            setFailed(false);
            void player.play().catch(() => setFailed(true));
          }
        }}
      >
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      {failed && <span role="alert">Sample unavailable</span>}
    </>
  );
}

type Pending = { key: string; input: ProjectInput };
function readPending(slot: string): Pending | null {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(slot) ?? "null");
    if (typeof value?.key !== "string" || !/^[\w-]{1,128}$/.test(value.key))
      return null;
    return { key: value.key, input: projectInput.parse(value.input) };
  } catch {
    return null;
  }
}

function validationMessage(issue: {
  path: PropertyKey[];
  code: string;
  maximum?: number | bigint;
}) {
  const field = issue.path.at(-1);
  const label =
    field === "title"
      ? "Project name"
      : field === "content"
        ? "Video brief"
        : field === "sources"
          ? "Sources"
          : issue.path[1] === "sources"
            ? "Source " +
              (Number(issue.path[2]) + 1) +
              (field === "excerpt" ? " excerpt" : " title or URL")
            : "Video settings";
  if (issue.code === "too_big")
    return field === "sources"
      ? "Add up to " + limits.sources + " sources."
      : label +
          " must be " +
          Number(issue.maximum).toLocaleString("en-US") +
          " characters or fewer.";
  return label + " is required. Enter more than spaces.";
}

type Props = {
  leaveWarning: RefObject<string>;
  userId: string;
  demo: boolean;
  initial: {
    brief: string;
    ratio: string;
    duration: string;
    voice: string;
    captions: boolean;
  };
  onSaved: () => void;
  onLibrary: () => void;
  onCancel: () => void;
};
export function CreateProject({
  userId,
  leaveWarning,
  demo,
  initial,
  onSaved,
  onLibrary,
  onCancel,
}: Props) {
  const slot = "forma:pending-project:" + userId;
  const [pending, setPending] = useState(() =>
    demo ? null : readPending(slot),
  );
  const restored = pending?.input.brief;
  const example = demo && !initial.brief;
  const [title, setTitle] = useState(
    pending?.input.title ?? (example ? "Alpine light" : ""),
  );
  const [content, setContent] = useState(
    restored?.content ?? (initial.brief || (example ? sample : "")),
  );
  const [mode, setMode] = useState<"topic" | "text">(
    restored?.inputType ?? "topic",
  );
  const [sources, setSources] = useState<ProjectInput["brief"]["sources"]>(
    restored?.sources ?? [],
  );
  const [ratio, setRatio] = useState(
    restored?.settings.aspectRatio ?? initial.ratio,
  );
  const [seconds, setSeconds] = useState(
    restored?.settings.targetSeconds ?? parseInt(initial.duration, 10),
  );
  const [voice, setVoice] = useState<string>(
    restored?.settings.voiceId ?? (initial.voice ? brian : "none"),
  );
  const [captions, setCaptions] = useState(
    restored?.settings.subtitles ?? initial.captions,
  );
  const [audience, setAudience] = useState(restored?.audience ?? "Beginners");
  const [style, setStyle] = useState<string>(
    restored?.settings.style ?? styles[0],
  );
  const [dirty, setDirty] = useState(false);
  const [backedUp, setBackedUp] = useState(!!pending);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  useEffect(() => {
    if (saved || (!dirty && !saving && !pending)) return;
    leaveWarning.current = dirty
      ? "Discard unsaved project changes?"
      : backedUp
        ? "The save is unconfirmed. Leave and resume it in this tab later?"
        : "Leaving may lose the pending save. Leave anyway?";
    function warn(e: BeforeUnloadEvent) {
      if (leaveWarning.current && (dirty || !backedUp)) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      leaveWarning.current = "";
      window.removeEventListener("beforeunload", warn);
    };
  }, [saved, dirty, saving, pending, backedUp, leaveWarning]);
  function changed() {
    setDirty(true);
    setError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const result = projectInput.safeParse({
      title,
      brief: {
        inputType: mode,
        content,
        audience,
        sources,
        settings: {
          aspectRatio: ratio,
          targetSeconds: seconds,
          style,
          voiceId: voice,
          subtitles: captions,
        },
      },
    });
    if (!result.success) {
      setError(validationMessage(result.error.issues[0]));
      return;
    }
    const same =
      pending && JSON.stringify(pending.input) === JSON.stringify(result.data);
    if (
      pending &&
      !same &&
      !window.confirm(
        "The previous save may have succeeded. Create a separate project with your changes?",
      )
    )
      return;
    setSaving(true);
    setError("");
    try {
      let receipt: { title: string } = result.data;
      if (!demo) {
        const operation = same
          ? pending
          : { key: crypto.randomUUID(), input: result.data };
        setPending(operation);
        setDirty(false);
        try {
          window.sessionStorage.setItem(slot, JSON.stringify(operation));
          setBackedUp(true);
        } catch {
          setBackedUp(false);
        }
        receipt = await createProject(userId, operation.input, operation.key);
        try {
          if (readPending(slot)?.key === operation.key)
            window.sessionStorage.removeItem(slot);
        } catch {
          /* A retry with this key still returns the same receipt. */
        }
        setPending(null);
      }
      setSaved(receipt.title);
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error &&
          ["ACCOUNT_CHANGED", "SESSION_EXPIRED"].includes(e.message)
          ? "Your session changed. Sign in again before creating a project."
          : "Couldn’t confirm the save. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  if (saved)
    return (
      <div className="project-page project-done" role="status">
        <CheckCircle2 size={36} />
        <h1>{demo ? "Preview complete" : "Project created"}</h1>
        <p>
          “{saved}”{" "}
          {demo
            ? "was previewed only. Sign in to save a draft."
            : "is saved as a private draft in your project library."}
        </p>
        <button className="primary" onClick={demo ? onCancel : onLibrary}>
          {demo ? "Back to dashboard" : "View project library"}
        </button>
      </div>
    );
  return (
    <div className="project-page">
      <div className="project-heading">
        <h1>Create project</h1>
        <span>
          <LockKeyhole size={14} />
          {demo ? "Preview only" : "Private workspace"}
        </span>
      </div>
      <div className="project-layout">
        <form onSubmit={submit} onChange={changed}>
          {pending && !saving && (
            <p role="status" className="project-note">
              {backedUp
                ? "Save unconfirmed. Submit the unchanged draft to recover the original result."
                : "Tab storage unavailable. Retry here before leaving."}
            </p>
          )}
          <fieldset disabled={saving}>
            <label>
              Project name
              <input
                required
                maxLength={limits.title}
                placeholder="Alpine light"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <div className="brief-header">
              <label htmlFor="project-brief">Video brief</label>
              <div className="segments" role="group" aria-label="Input type">
                {(["topic", "text"] as const).map((x) => (
                  <button
                    type="button"
                    key={x}
                    aria-pressed={mode === x}
                    onClick={() => {
                      changed();
                      setMode(x);
                    }}
                  >
                    {x === "topic" ? "Topic" : "Paste text"}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="project-brief"
              rows={4}
              maxLength={limits.content}
              required
              placeholder={
                mode === "topic"
                  ? sample
                  : "Paste the text you want to turn into a video…"
              }
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            {content.length >= limits.content && (
              <p role="alert">
                Video brief limit reached (
                {limits.content.toLocaleString("en-US")} characters). Check the
                ending before continuing.
              </p>
            )}
            <div className="project-pair">
              <label>
                Audience
                <select
                  name="audience"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                >
                  {[
                    "Beginners",
                    "General audience",
                    "Students",
                    "Professionals",
                    "Experts",
                  ].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <button
                className="add-source"
                type="button"
                disabled={sources.length >= limits.sources}
                onClick={() => {
                  changed();
                  setSources([
                    ...sources,
                    { id: crypto.randomUUID(), source: "", excerpt: "" },
                  ]);
                }}
              >
                <Plus size={16} />
                Add source
              </button>
            </div>
            {sources.map((source, i) => (
              <div key={source.id} className="source-entry">
                <div className="brief-header">
                  <label htmlFor={source.id}>Source {i + 1}</label>
                  <button
                    type="button"
                    aria-label={"Remove source " + (i + 1)}
                    onClick={() => {
                      changed();
                      setSources(sources.filter((s) => s !== source));
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
                <input
                  id={source.id}
                  required
                  maxLength={limits.source}
                  placeholder="Title or URL"
                  value={source.source}
                  onChange={(e) =>
                    setSources(
                      sources.map((s) =>
                        s === source ? { ...s, source: e.target.value } : s,
                      ),
                    )
                  }
                />
                <label>
                  Source {i + 1} excerpt
                  <textarea
                    required
                    rows={3}
                    maxLength={limits.excerpt}
                    value={source.excerpt}
                    onChange={(e) =>
                      setSources(
                        sources.map((s) =>
                          s === source ? { ...s, excerpt: e.target.value } : s,
                        ),
                      )
                    }
                  />
                </label>
              </div>
            ))}
            <h2>Video settings</h2>
            <div className="project-pair">
              <label>
                Format
                <select
                  value={ratio}
                  onChange={(e) => setRatio(e.target.value)}
                >
                  {ratios.map((x, i) => (
                    <option key={x} value={x}>
                      {x} {formatNames[i]}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                Duration
                <div role="group" aria-label="Duration" className="segments">
                  {durations.map((x) => (
                    <button
                      type="button"
                      key={x}
                      aria-pressed={seconds === x}
                      onClick={() => {
                        changed();
                        setSeconds(x);
                      }}
                    >
                      {x}s
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="project-pair">
              <label>
                Visual style
                <select
                  name="style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                >
                  {styles.map((x, i) => (
                    <option key={x} value={x}>
                      {styleNames[i]}
                    </option>
                  ))}
                </select>
              </label>
              <div>
                <label htmlFor="project-voice">Voice</label>
                <div className="voice-field">
                  <select
                    id="project-voice"
                    value={voice}
                    onChange={(e) => setVoice(e.target.value)}
                  >
                    <option value={brian}>Brian · English</option>
                    <option value="none">No narration</option>
                  </select>
                  {voice === brian && <VoiceSample />}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={captions}
              className="project-switch"
              onClick={() => {
                changed();
                setCaptions(!captions);
              }}
            >
              Captions
              <span />
            </button>
            {error && <p role="alert">{error}</p>}
            <div className="project-actions">
              <button type="button" onClick={onCancel}>
                Cancel
              </button>
              <button type="submit" className="primary">
                {saving ? "Saving…" : "Create project"} <ArrowRight size={17} />
              </button>
            </div>
            <p className="project-note">
              {demo
                ? "Preview only. Sign in to save projects."
                : "Saves a draft. Video generation comes later."}
            </p>
          </fieldset>
        </form>
        <figure>
          <div
            className="project-cover"
            style={{ aspectRatio: ratio.replace(":", " / ") }}
          >
            <div
              className="cover-art"
              style={{ animationPlayState: paused ? "paused" : "running" }}
            />
            <button
              type="button"
              aria-label={paused ? "Play preview" : "Pause preview"}
              onClick={() => setPaused(!paused)}
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
            <strong>{title.trim() || "Untitled project"}</strong>
          </div>
          <figcaption>
            Style preview{" "}
            <span>
              {ratio} · {seconds}s
            </span>
          </figcaption>
        </figure>
      </div>
    </div>
  );
}
