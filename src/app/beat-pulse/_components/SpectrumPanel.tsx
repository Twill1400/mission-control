"use client";
// Spectrum controls. Only the controls the chosen mode uses are shown; every
// change goes straight to the engine, which reads settings each frame.
import { useState } from "react";
import { SOURCES, type Source } from "@/lib/beat-pulse/engine";
import { cleanName, copyName, loadSpecPresets, saveSpecPresets, type SpecPreset } from "@/lib/beat-pulse/presets";
import {
  MODE_INFO,
  SPEC_LIMITS,
  SPEC_MODES,
  isCircular,
  resetSpec,
  sameSpec,
  withMode,
  type SpecMode,
  type SpectrumSettings,
} from "@/lib/beat-pulse/spectrum";

type Props = {
  spec: SpectrumSettings;
  /** Merge a change into the current spectrum settings. */
  patch: (p: Partial<SpectrumSettings>) => void;
  /** Frame size in pixels, for "Fit to frame". */
  frame: [number, number];
  accent: string;
};

type NumKey = keyof typeof SPEC_LIMITS;

const pill = (on: boolean) =>
  `min-h-10 cursor-pointer rounded-[10px] border px-1 text-[12px] font-semibold ${
    on ? "border-[#F3F1EC] bg-[#F3F1EC] text-[#0E0F12]" : "border-[#3A3E48] bg-transparent text-[#F3F1EC]"
  }`;
const smallBtn = "min-h-10 cursor-pointer rounded-[10px] border border-[#3A3E48] px-3 text-[13px] font-semibold";
const iconBtn =
  "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[#3A3E48] text-[#A3A7B0] hover:text-[#F3F1EC]";

const BAR_MODES: SpecMode[] = ["bars", "mirror", "dots", "segments"];
const SOURCE_LABEL: Record<Source, string> = { kick: "Kick", snare: "Snare", hats: "Hi-hats", volume: "Volume" };

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5 text-sm" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map(([v, name]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={pill(value === v)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Group({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group rounded-xl bg-[#0E0F12] px-3.5 py-1">
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-sm font-semibold">
        {title}
        <span aria-hidden="true" className="text-[#A3A7B0] transition group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="flex flex-col gap-3 pb-3.5 pt-1">{children}</div>
    </details>
  );
}

