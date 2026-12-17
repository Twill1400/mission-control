"use client";
// The pictures and videos in the project, and how they take turns on screen.
import { SPEEDS, type ClipPlan, type LoopMode } from "@/lib/beat-pulse/scene";
import type { StudioClip } from "./media";
import { clock } from "./Transport";
import { Hint, Icon, NumberField, Param, Row, Segmented } from "./ui";

type Props = {
  clips: StudioClip[];
  onChange: (id: string, p: { start?: number; loop?: LoopMode; speed?: number }) => void;
  onMove: (id: string, by: -1 | 1) => void;
  onRemove: (id: string) => void;
  onAdd: (files: File[]) => void;
  plan: ClipPlan;
  onPlan: (p: Partial<ClipPlan>) => void;
  duration: number;
  now: () => number;
  message: string;
  disabled: boolean;
};

const LOOPS: [LoopMode, string][] = [
  ["loop", "Loop, straight cut"],
  ["smooth", "Loop, dissolve"],
  ["bounce", "Back and forth"],
  ["once", "Play once, then hold"],
];

export default function ClipsPanel({ clips, onChange, onMove, onRemove, onAdd, plan, onPlan, duration, now, message, disabled }: Props) {
  const many = clips.length > 1;
  const timed = many && plan.mode === "times";
  // In order of appearance when they have their own times, otherwise in the order they take turns.
  const shown = timed ? [...clips].sort((a, b) => a.start - b.start) : clips;
  return (
    <>
      {clips.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0" role="list" aria-label="Clips">
          {shown.map((c, i) => (
            <li key={c.id} className="flex flex-col gap-1 rounded-[var(--bp-r)] bg-[var(--bp-field)] p-1.5">
              <div className="flex items-center gap-1.5">
                <span className="bp-num w-3.5 shrink-0 text-center text-[11px] text-[var(--bp-text-3)]">{i + 1}</span>
                <Icon name={c.video ? "film" : "image"} size={13} className="shrink-0 text-[var(--bp-text-2)]" />
                <span className="min-w-0 flex-1 truncate" title={c.file.name}>
                  {c.file.name}
                </span>
                {many && !timed && (
                  <>
                    <button type="button" disabled={disabled || i === 0} aria-label={`Move ${c.file.name} up`} onClick={() => onMove(c.id, -1)} className="bp-btn bp-btn-ghost bp-icon-btn h-6 w-6">
                      <Icon name="chevron" size={11} className="-rotate-90" />
                    </button>
                    <button type="button" disabled={disabled || i === shown.length - 1} aria-label={`Move ${c.file.name} down`} onClick={() => onMove(c.id, 1)} className="bp-btn bp-btn-ghost bp-icon-btn h-6 w-6">
                      <Icon name="chevron" size={11} className="rotate-90" />
                    </button>
                  </>
                )}
                <button type="button" disabled={disabled} aria-label={`Remove ${c.file.name}`} onClick={() => onRemove(c.id)} className="bp-btn bp-btn-ghost bp-icon-btn h-6 w-6">
                  <Icon name="trash" size={12} />
                </button>
              </div>
              {timed && (
                <div className="flex items-center gap-1.5 pl-5">
                  <span className="text-[11px] text-[var(--bp-text-2)]">{i === 0 ? "Starts the video" : "Starts at"}</span>
                  {i > 0 && (
                    <>
                      <span className="w-[58px]">
                        <NumberField label={`Start of ${c.file.name}, in seconds`} value={c.start} min={0} max={Math.max(1, Math.ceil(duration))} step={0.1} format={clock} onChange={(v) => onChange(c.id, { start: v })} />
                      </span>
                      <button type="button" onClick={() => onChange(c.id, { start: Math.round(now() * 100) / 100 })} className="bp-btn h-6 px-2 text-[11px]" data-tip="Start where the song is now">
                        Set to now
                      </button>
                    </>
                  )}
                </div>
              )}
              {c.video && (
                <div className="flex items-center gap-1.5 pl-5">
                  <select aria-label={`How ${c.file.name} repeats`} value={c.loop} disabled={disabled || c.preparing} onChange={(e) => onChange(c.id, { loop: e.target.value as LoopMode })} className="bp-field h-6 min-w-0 flex-1 text-[11.5px]">
                    {LOOPS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Speed of ${c.file.name}`}
                    data-tip="Playback speed"
                    value={c.speed}
                    disabled={disabled}
                    onChange={(e) => onChange(c.id, { speed: Number(e.target.value) })}
                    className="bp-field h-6 w-[64px] shrink-0 text-[11.5px]"
                  >
                    {SPEEDS.map((v) => (
                      <option key={v} value={v}>
                        {v}×
                      </option>
                    ))}
                  </select>
                  {c.preparing && <span className="shrink-0 animate-pulse text-[11px] text-[var(--bp-warn)]">Preparing…</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <label className="bp-btn relative h-8" aria-disabled={disabled || undefined}>
        <Icon name="plus" size={13} />
        {clips.length ? "Add more images or videos" : "Add images or videos"}
        <input
          type="file"
          multiple
          disabled={disabled}
          accept="image/*,video/*"
          className="absolute size-px opacity-0"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) onAdd(files);
          }}
        />
      </label>
      {message && <Hint tone="error">{message}</Hint>}
      {many && (
        <>
          <Row label="Change clips">
            <Segmented
              label="When clips change"
              value={plan.mode}
              options={[
                ["times", "At times", "Each clip starts at its own time"],
                ["beats", "On the beat", "Takes turns every few beats"],
                ["sections", "By part", "Changes when the song does: quiet, steady or peak"],
              ] as const}
              onChange={(mode: ClipPlan["mode"]) => onPlan({ mode })}
            />
          </Row>
          {plan.mode === "beats" && (
            <Row label="Every" htmlFor="clip-every">
              <select id="clip-every" value={plan.every} onChange={(e) => onPlan({ every: +e.target.value })} className="bp-field h-[26px] w-full">
                {[1, 2, 4, 8, 16, 32].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "Beat" : `${n} beats`}
                  </option>
                ))}
              </select>
            </Row>
          )}
          <Param label="Cross-fade" value={plan.fade} min={0} max={3} step={0.1} def={0.5} format={(v) => (v ? `${v.toFixed(1)}s` : "Cut")} onChange={(fade) => onPlan({ fade })} />
        </>
      )}
    </>
  );
}
