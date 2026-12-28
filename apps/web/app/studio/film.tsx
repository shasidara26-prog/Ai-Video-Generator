import { useEffect, useRef, useState } from "react";
import { Pause, Play, Maximize, Minimize } from "lucide-react";

export function Film() {
  const [playing, setPlaying] = useState(false),
    [expanded, setExpanded] = useState(false);
  const position = useRef(0);
  const [time, setTime] = useState(0);
  useEffect(() => {
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    function change() {
      setPlaying(!motion?.matches);
    }
    change();
    motion?.addEventListener("change", change);
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") setExpanded(false);
    }
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      motion?.removeEventListener("change", change);
    };
  }, []);
  useEffect(() => {
    if (!playing || !window.requestAnimationFrame) return;
    let last = performance.now(),
      frame: number;
    function tick(now: number) {
      position.current =
        (position.current + Math.min(now - last, 100) / 1000) % 45;
      last = now;
      setTime(position.current);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const angle = (time * Math.PI * 2) / 45;
  const phase = (1 - Math.cos(angle)) / 2;
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return (
    <div className={"alpine" + (expanded ? " expanded" : "")}>
      <div
        className="vista"
        role="img"
        aria-label="Red paraglider above the Alps at sunset"
        style={{
          transform:
            "scale(" +
            (1.025 + 0.12 * phase) +
            ") translateX(" +
            -2 * phase +
            "%)",
        }}
      />
      <div
        className="fog"
        style={{
          transform:
            "translate(" +
            Math.sin(angle) * 24 +
            "%," +
            Math.cos(angle) * 10 +
            "%)",
        }}
      />
      <div
        className="fog far"
        style={{ transform: "translateX(" + -30 * Math.sin(angle * 2) + "%)" }}
      />
      <div className="alpine-controls">
        <div>
          <button
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? "Pause preview" : "Play preview"}
          >
            {playing ? (
              <Pause size={14} fill="currentColor" />
            ) : (
              <Play size={14} fill="currentColor" />
            )}
            {playing ? "Pause" : "Play"}
          </button>
          <strong>Alpine ascent</strong>
          <time>
            00:{pad(time)}:{pad((time % 1) * 24)} / 00:45:00
          </time>
          <button
            aria-label={expanded ? "Shrink preview" : "Expand preview"}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        </div>
        <input
          type="range"
          min="0"
          max="45"
          step="0.01"
          value={time}
          aria-label="Preview position"
          onChange={(e) => {
            position.current = Number(e.target.value);
            setTime(position.current);
          }}
          style={{
            background:
              "linear-gradient(to right,white " +
              (time / 45) * 100 +
              "%,#ffffff52 0) center / 100% 3px no-repeat",
          }}
        />
      </div>
    </div>
  );
}