export default function SpectrumPanel({ spec, patch, frame, accent }: Props) {
  const [presets, setPresets] = useState<SpecPreset[]>(loadSpecPresets);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [loaded, setLoaded] = useState("");

  const mode = spec.mode;
  const circ = isCircular(mode);
  const is = (...modes: SpecMode[]) => modes.includes(mode);
  const loadedPreset = presets.find((p) => p.name === loaded);
  const edited = loadedPreset ? !sameSpec(loadedPreset.spec, spec) : false;

  function store(list: SpecPreset[]) {
    setPresets(list);
    saveSpecPresets(list);
  }
  const taken = (n: string) => presets.some((p) => p.name.toLowerCase() === n.toLowerCase());

  function save() {
    const n = cleanName(name);
    if (!n) return setMsg("Type a name for this spectrum style first.");
    const replaced = presets.some((p) => p.name === n);
    store([...presets.filter((p) => p.name !== n), { name: n, spec }]);
    setLoaded(n);
    setName("");
    setMsg(replaced ? `Updated “${n}”.` : `Saved “${n}”.`);
  }
  function load(p: SpecPreset) {
    patch(p.spec);
    setLoaded(p.name);
    setMsg(`Loaded “${p.name}”.`);
  }
  function duplicate(p: SpecPreset) {
    const n = copyName(p.name, taken);
    store([...presets, { name: n, spec: p.spec }]);
    setMsg(`Made “${n}”.`);
  }
  function remove(p: SpecPreset) {
    store(presets.filter((x) => x.name !== p.name));
    if (loaded === p.name) setLoaded("");
    setMsg(`Deleted “${p.name}”.`);
  }
  function reset() {
    patch(resetSpec(mode, accent));
    setLoaded("");
    setMsg(`Reset ${MODE_INFO[mode].label} to its defaults.`);
  }

  const slider = (k: NumKey, label: string, unit = "", hint?: string, fmt?: (v: number) => string) => {
    const [min, max, step] = SPEC_LIMITS[k];
    const v = spec[k];
    return (
      <label key={k} className="flex flex-col gap-0.5 text-sm">
        <span className="flex justify-between gap-2">
          {label}
          <span className="text-[#A3A7B0]">{fmt ? fmt(v) : `${v}${unit}`}</span>
        </span>
        {hint && <span className="text-xs text-[#A3A7B0]">{hint}</span>}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={v}
          onChange={(e) => patch({ [k]: +e.target.value } as Partial<SpectrumSettings>)}
          className="h-7 w-full accent-[#FF6A3D]"
        />
      </label>
    );
  };
  const offIfZero = (v: number) => (v ? String(v) : "Off");

  function fitToFrame() {
    const [W, H] = frame;
    const M = Math.min(W, H);
    const span = spec.orientation === "vertical" ? H : W;
    const L = (spec.count * (spec.barWidth + spec.spacing) * M) / 1000;
    const [min, max] = SPEC_LIMITS.size;
    const size = Math.min(max, Math.max(min, Math.round(((0.9 * span) / L) * 20) * 5));
    patch({ size, x: 50, rotation: 0 });
    setMsg(size === max || size === min ? "Fitted as close as the scale allows. Change bar count or width for more." : "");
  }

  const countLabel: Record<SpecMode, string> = {
    bars: "Bar count",
    mirror: "Bar count",
    circle: "Bar count",
    wave: "Points",
    radialWave: "Points",
    dots: "Columns",
    rings: "Rings",
    particles: "Emitters",
    curve: "Points",
    segments: "Bar count",
  };
  const thicknessLabel: Partial<Record<SpecMode, [string, string?]>> = {
    wave: ["Line thickness"],
    radialWave: ["Line thickness"],
    curve: ["Line thickness", "0 hides the line and keeps the fill"],
    rings: ["Ring thickness"],
    circle: ["Base ring", "A circle under the bars; 0 hides it"],
    particles: ["Particle size"],
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="m-0 text-[13px] font-medium uppercase tracking-[0.08em] text-[#A3A7B0]"
          style={{ fontFamily: "var(--font-bp-display), var(--font-bp-body), sans-serif" }}
        >
          Spectrum
        </h2>
        <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-[18px] accent-[#FF6A3D]" checked={spec.on} onChange={(e) => patch({ on: e.target.checked })} />
          Show
        </label>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-1.5" role="group" aria-label="Spectrum mode">
        {SPEC_MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            disabled={!spec.on}
            onClick={() => patch(withMode(spec, m))}
            className={`${pill(mode === m)} disabled:cursor-not-allowed disabled:opacity-40`}
          >
            {MODE_INFO[m].label}
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-[#A3A7B0]">Picking a mode gives it its own shape and position. Colours, audio and beat settings stay.</p>

      {spec.on && (
        <>
          <Group title="Shape" open>
            {slider("count", countLabel[mode])}
            {is("bars", "mirror", "circle", "segments") && slider("barWidth", "Bar width")}
            {is("dots") && slider("barWidth", "Dot size")}
            {is(...BAR_MODES) && slider("spacing", "Spacing")}
            {is("wave", "curve") && slider("length", "Width", "%")}
            {slider("height", is("particles") ? "Travel" : is("rings") ? "Spread" : "Height", "%")}
            {is("bars", "mirror", "circle", "segments") && slider("radius", "Corner rounding")}
            {is("segments") && slider("segments", "Blocks per bar")}
            {thicknessLabel[mode] && slider("thickness", thicknessLabel[mode]![0], "", thicknessLabel[mode]![1])}
            {is("curve", "radialWave") && (
              <label className="flex min-h-8 cursor-pointer items-center gap-2.5 text-sm">
                <input type="checkbox" className="size-[18px] accent-[#FF6A3D]" checked={spec.fill} onChange={(e) => patch({ fill: e.target.checked })} />
                Fill the area
              </label>
            )}
            {circ && slider("circleRadius", "Circle radius", "%")}
            {!is("mirror", "wave") && (
              <Choice
                label={circ ? "Reacts" : "Grows"}
                value={spec.direction}
                options={circ ? [["out", "Outward"], ["in", "Inward"], ["both", "Both ways"]] : [["out", "Up"], ["in", "Down"], ["both", "Both ways"]]}
                onChange={(direction) => patch({ direction })}
              />
            )}
          </Group>

          <Group title="Position">
            {slider("size", "Scale", "%")}
            {is(...BAR_MODES) && (
              <button type="button" onClick={fitToFrame} className={smallBtn}>
                Fit to frame width
              </button>
            )}
            {slider("x", "Left – right", "%")}
            {slider("y", "Top – bottom", "%")}
            {slider("rotation", "Rotation", "°")}
            {slider("spin", "Spin", "°/s", "Keeps turning while the song plays", (v) => (v ? `${v}°/s` : "Off"))}
            {!circ && (
              <Choice
                label="Orientation"
                value={spec.orientation}
                options={[
                  ["horizontal", "Across"],
                  ["vertical", "Up the side"],
                ]}
                onChange={(orientation) => patch({ orientation })}
              />
            )}
          </Group>

          <Group title="Colour">
            <Choice
              label="Colouring"
              value={spec.colorMode}
              options={[
                ["db", "dB levels"],
                ["solid", "Solid"],
                ["gradient", "Gradient"],
                ["rainbow", "Rainbow"],
              ]}
              onChange={(colorMode) => patch({ colorMode })}
            />
            {spec.colorMode === "gradient" && (
              <Choice
                label="Gradient runs"
                value={spec.gradient}
                options={[
                  ["along", circ ? "Around" : "Low to high notes"],
                  ["across", circ ? "Inside to out" : "Base to tip"],
                ]}
                onChange={(gradient) => patch({ gradient })}
              />
            )}
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center justify-between gap-2.5">
                Main colour
                <input type="color" value={spec.color1} onChange={(e) => patch({ color1: e.target.value })} className="h-8 w-11 rounded-md border border-[#3A3E48] bg-transparent p-0" />
              </label>
              <label className="flex items-center justify-between gap-2.5">
                <span>
                  Second colour
                  <span className="block text-xs text-[#A3A7B0]">Gradient end and beat colour</span>
                </span>
                <input type="color" value={spec.color2} onChange={(e) => patch({ color2: e.target.value })} className="h-8 w-11 rounded-md border border-[#3A3E48] bg-transparent p-0" />
              </label>
            </div>
            {slider("opacity", "Opacity", "%")}
          </Group>

          <Group title="Glow and depth">
            {slider("glow", "Glow", "", undefined, offIfZero)}
            {slider("bloom", "Bloom", "", "Soft light that spills around bright parts", offIfZero)}
            {slider("blur", "Blur", "", undefined, offIfZero)}
            {slider("shadow", "Shadow", "", undefined, offIfZero)}
          </Group>

          <Group title="Audio">
            <Choice
              label="Frequencies"
              value={spec.range}
              options={[
                ["full", "Full"],
                ["bass", "Bass"],
                ["mids", "Mids"],
                ["treble", "Treble"],
              ]}
              onChange={(range) => patch({ range })}
            />
            {slider("sensitivity", "Sensitivity", "", "Higher shows quieter sounds")}
            {slider("amplitude", "Amplitude", "%", "Multiplies the height")}
            {slider("attack", "Attack", " ms", "How fast it rises")}
            {slider("decay", "Decay", " ms", "How fast it falls back")}
            {slider("smoothing", "Smoothing", "", "Blends neighbouring bars together", offIfZero)}
          </Group>

          <Group title="Beat">
            <Choice
              label="Reacts to"
              value={spec.beatSource}
              options={SOURCES.map((s) => [s, SOURCE_LABEL[s]] as [Source, string])}
              onChange={(beatSource) => patch({ beatSource })}
            />
            {slider("beatSensitivity", "Beat sensitivity", "", "Higher catches softer hits")}
            {slider("beatResponse", "Response", "%", "Scales every beat reaction below")}
            {slider("beatPulse", is("particles") ? "Burst" : "Pulse", "", is("particles") ? "Extra particles on each beat" : "Jumps taller on each beat", offIfZero)}
            {slider("beatScale", "Scale", "", "Grows on each beat", offIfZero)}
            {slider("beatRotate", "Rotate", "", "Turns a step on each beat", offIfZero)}
            {slider("beatColor", "Colour flash", "", "Swings toward the second colour", offIfZero)}
          </Group>

          {!is("rings") && (
            <Group title="Mirror and symmetry">
              <Choice
                label="Mirror"
                value={spec.mirror}
                options={[
                  ["none", "None"],
                  ["lr", "Left–right"],
                  ["tb", "Top–bottom"],
                  ["both", "Both"],
                ]}
                onChange={(mirror) => patch({ mirror })}
              />
              {is("circle", "radialWave", "particles") && slider("symmetry", "Symmetry", "×", "Repeats the spectrum around the circle")}
            </Group>
          )}
        </>
      )}

      <div className="flex flex-col gap-1.5 border-t border-[#2A2D35] pt-3">
        <span className="flex justify-between text-xs text-[#A3A7B0]">
          Spectrum styles
          {loaded && (
            <span className="truncate">
              Now: {loaded}
              {edited ? " (edited)" : ""}
            </span>
          )}
        </span>
        {presets.map((p) => (
          <div key={p.name} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => load(p)}
              className={`min-h-10 min-w-0 flex-1 cursor-pointer truncate rounded-[10px] border px-3 text-left text-[13px] font-semibold ${
                p.name === loaded && !edited ? "border-[#F3F1EC] bg-[#F3F1EC] text-[#0E0F12]" : "border-[#3A3E48] text-[#F3F1EC]"
              }`}
            >
              {p.name}
              <span className="ml-2 text-[11px] font-normal opacity-70">{MODE_INFO[p.spec.mode].label}</span>
            </button>
            <button type="button" aria-label={`Duplicate ${p.name}`} title="Duplicate" onClick={() => duplicate(p)} className={iconBtn}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="8" width="12" height="12" rx="2" />
                <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
              </svg>
            </button>
            <button type="button" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => remove(p)} className={iconBtn}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16" />
                <path d="M10 11v6M14 11v6" />
                <path d="M6 7l1 13h10l1-13" />
                <path d="M9 7V4h6v3" />
              </svg>
            </button>
          </div>
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="sr-only" htmlFor="spec-name">
            Name for this spectrum style
          </label>
          <input
            id="spec-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="Name this spectrum style"
            className="min-h-10 min-w-0 flex-1 rounded-[10px] border border-[#3A3E48] bg-[#0E0F12] px-3 text-sm text-[#F3F1EC]"
          />
          <button type="submit" className="min-h-10 cursor-pointer rounded-[10px] border-0 px-4 text-sm font-bold text-[#0E0F12]" style={{ background: accent }}>
            Save
          </button>
        </form>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={!loadedPreset || !edited} onClick={() => loadedPreset && load(loadedPreset)} className={`${smallBtn} disabled:cursor-not-allowed disabled:opacity-40`}>
            Undo edits
          </button>
          <button type="button" onClick={reset} className={smallBtn}>
            Reset spectrum
          </button>
        </div>
        {msg && (
          <p className="m-0 text-[13px] text-[#A3A7B0]" aria-live="polite">
            {msg}
          </p>
        )}
      </div>
    </div>
  );
}
