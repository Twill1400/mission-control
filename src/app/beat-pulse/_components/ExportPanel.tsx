"use client";
// The Output tab: which part of the song, which formats, and the finished files.
import type { SongAnalysis } from "@/lib/beat-pulse/song-analysis";
import { MIN_RANGE, type Range } from "./Timeline";
import { clock } from "./Transport";
import { Hint, Icon, NumberField, Row, Section, Segmented, Switch, SwitchRow } from "./ui";

export type Aspect = "1:1" | "9:16" | "16:9";
export const ASPECTS: Aspect[] = ["1:1", "9:16", "16:9"];
export type ExportPrefs = { also: Aspect[]; fps: 30 | 60; fadeOut: boolean };
export const DEFAULT_PREFS: ExportPrefs = { also: [], fps: 30, fadeOut: true };
export type Export = {
  phase: "idle" | "recording" | "converting" | "exporting";
  label?: string;
  done?: number;
  total?: number;
  left?: number; // seconds to go
  msg?: string;
  error?: boolean;
};
export type Finished = { url: string; name: string; detail: string };

export function normalizePrefs(raw: unknown): ExportPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<ExportPrefs>;
  return {
    also: Array.isArray(r.also) ? ASPECTS.filter((a) => r.also!.includes(a)) : [],
    fps: r.fps === 60 ? 60 : 30,
    fadeOut: typeof r.fadeOut === "boolean" ? r.fadeOut : true,
  };
}
export function normalizeRange(raw: unknown): Range {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Range>;
  const from = Number.isFinite(r.from) ? Math.max(0, r.from!) : 0;
  const to = Number.isFinite(r.to) ? Math.max(from + MIN_RANGE, r.to!) : from + 30;
  return { on: r.on === true, from, to };
}

type Props = {
  aspect: Aspect;
  onAspect: (a: Aspect) => void;
  prefs: ExportPrefs;
  onPrefs: (p: Partial<ExportPrefs>) => void;
  range: Range;
  onRange: (r: Range) => void;
  analysis: SongAnalysis | null;
  now: () => number;
  onHook: (length: number) => void;
  onListen: () => void;
  exp: Export;
  files: Finished[];
  fast: boolean;
  button: React.ReactNode;
  onRecord: () => void;
  canRecord: boolean;
};

