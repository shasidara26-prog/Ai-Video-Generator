"use client";
import { useEffect, useRef, useState } from "react";
import "./home.css";
import { Theme } from "./ui";
import { session } from "./session";

const films = [
  { id: "open-water", title: "Open water", type: "Studio reel" },
  {
    id: "solar",
    title: "From sunlight to lamplight",
    type: "Animated explainer",
  },
  { id: "excel", title: "Excel VBA", type: "Software tutorial" },
];
const steps = [
  [
    "Create",
    "Start with a script or prompt",
    "Describe your idea and turn it into a scene-by-scene draft.",
  ],
  [
    "Edit",
    "Refine every frame",
    "Adjust the narration, visuals and captions for each scene.",
  ],
  [
    "Publish",
    "Export and schedule",
    "Review your cut, download the video or schedule it for Instagram.",
  ],
];
function Brand() {
  return (
    <a href="#top" className="brand" aria-label="Forma home">
      <svg
        viewBox="0 0 32 32"
        width="28"
        height="28"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M2 30V3H31L23 11H10V22ZM13 14H25L13 26Z" />
      </svg>
      Forma
    </a>
  );
}
function Play({ paused = true }: { paused?: boolean }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={paused ? "M4 1.5 14 8 4 14.5Z" : "M3 2H7V14H3ZM9 2H13V14H9Z"} />
    </svg>
  );
}
function Sources({ id }: { id: string }) {
  return (
    <>
      <source src={"/media/" + id + ".webm"} type="video/webm" />
      <source src={"/media/" + id + ".mp4"} type="video/mp4" />
    </>
  );
}
export default function Home() {
  const [signed, setSigned] = useState(false);
  useEffect(() => {
    const sync = () => {
      void session()
        .then((u) => setSigned(!!u))
        .catch(() => setSigned(false));
    };
    sync();
    window.addEventListener("pageshow", sync);
    return () => window.removeEventListener("pageshow", sync);
  }, []);
  const hero = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const resume = useRef(false);
  const [active, setActive] = useState<number | null>(null);
  const [paused, setPaused] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    const video = hero.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function sync() {
      if (motion.matches) video.pause();
      else if (!dialog.current?.open)
        void video.play().catch(() => setPaused(true));
    }
    sync();
    motion.addEventListener("change", sync);
    return () => motion.removeEventListener("change", sync);
  }, []);
  function watch(index: number) {
    resume.current = !hero.current!.paused;
    hero.current!.pause();
    setActive(index);
    dialog.current!.showModal();
  }
  return (
    <div id="top" className="landing">
      <header>
        <Brand />
        <nav aria-label="Main">
          <a href="#reel">Showreel</a>
          <a href="#examples">Examples</a>
          <a href="#workflow">Workflow</a>
        </nav>
        <div className="inline-tools">
          <Theme />
          {!signed && <a href="/sign-in">Sign in</a>}
          <a href={signed ? "/studio" : "/sign-in"} className="pill ink">
            Open studio
          </a>
        </div>
      </header>
      <main>
        <section className="intro">
          <div>
            <h1>From first idea to final cut.</h1>
            <p>
              Create videos with AI, fine-tune each scene and schedule your next
              post.
            </p>
          </div>
          <div className="actions">
            <a className="pill ink" href={signed ? "/studio" : "/sign-in"}>
              Start creating
            </a>
            <button className="pill" onClick={() => watch(0)}>
              <Play />
              Watch reel
            </button>
          </div>
        </section>
        <section id="reel" aria-label="Studio showreel">
          <video
            ref={hero}
            muted
            loop
            playsInline
            preload="auto"
            poster="/media/open-water.jpg"
            aria-label="A red sailboat at sea, the scene editor and a finished vertical film"
            onPlaying={() => setPaused(false)}
            onPause={() => setPaused(true)}
            onError={() => setError(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setProgress(v.currentTime / v.duration);
            }}
          >
            <Sources id="open-water" />
          </video>
          <div className="transport">
            {error ? (
              <a className="pill" href="/media/open-water.mp4">
                Open MP4
              </a>
            ) : (
              <button
                className="pill"
                onClick={() => {
                  const v = hero.current!;
                  if (v.paused) void v.play().catch(() => setError(true));
                  else v.pause();
                }}
              >
                <Play paused={paused} />
                {paused ? "Play" : "Pause"}
              </button>
            )}
            <span>SHOWREEL &nbsp;·&nbsp; 00:12</span>
          </div>
          <div className="track">
            <div style={{ transform: "scaleX(" + progress + ")" }} />
          </div>
        </section>
        <section id="examples">
          <div className="sectionTitle">
            <h2>Selected work</h2>
            <a href={signed ? "/studio" : "/sign-in"}>Open studio ↗</a>
          </div>
          <div className="columns">
            {films.map((film, i) => (
              <button
                key={film.id}
                className="example"
                onClick={() => watch(i)}
              >
                <span
                  className="cover"
                  style={{ backgroundImage: "url(/media/" + film.id + ".jpg)" }}
                >
                  <span>
                    <Play />
                  </span>
                </span>
                <strong>{film.title}</strong>
                <small>{film.type}</small>
              </button>
            ))}
          </div>
        </section>
        <section id="workflow" aria-label="Workflow" className="columns">
          {steps.map(([label, title, description], i) => (
            <article key={label}>
              <span>
                0{i + 1} · {label}
              </span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </section>
      </main>
      <footer>
        <Brand />
        <a href="#top">Back to top ↑</a>
      </footer>
      <dialog
        ref={dialog}
        aria-label={films[active ?? 0].title}
        onClick={(e) => {
          if (e.target === dialog.current) e.currentTarget.close();
        }}
        onClose={() => {
          setActive(null);
          if (resume.current) void hero.current!.play().catch(() => {});
        }}
      >
        <div>
          <button
            className="close"
            aria-label="Close player"
            onClick={() => dialog.current!.close()}
          >
            ×
          </button>
          {active !== null && (
            <video key={active} controls playsInline autoPlay>
              <Sources id={films[active].id} />
            </video>
          )}
        </div>
      </dialog>
    </div>
  );
}
