"use client";
// One row per layer under the song's waveform: when each clip, lyric line and title is on screen.
// Click a row to open that layer; click a block to jump there in the song.
// A clip's block can be dragged: the middle moves it, the edges change when it starts and ends.
import { useEffect, useRef, useState } from "react";
import { clock } from "./Transport";

export type Track = {
  id: string;
  name: string;
  /** Empty with on true means "the whole song". */
  blocks: Block[];
  on: boolean;
};
/** move: where the block can be dragged to. end is its own end (null: until the next one), max how far it can go. */
export type Block = { from: number; to: number; label: string; move?: { key: string; end: number | null } };

type Drag = { track: string; i: number; from: number; to: number; end: number | null; moved: boolean };
const EDGE = 7; // px at each end of a block that change its start or end
const MIN_LEN = 0.1;
const round = (t: number) => Math.round(t * 10) / 10;

type Props = {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  duration: number;
  tracks: Track[];
  selected: string;
  onSelect: (id: string) => void;
  /** A dragged block let go: its new start, and its own end (null: none). */
  onMove?: (key: string, from: number, end: number | null) => void;
  disabled: boolean;
};

export default function LayerTracks({ audioRef, duration, tracks, selected, onSelect, onMove, disabled }: Props) {
  const head = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // The playhead moves straight on the element, without re-rendering.
  useEffect(() => {
    if (!duration) return;
    let raf = 0;
    const tick = () => {
      const t = audioRef.current?.currentTime ?? 0;
      if (head.current) head.current.style.left = `${Math.min(100, (t / duration) * 100)}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioRef, duration]);

  if (!duration) return null;
  const pct = (t: number) => `${Math.max(0, Math.min(100, (t / duration) * 100))}%`;
  const jump = (t: number) => {
    const a = audioRef.current;
    if (a && !disabled) a.currentTime = t;
  };

  /** Click: open the layer and jump there. Drag a clip: move it, or pull its start or end. */
  function grab(tr: Track, i: number, b: Block, e: React.PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || disabled) return;
    const el = e.currentTarget;
    const row = el.parentElement!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const x0 = e.clientX;
    const mode = !b.move ? null : x0 - box.left <= EDGE ? "start" : box.right - x0 <= EDGE ? "end" : "move";
    const secs = (px: number) => (px / row.width) * duration;
    const shown = b.to - b.from; // the block as drawn: to its own end, or to the next clip
    let cur: Drag = { track: tr.id, i, from: b.from, to: b.to, end: b.move?.end ?? null, moved: false };
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (!mode) return;
      if (!cur.moved && Math.abs(ev.clientX - x0) < 3) return;
      const d = secs(ev.clientX - x0);
      if (mode === "start") {
        const limit = (cur.end ?? b.to) - MIN_LEN;
        const from = round(Math.max(0, Math.min(limit, b.from + d)));
        cur = { ...cur, from, moved: true };
      } else if (mode === "end") {
        const end = round(Math.max(b.from + MIN_LEN, Math.min(duration, b.to + d)));
        cur = { ...cur, to: end, end, moved: true };
      } else {
        const len = b.move!.end != null ? b.move!.end - b.from : shown;
        const from = round(Math.max(0, Math.min(duration - Math.min(len, duration), b.from + d)));
        cur = { ...cur, from, to: from + shown, end: b.move!.end != null ? round(from + len) : null, moved: true };
      }
      setDrag(cur);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setDrag(null);
      if (cur.moved && b.move) onMove?.(b.move.key, cur.from, cur.end);
      else {
        onSelect(tr.id);
        jump(b.from);
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  return (
    <div className="px-4 pb-2" role="group" aria-label="Layers over time">
      <div className="relative flex flex-col gap-[3px] pl-[68px]">
      {tracks.map((tr) => {
        const on = tr.id === selected;
        const blocks = tr.on && !tr.blocks.length ? [{ from: 0, to: duration, label: tr.name }] : tr.blocks;
        return (
          <div key={tr.id} className={`relative h-[18px] rounded-[3px] ${on ? "bg-[var(--bp-accent-soft)]" : "bg-[var(--bp-field)]"}`}>
            <span
              className={`pointer-events-none absolute -left-[68px] top-0 w-[64px] truncate text-[9.5px] font-semibold uppercase leading-[18px] tracking-[0.05em] ${
                on ? "text-[var(--bp-strong)]" : tr.on ? "text-[var(--bp-text-2)]" : "text-[var(--bp-text-3)]"
              }`}
            >
              {tr.name}
            </span>
            <button
              type="button"
              onClick={() => onSelect(tr.id)}
              aria-label={`${tr.name} layer`}
              className="absolute inset-0 cursor-pointer border-0 bg-transparent p-0"
            />
            {tr.on &&
              blocks.map((b, i) => {
                const d = drag && drag.track === tr.id && drag.i === i ? drag : null;
                const from = d ? d.from : b.from;
                const to = d ? d.to : b.to;
                return (
                  <button
                    key={i}
                    type="button"
                    title={b.move ? `${b.label}, ${clock(b.from)}–${clock(b.to)}. Drag to move it; drag an edge to change its start or end.` : `${b.label}, ${clock(b.from)}–${clock(b.to)}`}
                    onPointerDown={(e) => grab(tr, i, b, e)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelect(tr.id);
                        jump(b.from);
                      }
                    }}
                    className={`group/b absolute inset-y-[2px] touch-none overflow-hidden whitespace-nowrap rounded-[2px] border-0 px-1.5 text-left text-[10px] font-medium leading-[14px] ${
                      b.move ? (d ? "z-10 cursor-grabbing" : "cursor-grab") : "cursor-pointer"
                    } ${on || d ? "bg-[var(--bp-accent)] text-[var(--bp-on-accent)]" : "bg-[var(--bp-active)] text-[var(--bp-text)] hover:bg-[var(--bp-border-strong)]"}`}
                    style={{ left: pct(from), width: `max(3px, calc(${pct(to)} - ${pct(from)} - 2px))` }}
                  >
                    {b.move && (
                      <>
                        <span className="absolute inset-y-0 left-0 w-[7px] cursor-col-resize bg-black/0 group-hover/b:bg-black/25" />
                        <span className="absolute inset-y-0 right-0 w-[7px] cursor-col-resize bg-black/0 group-hover/b:bg-black/25" />
                      </>
                    )}
                    {d ? `${clock(d.from)} – ${d.end != null ? clock(d.end) : "next clip"}` : b.label}
                  </button>
                );
              })}
            {!tr.on && <span className="pointer-events-none absolute left-1.5 top-0 text-[10px] leading-[18px] text-[var(--bp-text-3)]">off</span>}
          </div>
        );
      })}
        <div className="pointer-events-none absolute inset-y-0 left-[68px] right-0">
          <div ref={head} className="absolute inset-y-0 z-10 w-[1.5px] bg-[var(--bp-strong)] opacity-70" style={{ left: 0 }} />
        </div>
      </div>
    </div>
  );
}
