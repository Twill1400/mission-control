"use client";
// Spectrum controls. Only the controls the chosen mode uses are shown; every
// change goes straight to the engine, which reads settings each frame.
import { useEffect, useState } from "react";
import { LIBRARY_EVENT } from "@/lib/beat-pulse/library-sync";
import { SOURCES, type Source } from "@/lib/beat-pulse/engine";
import { cleanName, copyName, loadSpecPresets, saveSpecPresets, type SpecPreset } from "@/lib/beat-pulse/presets";
import { ColorField, Hint, Icon, Param, Row, Section, Segmented, Switch } from "./ui";
import {
  DEFAULT_SPEC,
  MODE_INFO,
  SPEC_LIMITS,
  SPEC_MODES,
  isCircular,
  resetSpec,
  shapeFor,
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

const BAR_MODES: SpecMode[] = ["bars", "mirror", "dots", "segments"];
const SOURCE_LABEL: Record<Source, string> = { kick: "Kick", snare: "Snare", hats: "Hi-hats", volume: "Volume" };

export default function SpectrumPanel({ spec, patch, frame, accent }: Props) {
  const [presets, setPresets] = useState<SpecPreset[]>(loadSpecPresets);
  useEffect(() => {
    const reload = () => setPresets(loadSpecPresets());
    window.addEventListener(LIBRARY_EVENT, reload);
    return () => window.removeEventListener(LIBRARY_EVENT, reload);
  }, []);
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

  /** Default for a setting: the mode's own shape value, otherwise the global default. */
  const defOf = (k: NumKey): number => {
    const shape = shapeFor(mode) as Partial<Record<NumKey, number>>;
    return shape[k] ?? DEFAULT_SPEC[k];
  };
  const slider = (k: NumKey, label: string, unit = "", hint?: string, fmt?: (v: number) => string) => {
    const [min, max, step] = SPEC_LIMITS[k];
    return (
      <Param
        key={k}
        label={label}
        value={spec[k]}
        min={min}
        max={max}
        step={step}
        unit={unit}
        tip={hint}
        def={defOf(k)}
        format={fmt}
        onChange={(v) => patch({ [k]: v } as Partial<SpectrumSettings>)}
      />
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
    <>
      <div className="flex flex-col gap-2 border-b border-[var(--bp-border)] px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className="bp-label-caps">Mode</span>
          <span className="flex items-center gap-2 text-[var(--bp-text-2)]">
            Show spectrum
            <Switch checked={spec.on} onChange={(on) => patch({ on })} label="Show spectrum" />
          </span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1" role="group" aria-label="Spectrum mode">
          {SPEC_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={!spec.on}
              onClick={() => patch(withMode(spec, m))}
              className="bp-btn h-7 px-1.5 text-[11.5px]"
            >
              {MODE_INFO[m].label}
            </button>
          ))}
        </div>
        <Hint>Picking a mode gives it its own shape and position. Colours, audio and beat settings stay.</Hint>
      </div>

      {spec.on && (
        <>
          <Section id="spec-shape" title="Shape">
            {slider("count", countLabel[mode])}
            {is("bars", "mirror", "circle", "segments") && slider("barWidth", "Bar width")}
            {is("dots") && slider("barWidth", "Dot size")}
            {is(...BAR_MODES) && slider("spacing", "Spacing")}
            {is("wave", "curve") && slider("length", "Width", "%")}
            {slider("height", is("particles") ? "Travel" : is("rings") ? "Spread" : "Height", "%")}
            {is("bars", "mirror", "circle", "segments") && slider("radius", "Rounding", "", "Corner rounding")}
            {is("segments") && slider("segments", "Blocks per bar")}
            {thicknessLabel[mode] && slider("thickness", thicknessLabel[mode]![0], "", thicknessLabel[mode]![1])}
            {circ && slider("circleRadius", "Circle radius", "%")}
            {is("particles") && (
              <Row label="Glow and trails" tip="Soft lights with tails, instead of flat dots">
                <Switch checked={spec.sparkGlow} onChange={(sparkGlow) => patch({ sparkGlow })} label="Glow and trails" />
              </Row>
            )}
            {is("curve", "radialWave") && (
              <Row label="Fill">
                <Switch checked={spec.fill} onChange={(fill) => patch({ fill })} label="Fill the area" />
              </Row>
            )}
            {!is("mirror", "wave") && (
              <Row label={circ ? "Reacts" : "Grows"}>
                <Segmented
                  label={circ ? "Reacts" : "Grows"}
                  value={spec.direction}
                  options={
                    circ
                      ? ([["out", "Outward"], ["in", "Inward"], ["both", "Both"]] as const)
                      : ([["out", "Up"], ["in", "Down"], ["both", "Both"]] as const)
                  }
                  onChange={(direction) => patch({ direction })}
                />
              </Row>
            )}
          </Section>

          <Section id="spec-position" title="Position">
            {slider("size", "Scale", "%")}
            {slider("x", "Left – right", "%")}
            {slider("y", "Top – bottom", "%")}
            {slider("rotation", "Rotation", "°")}
            {slider("spin", "Spin", "°/s", "Keeps turning while the song plays", (v) => (v ? `${v}°/s` : "Off"))}
            {!circ && (
              <Row label="Orientation">
                <Segmented
                  label="Orientation"
                  value={spec.orientation}
                  options={[
                    ["horizontal", "Across"],
                    ["vertical", "Up the side"],
                  ] as const}
                  onChange={(orientation) => patch({ orientation })}
                />
              </Row>
            )}
            {is(...BAR_MODES) && (
              <button type="button" onClick={fitToFrame} className="bp-btn" data-tip="Scale the bars to 90% of the frame and centre them">
                Fit to frame width
              </button>
            )}
          </Section>

          <Section id="spec-colour" title="Colour">
            <Row label="Colouring">
              <Segmented
                label="Colouring"
                value={spec.colorMode}
                options={[
                  ["db", "dB", "Green, yellow and red by loudness"],
                  ["solid", "Solid"],
                  ["gradient", "Gradient"],
                  ["rainbow", "Rainbow"],
                ] as const}
                onChange={(colorMode) => patch({ colorMode })}
              />
            </Row>
            {spec.colorMode === "gradient" && (
              <Row label="Gradient runs">
                <Segmented
                  label="Gradient runs"
                  value={spec.gradient}
                  options={[
                    ["along", circ ? "Around" : "Low → high"],
                    ["across", circ ? "In → out" : "Base → tip"],
                  ] as const}
                  onChange={(gradient) => patch({ gradient })}
                />
              </Row>
            )}
            <Row label="Main colour">
              <ColorField label="Main colour" value={spec.color1} onChange={(color1) => patch({ color1 })} />
            </Row>
            <Row label="Second colour" tip="Gradient end, and the colour beats flash toward">
              <ColorField label="Second colour" value={spec.color2} onChange={(color2) => patch({ color2 })} />
            </Row>
            {slider("opacity", "Opacity", "%")}
          </Section>

          <Section id="spec-glow" title="Glow and depth" defaultOpen={false}>
            {slider("glow", "Glow", "", undefined, offIfZero)}
            {slider("bloom", "Bloom", "", "Soft light that spills around bright parts", offIfZero)}
            {slider("blur", "Blur", "", undefined, offIfZero)}
            {slider("shadow", "Shadow", "", undefined, offIfZero)}
          </Section>

          <Section id="spec-audio" title="Audio" defaultOpen={false}>
            <Row label="Frequencies">
              <Segmented
                label="Frequencies"
                value={spec.range}
                options={[
                  ["full", "Full"],
                  ["bass", "Bass"],
                  ["mids", "Mids"],
                  ["treble", "Treble"],
                ] as const}
                onChange={(range) => patch({ range })}
              />
            </Row>
            {slider("sensitivity", "Sensitivity", "", "Higher shows quieter sounds")}
            {slider("amplitude", "Amplitude", "%", "Multiplies the height")}
            {slider("attack", "Attack", " ms", "How fast it rises")}
            {slider("decay", "Decay", " ms", "How fast it falls back")}
            {slider("smoothing", "Smoothing", "", "Blends neighbouring bars together", offIfZero)}
          </Section>

          <Section id="spec-beat" title="Beat" defaultOpen={false}>
            <Row label="Reacts to">
              <Segmented
                label="Reacts to"
                value={spec.beatSource}
                options={SOURCES.map((src) => [src, SOURCE_LABEL[src]] as const)}
                onChange={(beatSource: Source) => patch({ beatSource })}
              />
            </Row>
            {slider("beatSensitivity", "Sensitivity", "", "Higher catches softer hits")}
            {slider("beatResponse", "Response", "%", "Scales every beat reaction below")}
            {slider(
              "beatPulse",
              is("particles") ? "Burst" : "Pulse",
              "",
              is("particles") ? "Extra particles on each beat" : "Jumps taller on each beat",
              offIfZero,
            )}
            {slider("beatScale", "Scale", "", "Grows on each beat", offIfZero)}
            {slider("beatRotate", "Rotate", "", "Turns a step on each beat", offIfZero)}
            {slider("beatColor", "Colour flash", "", "Swings toward the second colour", offIfZero)}
          </Section>

          {!is("rings") && (
            <Section id="spec-mirror" title="Mirror and symmetry" defaultOpen={false}>
              <Row label="Mirror">
                <Segmented
                  label="Mirror"
                  value={spec.mirror}
                  options={[
                    ["none", "None"],
                    ["lr", "L–R", "Mirror left and right"],
                    ["tb", "T–B", "Mirror top and bottom"],
                    ["both", "Both"],
                  ] as const}
                  onChange={(mirror) => patch({ mirror })}
                />
              </Row>
              {is("circle", "radialWave", "particles") && slider("symmetry", "Symmetry", "×", "Repeats the spectrum around the circle")}
            </Section>
          )}
        </>
      )}

      <Section
        id="spec-styles"
        title={`Spectrum styles${presets.length ? ` (${presets.length})` : ""}`}
        actions={
          loaded ? (
            <span className="max-w-[45%] truncate text-[11px] text-[var(--bp-text-3)]">
              {loaded}
              {edited && <span className="ml-1 text-[var(--bp-warn)]">edited</span>}
            </span>
          ) : undefined
        }
      >
        {presets.length === 0 && <Hint>Save a spectrum on its own to reuse it with any look.</Hint>}
        <ul className="m-0 flex list-none flex-col gap-px p-0" role="list">
          {presets.map((p) => {
            const on = p.name === loaded && !edited;
            return (
              <li key={p.name} className="group flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => load(p)}
                  className={`flex h-[30px] min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--bp-r)] border-0 px-2 text-left transition-colors ${
                    on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
                  }`}
                >
                  <span className="min-w-0 truncate font-medium">{p.name}</span>
                  <span className="shrink-0 text-[11px] text-[var(--bp-text-3)]">{MODE_INFO[p.spec.mode].label}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Duplicate ${p.name}`}
                  data-tip="Duplicate"
                  data-tip-align="end"
                  onClick={() => duplicate(p)}
                  className="bp-btn bp-btn-ghost bp-icon-btn opacity-60 group-hover:opacity-100"
                >
                  <Icon name="copy" size={13} />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  data-tip="Delete"
                  data-tip-align="end"
                  onClick={() => remove(p)}
                  className="bp-btn bp-btn-ghost bp-icon-btn opacity-60 group-hover:opacity-100"
                >
                  <Icon name="trash" size={13} />
                </button>
              </li>
            );
          })}
        </ul>
        <form
          className="flex gap-1.5"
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
            className="bp-field h-7 flex-1"
          />
          <button type="submit" className="bp-btn bp-btn-primary">
            Save
          </button>
        </form>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" disabled={!loadedPreset || !edited} onClick={() => loadedPreset && load(loadedPreset)} className="bp-btn" data-tip="Go back to the saved style">
            <Icon name="undo" size={13} />
            Undo edits
          </button>
          <button type="button" onClick={reset} className="bp-btn" data-tip="Every spectrum setting back to its default for this mode">
            <Icon name="reset" size={13} />
            Reset spectrum
          </button>
        </div>
        {msg && (
          <p className="m-0 text-[11.5px] text-[var(--bp-text-2)]" aria-live="polite">
            {msg}
          </p>
        )}
      </Section>
    </>
  );
}
