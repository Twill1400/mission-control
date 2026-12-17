"use client";
// The song at a glance: its waveform, how intense each part is, where clips
// start, and the part to export. Click to jump; drag the handles to trim.
import { useEffect, useRef, useState } from "react";
import { LEVELS, nearest, type Level, type SongAnalysis, type SongSection } from "@/lib/beat-pulse/song-analysis";
import { clock } from "./Transport";

export type Range = { on: boolean; from: number; to: number };
export const LEVEL_LABEL: Record<Level, string> = { quiet: "Quiet", steady: "Steady", peak: "Peak" };
const LEVEL_COLOR: Record<Level, string> = { quiet: "#5b6b8c", steady: "#4d8dff", peak: "#ff7a45" };
export const MIN_RANGE = 1;

type Props = {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  analysis: SongAnalysis | null;
  sections: SongSection[];
  onSections: (s: SongSection[]) => void;
  marks: { t: number; label: string }[];
  range: Range;
  onRange: (r: Range) => void;
  disabled: boolean;
};

export default function Timeline({ audioRef, analysis, sections, onSections, marks, range, onRange, disabled }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const dur = analysis?.duration ?? 0;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The playhead moves straight on the element, without re-rendering.
  useEffect(() => {
    if (!dur) return;
    let raf = 0;
    const tick = () => {
      const t = audioRef.current?.currentTime ?? 0;
      if (head.current) head.current.style.left = `${Math.min(100, (t / dur) * 100)}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioRef, dur]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !analysis || !width) return;
    const dpr = window.devicePixelRatio || 1;
    const H = 34;
    c.width = width * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    const n = analysis.wave.length;
    let s = 0;
    for (let x = 0; x < width; x += 2) {
      const t = (x / width) * analysis.duration;
      while (s + 1 < sections.length && sections[s + 1].t <= t) s++;
      let v = 0;
      for (let i = Math.floor((x / width) * n); i <= Math.floor(((x + 2) / width) * n) && i < n; i++) v = Math.max(v, analysis.wave[i]);
      const h = Math.max(1, v * (H - 4));
      g.fillStyle = LEVEL_COLOR[sections[s]?.level ?? "steady"];
      g.fillRect(x, (H - h) / 2, 1.4, h);
    }
  }, [analysis, sections, width]);

  const timeAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(dur, ((clientX - r.left) / r.width) * dur));
  };

  function scrub(e: React.PointerEvent<HTMLDivElement>) {
    const a = audioRef.current;
    if (!a || !dur || disabled || e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    a.currentTime = timeAt(e.clientX);
    const move = (ev: PointerEvent) => {
      a.currentTime = timeAt(ev.clientX);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  function setEnd(which: "from" | "to", t: number) {
    const v = which === "from" ? Math.max(0, Math.min(t, range.to - MIN_RANGE)) : Math.min(dur, Math.max(t, range.from + MIN_RANGE));
    onRange({ ...range, [which]: Math.round(v * 100) / 100 });
  }
  function dragEnd(which: "from" | "to", e: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const t = timeAt(ev.clientX);
      setEnd(which, nearest(analysis?.beats ?? [], t, (6 / width) * dur)); // settles on a beat when close to one
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  const pct = (t: number) => `${dur ? Math.min(100, (t / dur) * 100) : 0}%`;
  const handle = (which: "from" | "to") => (
    <div
      key={which}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={which === "from" ? "Export start" : "Export end"}
      aria-valuemin={0}
      aria-valuemax={dur}
      aria-valuenow={range[which]}
      aria-valuetext={clock(range[which])}
      title={which === "from" ? "Export starts here" : "Export ends here"}
      onPointerDown={(e) => dragEnd(which, e)}
      onKeyDown={(e) => {
        const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (!d || disabled) return;
        e.preventDefault();
        setEnd(which, range[which] + d * (e.shiftKey ? 1 : 0.1));
      }}
      className={`absolute inset-y-0 z-10 w-2.5 cursor-ew-resize touch-none bg-[var(--bp-accent)] ${which === "from" ? "-translate-x-full rounded-l-[3px]" : "rounded-r-[3px]"}`}
      style={{ left: pct(range[which]) }}
    >
      <span className="absolute inset-y-2.5 left-1/2 w-px -translate-x-1/2 bg-[var(--bp-strong)] opacity-80" />
    </div>
  );

  return (
    <div className="relative shrink-0 border-t border-[var(--bp-border)] pb-2 pl-[84px] pr-4 pt-1.5">
      <span className="pointer-events-none absolute left-4 top-[18px] text-[9.5px] font-semibold uppercase tracking-[0.05em] text-[var(--bp-text-3)]">Song</span>
      <div ref={box} className="relative h-[34px] cursor-pointer touch-none" onPointerDown={scrub} aria-label="Song timeline" role="group">
        <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
        {!analysis && <span className="absolute inset-0 flex items-center text-[11px] text-[var(--bp-text-3)]">Reading the song…</span>}
        {analysis && (
          <>
            {marks.map((m, i) => (
              <div key={i} title={`${m.label} starts`} className="pointer-events-none absolute inset-y-0 w-px bg-[color-mix(in_srgb,var(--bp-strong)_60%,transparent)]" style={{ left: pct(m.t) }}>
                <span className="absolute left-0 top-0 rounded-br-[2px] bg-[var(--bp-strong)] px-[3px] text-[9px] font-bold leading-[11px] text-[var(--bp-bg)] opacity-90">{i + 1}</span>
              </div>
            ))}
            {range.on && (
              <>
                <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/60" style={{ width: pct(range.from) }} />
                <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/60" style={{ left: pct(range.to) }} />
                <div
                  className="pointer-events-none absolute inset-y-0 border-y-2 border-[var(--bp-accent)]"
                  style={{ left: pct(range.from), width: `calc(${pct(range.to)} - ${pct(range.from)})` }}
                />
                {handle("from")}
                {handle("to")}
              </>
            )}
            <div ref={head} className="pointer-events-none absolute inset-y-[-2px] z-20 w-[1.5px] bg-[var(--bp-strong)] shadow-[0_0_0_1px_rgba(0,0,0,0.4)]" />
          </>
        )}
      </div>
      <div className="relative mt-1 h-[15px]">
        {analysis &&
          sections.map((s, i) => {
            const end = sections[i + 1]?.t ?? dur;
            if (s.t >= dur) return null;
            return (
              <button
                key={i}
                type="button"
                disabled={disabled}
                aria-label={`${LEVEL_LABEL[s.level]} part from ${clock(s.t)} to ${clock(end)}. Click to change.`}
                title={`${LEVEL_LABEL[s.level]}, ${clock(s.t)} to ${clock(end)}. Click to change.`}
                onClick={() => onSections(sections.map((x, j) => (j === i ? { ...x, level: LEVELS[(LEVELS.indexOf(x.level) + 1) % LEVELS.length] } : x)))}
                className="absolute inset-y-0 cursor-pointer overflow-hidden rounded-[2px] border-0 px-1 text-left text-[9.5px] font-semibold leading-[15px] text-white hover:brightness-125"
                style={{ left: pct(s.t), width: `calc(${((end - s.t) / dur) * 100}% - 2px)`, background: `${LEVEL_COLOR[s.level]}66` }}
              >
                {LEVEL_LABEL[s.level]}
              </button>
            );
          })}
      </div>
    </div>
  );
}
