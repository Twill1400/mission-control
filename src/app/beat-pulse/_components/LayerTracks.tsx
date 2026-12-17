"use client";
// One row per layer under the song's waveform: when each clip, lyric line and title is on screen.
// Click a row to open that layer; click a block to jump there in the song.
import { useEffect, useRef } from "react";
import { clock } from "./Transport";

export type Track = {
  id: string;
  name: string;
  /** Empty with on true means "the whole song". */
  blocks: { from: number; to: number; label: string }[];
  on: boolean;
};

type Props = {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  duration: number;
  tracks: Track[];
  selected: string;
  onSelect: (id: string) => void;
  disabled: boolean;
};

export default function LayerTracks({ audioRef, duration, tracks, selected, onSelect, disabled }: Props) {
  const head = useRef<HTMLDivElement>(null);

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
              blocks.map((b, i) => (
                <button
                  key={i}
                  type="button"
                  title={`${b.label}, ${clock(b.from)}–${clock(b.to)}`}
                  onClick={() => {
                    onSelect(tr.id);
                    jump(b.from);
                  }}
                  className={`absolute inset-y-[2px] cursor-pointer overflow-hidden whitespace-nowrap rounded-[2px] border-0 px-1.5 text-left text-[10px] font-medium leading-[14px] ${
                    on ? "bg-[var(--bp-accent)] text-[var(--bp-on-accent)]" : "bg-[var(--bp-active)] text-[var(--bp-text)] hover:bg-[var(--bp-border-strong)]"
                  }`}
                  style={{ left: pct(b.from), width: `max(3px, calc(${pct(b.to)} - ${pct(b.from)} - 2px))` }}
                >
                  {b.label}
                </button>
              ))}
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