export default function ExportPanel(p: Props) {
  const { aspect, prefs, onPrefs, range, onRange, analysis, exp } = p;
  const busy = exp.phase !== "idle";
  const dur = analysis?.duration ?? 0;
  const setFrom = (from: number) => onRange({ ...range, from: Math.max(0, Math.min(from, dur - MIN_RANGE)), to: Math.min(dur, Math.max(range.to, from + MIN_RANGE)) });
  const setTo = (to: number) => onRange({ ...range, to: Math.min(dur, Math.max(to, MIN_RANGE)), from: Math.max(0, Math.min(range.from, to - MIN_RANGE)) });
  return (
    <>
      <Section id="out-part" title="How much of the song">
        <Segmented
          label="How much of the song"
          value={range.on ? "part" : "all"}
          disabled={busy || !analysis}
          options={[
            ["all", "Whole song"],
            ["part", "Just a section"],
          ] as const}
          onChange={(v) => onRange({ ...range, on: v === "part", to: Math.min(range.to, dur), from: Math.min(range.from, Math.max(0, dur - MIN_RANGE)) })}
        />
        {!analysis && <Hint>Add a song first.</Hint>}
        {range.on && analysis && (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              {[15, 30, 60].map((s) => (
                <button key={s} type="button" disabled={busy || dur <= s} onClick={() => p.onHook(s)} className="bp-btn" data-tip={`Picks the most intense ${s} seconds`}>
                  Best {s}s
                </button>
              ))}
            </div>
            {(
              [
                ["Start", range.from, setFrom],
                ["End", range.to, setTo],
              ] as const
            ).map(([label, v, set]) => (
              <Row key={label} label={label}>
                <div className="flex gap-1.5">
                  <span className="w-[70px]">
                    <NumberField label={`${label}, in seconds`} value={v} min={0} max={dur} step={0.1} format={clock} disabled={busy} onChange={set} />
                  </span>
                  <button type="button" disabled={busy} onClick={() => set(Math.round(p.now() * 100) / 100)} className="bp-btn h-[26px] flex-1 text-[11.5px]">
                    Set to now
                  </button>
                </div>
              </Row>
            ))}
            <button type="button" disabled={busy} onClick={p.onListen} className="bp-btn">
              <Icon name="play" size={11} />
              Play this section ({(range.to - range.from).toFixed(1)}s)
            </button>
            <Hint>You can also drag the blue handles on the timeline.</Hint>
          </>
        )}
      </Section>
      <Section id="out-record" title="Export">
        <Row label="Format">
          <Segmented
            label="Format"
            value={aspect}
            disabled={busy}
            options={[
              ["1:1", "1:1", "Square, 1080 × 1080"],
              ["9:16", "9:16", "Story, 1080 × 1920"],
              ["16:9", "16:9", "Wide, 1920 × 1080"],
            ] as const}
            onChange={p.onAspect}
          />
        </Row>
        {p.fast && (
          <>
            {ASPECTS.filter((a) => a !== aspect).map((a) => (
              <div key={a} className="flex min-h-[26px] items-center justify-between gap-2">
                <span className="text-[var(--bp-text-2)]">Also make {a}</span>
                <Switch
                  checked={prefs.also.includes(a)}
                  disabled={busy}
                  label={`Also make ${a}`}
                  onChange={(on) => onPrefs({ also: on ? [...prefs.also, a] : prefs.also.filter((x) => x !== a) })}
                />
              </div>
            ))}
            <Row label="Smoothness">
              <Segmented
                label="Frames per second"
                value={String(prefs.fps) as "30" | "60"}
                disabled={busy}
                options={[
                  ["30", "30 fps"],
                  ["60", "60 fps", "Smoother motion, bigger file, slower to make"],
                ] as const}
                onChange={(v) => onPrefs({ fps: v === "60" ? 60 : 30 })}
              />
            </Row>
            <SwitchRow label="Fade out at the end" checked={prefs.fadeOut} onChange={(fadeOut) => onPrefs({ fadeOut })} />
          </>
        )}
        {p.button}
        {exp.phase === "exporting" && (
          <div role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((100 * (exp.done ?? 0)) / (exp.total || 1))} className="h-1.5 overflow-hidden rounded-full bg-[var(--bp-track)]">
            <div className="h-full bg-[var(--bp-accent)]" style={{ width: `${(100 * (exp.done ?? 0)) / (exp.total || 1)}%` }} />
          </div>
        )}
        {(exp.msg || busy) && (
          <p className={`m-0 text-[11.5px] ${exp.error ? "text-[#ff8a80]" : "text-[var(--bp-text-2)]"}`} aria-live="polite">
            {exp.msg || exportLabel(exp)}
          </p>
        )}
        {!busy && p.fast && (
          <>
            <Hint>Makes the video without playing the song. You can switch to other windows while it works.</Hint>
            <button type="button" onClick={p.onRecord} disabled={!p.canRecord} className="bp-btn bp-btn-ghost" data-tip="The slower way: plays the song and records the screen">
              Record in real time instead
            </button>
          </>
        )}
        {!p.fast && <Hint>Recording plays the song in real time and stops when it ends. It is then turned into a standard MP4 on this Mac.</Hint>}
      </Section>
      <Section id="out-file" title="Finished videos">
        {!p.files.length && <Hint>Nothing exported yet.</Hint>}
        {p.files.map((f) => (
          <div key={f.url} className="flex flex-col gap-1.5">
            <a href={f.url} download={f.name} className="bp-btn bp-btn-primary h-8 no-underline">
              <Icon name="download" size={13} />
              <span className="min-w-0 truncate">Download {f.name}</span>
            </a>
            <Hint>{f.detail}</Hint>
            <video src={f.url} controls playsInline className="max-h-[220px] w-full rounded-[var(--bp-r)] bg-black" />
          </div>
        ))}
      </Section>
    </>
  );
}

export function exportLabel(e: Export): string {
  if (e.phase === "recording") return "Recording…";
  if (e.phase === "converting") return "Making the MP4…";
  if (e.phase !== "exporting") return "";
  const pct = Math.floor((100 * (e.done ?? 0)) / (e.total || 1));
  const left = e.left == null ? "" : e.left < 60 ? `, about ${Math.max(1, Math.round(e.left))}s left` : `, about ${Math.round(e.left / 60)} min left`;
  return `${e.label ?? "Exporting"}: ${pct}%${left}`;
}
