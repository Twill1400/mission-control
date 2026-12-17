// T3 spectrum layer: ten display modes, each drawn into its own canvas
// and laid over the frame with glow, blur, shadow and bloom. Settings are read
// every frame, so any change shows at once without touching the audio.
import type { Source } from "./engine";
import { Stamps } from "./particles";

export const SPEC_MODES = [
  "bars",
  "mirror",
  "circle",
  "wave",
  "radialWave",
  "dots",
  "rings",
  "particles",
  "curve",
  "segments",
] as const;
export type SpecMode = (typeof SPEC_MODES)[number];
export type SpecRange = "full" | "bass" | "mids" | "treble";
export type SpecColorMode = "solid" | "gradient" | "db" | "rainbow";
export type SpecGradient = "along" | "across";
export type SpecDirection = "out" | "in" | "both";
export type SpecOrientation = "horizontal" | "vertical";
export type SpecMirror = "none" | "lr" | "tb" | "both";

export type SpectrumSettings = {
  on: boolean;
  mode: SpecMode;
  // shape
  count: number; // bars, dots, points, rings or emitters
  barWidth: number; // ‰ of the frame's short side (dot / bar thickness)
  spacing: number; // ‰ of the frame's short side, gap between bars
  length: number; // % of the frame, for waveform and curve
  height: number; // % of the frame's short side, tallest reach
  radius: number; // corner rounding, 0–50 (% of bar thickness)
  segments: number; // segmented equalizer: blocks per bar
  thickness: number; // ‰ of the short side: line width, ring width, particle size
  fill: boolean; // curve and radial waveform: fill the area under the line
  sparkGlow: boolean; // particles: soft lights with trails instead of flat dots
  // placement
  size: number; // % scale
  x: number; // % of frame width
  y: number; // % of frame height
  rotation: number; // degrees
  orientation: SpecOrientation; // straight modes: runs across or up the frame
  spin: number; // degrees per second
  // circles
  circleRadius: number; // % of the short side
  direction: SpecDirection; // out = up / away from centre, in = down / toward centre
  // colour
  colorMode: SpecColorMode;
  color1: string;
  color2: string;
  gradient: SpecGradient; // along the spectrum or across each bar
  opacity: number; // 0–100
  glow: number;
  blur: number;
  shadow: number;
  bloom: number;
  // audio
  range: SpecRange;
  sensitivity: number; // 0–100, how quiet a sound still shows
  amplitude: number; // %, height multiplier
  attack: number; // ms to rise
  decay: number; // ms to fall
  smoothing: number; // 0–100, blends neighbouring bars
  // beat
  beatSource: Source;
  beatSensitivity: number; // 0–100
  beatResponse: number; // %, scales every beat reaction
  beatPulse: number; // 0–100, height boost
  beatScale: number; // 0–100, size boost
  beatRotate: number; // 0–100, turn on each beat
  beatColor: number; // 0–100, swing toward the second colour
  // symmetry
  mirror: SpecMirror;
  symmetry: number; // circular modes: copies around the circle
};

type NumKey = { [K in keyof SpectrumSettings]: SpectrumSettings[K] extends number ? K : never }[keyof SpectrumSettings];

/** [min, max, step] for every number setting. Used by validation and by the sliders. */
export const SPEC_LIMITS: Record<NumKey, [number, number, number]> = {
  count: [8, 128, 1],
  barWidth: [2, 60, 1],
  spacing: [0, 40, 1],
  length: [20, 100, 1],
  height: [2, 60, 1],
  radius: [0, 50, 1],
  segments: [4, 32, 1],
  thickness: [0, 40, 1],
  size: [25, 300, 5],
  x: [0, 100, 1],
  y: [0, 100, 1],
  rotation: [-180, 180, 1],
  spin: [-180, 180, 5],
  circleRadius: [5, 60, 1],
  opacity: [5, 100, 1],
  glow: [0, 100, 1],
  blur: [0, 100, 1],
  shadow: [0, 100, 1],
  bloom: [0, 100, 1],
  sensitivity: [0, 100, 1],
  amplitude: [10, 300, 5],
  attack: [0, 500, 5],
  decay: [20, 2000, 10],
  smoothing: [0, 100, 1],
  beatSensitivity: [0, 100, 1],
  beatResponse: [0, 200, 5],
  beatPulse: [0, 100, 1],
  beatScale: [0, 100, 1],
  beatRotate: [0, 100, 1],
  beatColor: [0, 100, 1],
  symmetry: [1, 8, 1],
};

export const CIRCULAR_MODES: readonly SpecMode[] = ["circle", "radialWave", "rings", "particles"];
export const isCircular = (m: SpecMode) => CIRCULAR_MODES.includes(m);

/** Keys that describe a mode's shape and placement. Picking a mode resets these to that mode's own defaults. */
export const SHAPE_KEYS = [
  "count",
  "barWidth",
  "spacing",
  "length",
  "height",
  "radius",
  "segments",
  "thickness",
  "fill",
  "size",
  "x",
  "y",
  "rotation",
  "orientation",
  "spin",
  "circleRadius",
  "direction",
  "mirror",
  "symmetry",
] as const satisfies readonly (keyof SpectrumSettings)[];
type Shape = Pick<SpectrumSettings, (typeof SHAPE_KEYS)[number]>;

const BASE_SHAPE: Shape = {
  count: 48,
  barWidth: 12,
  spacing: 6,
  length: 90,
  height: 13,
  radius: 20,
  segments: 14,
  thickness: 4,
  fill: true,
  size: 100,
  x: 50,
  y: 95,
  rotation: 0,
  orientation: "horizontal",
  spin: 0,
  circleRadius: 30,
  direction: "out",
  mirror: "none",
  symmetry: 1,
};

export const MODE_INFO: Record<SpecMode, { label: string; shape: Partial<Shape> }> = {
  bars: { label: "Bars", shape: {} },
  mirror: { label: "Mirrored", shape: { barWidth: 10, height: 10, radius: 50, y: 85, mirror: "lr", direction: "both" } },
  circle: { label: "Circle", shape: { count: 96, barWidth: 7, height: 11, radius: 50, y: 50, mirror: "lr", thickness: 0 } },
  wave: { label: "Waveform", shape: { count: 128, height: 14, y: 85, thickness: 4, length: 90 } },
  radialWave: { label: "Radial wave", shape: { count: 128, height: 10, y: 50, thickness: 4, direction: "both", mirror: "lr", fill: false } },
  dots: { label: "Dots", shape: { count: 32, barWidth: 18, spacing: 8, height: 16 } },
  rings: { label: "Rings", shape: { count: 8, circleRadius: 16, height: 22, y: 50, thickness: 5 } },
  particles: { label: "Particles", shape: { count: 64, circleRadius: 22, height: 30, y: 50, thickness: 7, mirror: "lr" } },
  curve: { label: "Curve", shape: { count: 64, height: 16, thickness: 4, length: 90 } },
  segments: { label: "LED meter", shape: { count: 24, barWidth: 26, spacing: 8, segments: 14, height: 22, radius: 10 } },
};

export const shapeFor = (mode: SpecMode): Shape => ({ ...BASE_SHAPE, ...MODE_INFO[mode].shape });

/** Switches mode and gives it that mode's own shape; colour, audio and beat settings stay. */
export const withMode = (s: SpectrumSettings, mode: SpecMode): SpectrumSettings => ({ ...s, ...shapeFor(mode), mode });

export const DEFAULT_SPEC: SpectrumSettings = {
  on: true,
  mode: "bars",
  ...shapeFor("bars"),
  sparkGlow: false,
  colorMode: "db",
  color1: "#FF6A3D",
  color2: "#FFD23F",
  gradient: "along",
  opacity: 92,
  glow: 0,
  blur: 0,
  shadow: 0,
  bloom: 0,
  range: "full",
  sensitivity: 80,
  amplitude: 100,
  attack: 20,
  decay: 120,
  smoothing: 15,
  beatSource: "kick",
  beatSensitivity: 60,
  beatResponse: 100,
  beatPulse: 20,
  beatScale: 0,
  beatRotate: 0,
  beatColor: 0,
};

/** Resets everything to the defaults but keeps the mode (with its own shape). */
export const resetSpec = (mode: SpecMode, color1 = DEFAULT_SPEC.color1): SpectrumSettings => ({
  ...withMode(DEFAULT_SPEC, mode),
  color1,
});

export const sameSpec = (a: SpectrumSettings, b: SpectrumSettings) =>
  (Object.keys(a) as (keyof SpectrumSettings)[]).every((k) => a[k] === b[k]);

// ---- validation ----

const num = (v: unknown, [min, max]: [number, number, number], fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const SOURCES: Source[] = ["kick", "snare", "hats", "volume"];

/**
 * Turns anything into valid spectrum settings. Older saved looks only had
 * `spectrum` ("off" | "bars" | "mirror" | "circle") and `dbColors`; those are converted.
 */
export function normalizeSpec(raw: unknown, legacy: { spectrum?: unknown; dbColors?: unknown; accent?: string } = {}): SpectrumSettings {
  if (!raw || typeof raw !== "object") {
    const old = pick(legacy.spectrum, ["off", "bars", "mirror", "circle"] as const, "bars");
    return {
      ...withMode(DEFAULT_SPEC, old === "off" ? "bars" : old),
      on: old !== "off",
      colorMode: legacy.dbColors === false ? "solid" : "db",
      color1: color(legacy.accent, DEFAULT_SPEC.color1),
    };
  }
  const r = raw as Record<string, unknown>;
  const mode = pick(r.mode, SPEC_MODES, DEFAULT_SPEC.mode);
  const base = withMode(DEFAULT_SPEC, mode);
  const out = { ...base } as Record<string, unknown>;
  for (const k of Object.keys(SPEC_LIMITS) as NumKey[]) out[k] = num(r[k], SPEC_LIMITS[k], base[k]);
  return {
    ...(out as SpectrumSettings),
    on: typeof r.on === "boolean" ? r.on : true,
    mode,
    fill: typeof r.fill === "boolean" ? r.fill : base.fill,
    sparkGlow: r.sparkGlow === true,
    orientation: pick(r.orientation, ["horizontal", "vertical"] as const, base.orientation),
    direction: pick(r.direction, ["out", "in", "both"] as const, base.direction),
    colorMode: pick(r.colorMode, ["solid", "gradient", "db", "rainbow"] as const, base.colorMode),
    color1: color(r.color1, base.color1),
    color2: color(r.color2, base.color2),
    gradient: pick(r.gradient, ["along", "across"] as const, base.gradient),
    range: pick(r.range, ["full", "bass", "mids", "treble"] as const, base.range),
    beatSource: pick(r.beatSource, SOURCES, base.beatSource),
    mirror: pick(r.mirror, ["none", "lr", "tb", "both"] as const, base.mirror),
  };
}

// ---- colour helpers ----

type RGB = [number, number, number];
const LEVEL: Record<"low" | "mid" | "high", RGB> = { low: [61, 220, 132], mid: [255, 210, 63], high: [255, 77, 77] };
const hexRgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const levelRgb = (v: number) => (v < 0.55 ? LEVEL.low : v < 0.82 ? LEVEL.mid : LEVEL.high);
const DB_STOPS: [number, RGB][] = [
  [0, LEVEL.low],
  [0.55, LEVEL.low],
  [0.7, LEVEL.mid],
  [0.85, LEVEL.mid],
  [0.95, LEVEL.high],
  [1, LEVEL.high],
];

const RANGE_HZ: Record<SpecRange, [number, number]> = {
  full: [30, 16000],
  bass: [25, 250],
  mids: [250, 4000],
  treble: [4000, 16000],
};

type Spark = { x: number; y: number; vx: number; vy: number; life: number; fade: number; size: number; c: string; rgb: RGB };

export type SpectrumInput = {
  W: number;
  H: number;
  M: number;
  dt: number; // seconds since last frame
  now: number; // ms
  playing: boolean;
  freq: Uint8Array; // byte frequency data of the whole mix
  binHz: number;
  wave: AnalyserNode | null; // time-domain source for the waveform modes (already filtered to the range)
  score: number; // how far the beat source jumped above its recent average, 0 = no jump
  minGap: number; // ms between beats
  release: number; // ms, how long a beat reaction lasts
  zoom: number; // image zoom, circles grow with it
};

export class SpectrumLayer {
  private canvas = document.createElement("canvas");
  private small = document.createElement("canvas");
  private vals = new Float32Array(0);
  private tgt = new Float32Array(0);
  private tmp = new Float32Array(0);
  private peaks = new Float32Array(0);
  private emit = new Float32Array(0);
  private wbuf = new Float32Array(2048);
  private wavePeak = 0.05;
  private env = 0;
  private lastBeat = 0;
  private rot = 0;
  private rotTarget = 0;
  private spinAngle = 0;
  private sparks: Spark[] = [];
  private stamps = new Stamps();
  private burstNext = false;
  private filterOk = "filter" in CanvasRenderingContext2D.prototype;
  // per-frame colour state
  private c1: RGB = [255, 255, 255];
  private c2: RGB = [255, 255, 255];
  private shift = 0;

  /** True when the layer covers the bottom of the frame (lyrics move up to clear it). */
  static coversBottom(s: SpectrumSettings) {
    return s.on && !isCircular(s.mode) && s.orientation === "horizontal" && s.y >= 60;
  }

  frame(g: CanvasRenderingContext2D, st: SpectrumSettings, f: SpectrumInput) {
    const { W, H, M, dt } = f;
    this.beat(st, f);
    if (!st.on) {
      this.sparks.length = 0;
      return;
    }
    const n = Math.round(st.count);
    this.size(n);
    const waveMode = st.mode === "wave" || st.mode === "radialWave";
    if (waveMode) this.readWave(st, f, n);
    else this.readSpectrum(st, f, n);

    const cv = this.canvas;
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const c = cv.getContext("2d");
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";

    const resp = st.beatResponse / 100;
    this.shift = Math.min(1, this.env * (st.beatColor / 100) * resp);
    const a = hexRgb(st.color1);
    const b = hexRgb(st.color2);
    this.c1 = mixRgb(a, b, this.shift);
    this.c2 = mixRgb(b, a, this.shift);

    const circ = isCircular(st.mode);
    const scale = (st.size / 100) * (1 + this.env * (st.beatScale / 100) * 0.35 * resp) * (circ ? f.zoom : 1);
    const maxH = (st.height / 100) * M * (st.amplitude / 100) * (1 + this.env * (st.beatPulse / 100) * 1.2 * resp);
    c.translate((st.x / 100) * W, (st.y / 100) * H);
    c.rotate(((st.rotation + this.spinAngle + this.rot) * Math.PI) / 180);
    c.scale(scale, scale);

    if (circ) {
      const R = (st.circleRadius / 100) * M;
      if (st.mode === "circle") this.drawCircle(c, st, n, R, maxH, M);
      else if (st.mode === "radialWave") this.drawRadialWave(c, st, n, R, maxH, M);
      else if (st.mode === "rings") this.drawRings(c, st, n, R, maxH, M);
      else this.drawSparks(c, st, f, n, R, maxH, M);
    } else {
      if (st.orientation === "vertical") {
        c.rotate(-Math.PI / 2);
        c.scale(1, -1);
      }
      const span = st.orientation === "vertical" ? H : W;
      const draw = () => {
        if (st.mode === "bars" || st.mode === "mirror") this.drawBars(c, st, n, maxH, M);
        else if (st.mode === "dots") this.drawDots(c, st, n, maxH, M);
        else if (st.mode === "segments") this.drawSegments(c, st, n, maxH, M, dt);
        else if (st.mode === "wave") this.drawWave(c, st, n, maxH, M, span);
        else this.drawCurve(c, st, n, maxH, M, span);
      };
      draw();
      if (st.mirror === "tb" || st.mirror === "both") {
        c.scale(1, -1);
        draw();
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.composite(g, st, W, H, M);
  }

  // ---- beat ----

  private beat(st: SpectrumSettings, f: SpectrumInput) {
    const k = 2.0 - (st.beatSensitivity / 100) * 1.6;
    if (f.playing && f.score > k && f.now - this.lastBeat > f.minGap) {
      this.lastBeat = f.now;
      this.env = 1;
      this.rotTarget += (st.beatRotate / 100) * 30 * (st.beatResponse / 100);
      if (st.on && st.mode === "particles") this.burstNext = true;
    } else {
      this.env *= Math.exp(-f.dt / Math.max(0.05, f.release / 1000));
    }
    // With beat rotation or spin turned off, ease back to the set rotation (shortest way round).
    const home = (a: number) => a - 360 * Math.round(a / 360);
    if (st.beatRotate === 0) {
      const shift = this.rotTarget - home(this.rotTarget);
      this.rot -= shift;
      this.rotTarget = (this.rotTarget - shift) * Math.exp(-f.dt * 4);
    }
    this.rot += (this.rotTarget - this.rot) * (1 - Math.exp(-f.dt * 10));
    if (st.spin === 0) this.spinAngle = home(this.spinAngle) * Math.exp(-f.dt * 4);
    else this.spinAngle = (this.spinAngle + st.spin * f.dt) % 360;
    if (Math.abs(this.rotTarget) > 3600) {
      this.rotTarget %= 360;
      this.rot %= 360;
    }
  }

  // ---- audio ----

  private size(n: number) {
    if (this.vals.length === n) return;
    this.vals = new Float32Array(n);
    this.tgt = new Float32Array(n);
    this.tmp = new Float32Array(n);
    this.peaks = new Float32Array(n);
    this.emit = new Float32Array(n);
  }

  private readSpectrum(st: SpectrumSettings, f: SpectrumInput, n: number) {
    const [f0, f1] = RANGE_HZ[st.range];
    const floor = 0.4 * (1 - st.sensitivity / 100);
    const fr = f.freq;
    const last = fr.length - 1;
    for (let i = 0; i < n; i++) {
      if (!f.playing || !fr.length) {
        this.tgt[i] = 0;
        continue;
      }
      const a = (f0 * Math.pow(f1 / f0, i / n)) / f.binHz;
      const b = (f0 * Math.pow(f1 / f0, (i + 1) / n)) / f.binHz;
      let raw: number;
      if (b - a < 1) {
        // Narrower than one FFT bin (bass with many bars): interpolate.
        const x = Math.min(last - 1, (a + b) / 2);
        const j = Math.floor(x);
        const t = x - j;
        raw = (fr[j] * (1 - t) + fr[j + 1] * t) / 255;
      } else {
        const lo = Math.floor(a);
        const hi = Math.min(last, Math.ceil(b));
        let s = 0;
        for (let j = lo; j < hi; j++) s += fr[j];
        raw = s / Math.max(1, hi - lo) / 255;
      }
      let v = Math.max(0, (raw - floor) / (1 - floor));
      v = Math.pow(v, 1.4) * (1 + (i / n) * (st.range === "full" ? 0.6 : 0.25));
      this.tgt[i] = v;
    }
    this.settle(st, f.dt, n);
  }

  private readWave(st: SpectrumSettings, f: SpectrumInput, n: number) {
    const an = f.wave;
    if (f.playing && an) {
      if (this.wbuf.length !== an.fftSize) this.wbuf = new Float32Array(an.fftSize);
      const buf = this.wbuf;
      an.getFloatTimeDomainData(buf);
      const win = Math.floor(buf.length / 2);
      // Start at a rising zero crossing so the line holds still instead of scrolling.
      let start = 0;
      for (let i = 1; i < buf.length - win; i++) {
        if (buf[i - 1] < 0 && buf[i] >= 0) {
          start = i;
          break;
        }
      }
      let mx = 0;
      for (let i = start; i < start + win; i++) mx = Math.max(mx, Math.abs(buf[i]));
      this.wavePeak = Math.max(mx, this.wavePeak * 0.985, 0.01);
      const gain = (0.4 + (st.sensitivity / 100) * 1.2) / this.wavePeak;
      for (let i = 0; i < n; i++) {
        const v = buf[start + Math.floor((i / Math.max(1, n - 1)) * (win - 1))] * gain;
        this.tgt[i] = Math.max(-1.5, Math.min(1.5, v));
      }
    } else this.tgt.fill(0);
    this.settle(st, f.dt, n);
  }

  /** Neighbour smoothing, then attack / decay over time. */
  private settle(st: SpectrumSettings, dt: number, n: number) {
    const passes = Math.round((st.smoothing / 100) * 6);
    const t = this.tgt;
    const tmp = this.tmp;
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < n; i++) tmp[i] = (t[Math.max(0, i - 1)] + 2 * t[i] + t[Math.min(n - 1, i + 1)]) / 4;
      t.set(tmp);
    }
    const up = st.attack <= 0 ? 1 : 1 - Math.exp((-dt * 1000) / st.attack);
    const down = 1 - Math.exp((-dt * 1000) / st.decay);
    for (let i = 0; i < n; i++) {
      const v = this.vals[i];
      this.vals[i] += (t[i] - v) * (Math.abs(t[i]) > Math.abs(v) ? up : down);
    }
  }

  /** Value at position u (0–1) across the spectrum, interpolated. */
  private at(u: number) {
    const n = this.vals.length;
    const x = Math.max(0, Math.min(1, u)) * (n - 1);
    const i = Math.floor(x);
    const t = x - i;
    return this.vals[i] * (1 - t) + this.vals[Math.min(n - 1, i + 1)] * t;
  }

  // ---- colour ----

  /** Colour for a point t (0–1) along the spectrum whose level is v. */
  private colorAt(st: SpectrumSettings, t: number, v: number, a = 1) {
    switch (st.colorMode) {
      case "solid":
        return css(this.c1, a);
      case "gradient":
        return css(mixRgb(this.c1, this.c2, st.gradient === "across" ? Math.min(1, v) : t), a);
      case "db":
        return css(mixRgb(levelRgb(v), this.c2, this.shift * 0.6), a);
      case "rainbow":
        return `hsla(${(t * 300 + this.shift * 180) % 360},90%,60%,${a})`;
    }
  }

  /** The same colour as numbers, for the glowing particles. */
  private rgbAt(st: SpectrumSettings, t: number, v: number): RGB {
    if (st.colorMode === "solid") return this.c1;
    if (st.colorMode === "gradient") return mixRgb(this.c1, this.c2, st.gradient === "across" ? Math.min(1, v) : t);
    if (st.colorMode === "db") return mixRgb(levelRgb(v), this.c2, this.shift * 0.6);
    const h = ((t * 300 + this.shift * 180) % 360) / 30;
    const f = (n: number) => 255 * (0.6 - 0.36 * Math.max(-1, Math.min(((n + h) % 12) - 3, 9 - ((n + h) % 12), 1)));
    return [f(0), f(8), f(4)];
  }

  /** Whether shapes should be filled with one gradient running across them (base to tip). */
  private acrossFill(st: SpectrumSettings) {
    return st.colorMode === "db" || (st.colorMode === "gradient" && st.gradient === "across");
  }

  private stops(st: SpectrumSettings): [number, RGB][] {
    if (st.colorMode === "db") return DB_STOPS.map(([s, c]) => [s, mixRgb(c, this.c2, this.shift * 0.6)]);
    return [
      [0, this.c1],
      [1, this.c2],
    ];
  }

  /** Base-to-tip gradient for straight modes. */
  private linearAcross(c: CanvasRenderingContext2D, st: SpectrumSettings, dir: SpecDirection, maxH: number) {
    const stops = this.stops(st);
    if (dir === "both") {
      const gr = c.createLinearGradient(0, -maxH / 2, 0, maxH / 2);
      for (const [s, col] of stops) {
        gr.addColorStop(0.5 - s / 2, css(col));
        gr.addColorStop(0.5 + s / 2, css(col));
      }
      return gr;
    }
    const gr = c.createLinearGradient(0, 0, 0, dir === "out" ? -maxH : maxH);
    for (const [s, col] of stops) gr.addColorStop(s, css(col));
    return gr;
  }

  /** Base-to-tip gradient for circular modes. */
  private radialAcross(c: CanvasRenderingContext2D, st: SpectrumSettings, dir: SpecDirection, R: number, maxH: number) {
    const stops = this.stops(st);
    if (dir === "both") {
      const r0 = Math.max(0, R - maxH / 2);
      const r1 = R + maxH / 2;
      const gr = c.createRadialGradient(0, 0, r0, 0, 0, r1);
      for (const [s, col] of stops) {
        gr.addColorStop(0.5 - s / 2, css(col));
        gr.addColorStop(0.5 + s / 2, css(col));
      }
      return gr;
    }
    if (dir === "in") {
      const gr = c.createRadialGradient(0, 0, Math.max(0, R - maxH), 0, 0, R);
      for (const [s, col] of stops) gr.addColorStop(1 - s, css(col));
      return gr;
    }
    const gr = c.createRadialGradient(0, 0, R, 0, 0, R + maxH);
    for (const [s, col] of stops) gr.addColorStop(s, css(col));
    return gr;
  }

  /** Left-to-right gradient that follows colorAt, for lines and curves. */
  private alongLine(c: CanvasRenderingContext2D, st: SpectrumSettings, L: number, fold: boolean) {
    const gr = c.createLinearGradient(-L / 2, 0, L / 2, 0);
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      gr.addColorStop(t, this.colorAt(st, fold ? Math.abs(2 * t - 1) : t, 0.5));
    }
    return gr;
  }

  // ---- straight modes ----

  private lr(st: SpectrumSettings) {
    return st.mirror === "lr" || st.mirror === "both";
  }

  /** Vertical extents for a block that starts `start` from the base and is `len` long. */
  private spans(dir: SpecDirection, start: number, len: number): [number, number][] {
    if (dir === "out") return [[-start - len, len]];
    if (dir === "in") return [[start, len]];
    return [
      [-(start + len) / 2, len / 2],
      [start / 2, len / 2],
    ];
  }

  private drawBars(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, maxH: number, M: number) {
    const bw = (st.barWidth / 1000) * M;
    const sp = (st.spacing / 1000) * M;
    const step = bw + sp;
    const L = n * step;
    const dir = st.mode === "mirror" ? "both" : st.direction;
    const across = this.acrossFill(st) ? this.linearAcross(c, st, dir, maxH) : null;
    const fold = this.lr(st);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const u = fold ? Math.abs(2 * t - 1) : t;
      const v = this.at(u);
      const h = Math.max(M * 0.004, v * maxH);
      const x = -L / 2 + i * step + sp / 2;
      const y = dir === "out" ? -h : dir === "in" ? 0 : -h / 2;
      const r = (Math.min(bw, h) / 2) * (st.radius / 50);
      c.fillStyle = across ?? this.colorAt(st, u, v);
      c.beginPath();
      c.roundRect(x, y, bw, h, r);
      c.fill();
    }
  }

  private drawDots(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, maxH: number, M: number) {
    const d = (st.barWidth / 1000) * M;
    const sp = (st.spacing / 1000) * M;
    const step = d + sp;
    const L = n * step;
    const fold = this.lr(st);
    const rows = Math.max(1, Math.floor(maxH / step));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const u = fold ? Math.abs(2 * t - 1) : t;
      const v = this.at(u);
      const lit = Math.min(rows, (v * maxH) / step);
      const cx = -L / 2 + i * step + step / 2;
      for (let j = 0; j < Math.max(1, Math.ceil(lit)); j++) {
        const a = lit < 1 && j === 0 ? 0.25 + 0.75 * lit : Math.min(1, lit - j);
        if (a <= 0) break;
        c.fillStyle = this.colorAt(st, u, (j + 1) / rows, a);
        const off = j * step + step / 2;
        const ys = st.direction === "out" ? [-off] : st.direction === "in" ? [off] : [-off, off];
        for (const y of ys) {
          c.beginPath();
          c.arc(cx, y, d / 2, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  }

  private drawSegments(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, maxH: number, M: number, dt: number) {
    const bw = (st.barWidth / 1000) * M;
    const sp = (st.spacing / 1000) * M;
    const step = bw + sp;
    const L = n * step;
    const segN = Math.round(st.segments);
    const segH = maxH / segN;
    const gap = Math.max(1, segH * 0.2);
    const fold = this.lr(st);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const u = fold ? Math.abs(2 * t - 1) : t;
      const lit = Math.min(segN, this.at(u) * segN);
      this.peaks[i] = Math.max(lit, this.peaks[i] - dt * segN * 0.6);
      const x = -L / 2 + i * step + sp / 2;
      const peak = Math.floor(this.peaks[i]);
      for (let j = 0; j < segN; j++) {
        const on = j < Math.floor(lit) ? 1 : j < lit ? lit - j : j === peak && peak >= Math.ceil(lit) ? 0.8 : 0.07;
        c.fillStyle = this.colorAt(st, u, (j + 1) / segN, on);
        const r = (Math.min(bw, segH - gap) / 2) * (st.radius / 50);
        for (const [y, len] of this.spans(st.direction, j * segH, segH)) {
          c.beginPath();
          c.roundRect(x, y + gap / 4, bw, Math.max(1, len - gap / 2), r);
          c.fill();
        }
      }
    }
  }

  private drawWave(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, maxH: number, M: number, span: number) {
    const L = (st.length / 100) * span;
    const fold = this.lr(st);
    c.lineWidth = Math.max(1, (st.thickness / 1000) * M);
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = this.acrossFill(st) ? this.linearAcross(c, st, "both", maxH) : this.alongLine(c, st, L, fold);
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const u = fold ? Math.abs(2 * t - 1) : t;
      const x = -L / 2 + t * L;
      const y = (-this.at(u) * maxH) / 2;
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.stroke();
  }

  private drawCurve(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, maxH: number, M: number, span: number) {
    const L = (st.length / 100) * span;
    const fold = this.lr(st);
    const dir = st.direction;
    const style = this.acrossFill(st) ? this.linearAcross(c, st, dir, maxH) : this.alongLine(c, st, L, fold);
    const sides = dir === "both" ? [-0.5, 0.5] : [dir === "out" ? -1 : 1];
    const pts: [number, number][] = [];
    for (const side of sides) {
      pts.length = 0;
      for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        const u = fold ? Math.abs(2 * t - 1) : t;
        pts.push([-L / 2 + t * L, side * this.at(u) * maxH]);
      }
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      if (st.fill) {
        c.save();
        c.lineTo(L / 2, 0);
        c.lineTo(-L / 2, 0);
        c.closePath();
        c.globalAlpha = 0.35;
        c.fillStyle = style;
        c.fill();
        c.restore();
      }
      if (st.thickness > 0) {
        c.lineWidth = (st.thickness / 1000) * M;
        c.lineJoin = "round";
        c.lineCap = "round";
        c.strokeStyle = style;
        c.stroke();
      }
    }
  }

  // ---- circular modes ----

  /** Angle and spectrum position for element t (0–1) around the circle, with mirror and symmetry. */
  private around(st: SpectrumSettings, t: number): [number, number] {
    const start = st.mirror === "tb" ? Math.PI : -Math.PI / 2;
    let s = (t * st.symmetry) % 1;
    if (st.mirror !== "none") s = 1 - Math.abs(2 * s - 1);
    if (st.mirror === "both") s = 1 - Math.abs(2 * s - 1);
    return [start + t * Math.PI * 2, s];
  }

  private drawCircle(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, R: number, maxH: number, M: number) {
    const bw = (st.barWidth / 1000) * M;
    const across = this.acrossFill(st) ? this.radialAcross(c, st, st.direction, R, maxH) : null;
    if (st.thickness > 0) {
      c.lineWidth = (st.thickness / 1000) * M;
      c.strokeStyle = this.colorAt(st, 0, 0.3, 0.6);
      c.beginPath();
      c.arc(0, 0, R, 0, Math.PI * 2);
      c.stroke();
    }
    for (let i = 0; i < n; i++) {
      const [ang, u] = this.around(st, i / n);
      const v = this.at(u);
      const len = Math.max(M * 0.004, v * maxH);
      const x0 = st.direction === "out" ? R : st.direction === "in" ? R - len : R - len / 2;
      c.save();
      c.rotate(ang);
      c.fillStyle = across ?? this.colorAt(st, u, v);
      c.beginPath();
      c.roundRect(x0, -bw / 2, len, bw, (Math.min(bw, len) / 2) * (st.radius / 50));
      c.fill();
      c.restore();
    }
  }

  private drawRadialWave(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, R: number, maxH: number, M: number) {
    const style = this.acrossFill(st) ? this.radialAcross(c, st, st.direction, R, maxH) : this.colorAt(st, 0, 0.5);
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const [ang, u] = this.around(st, (i % n) / n);
      const w = this.at(u);
      const r =
        st.direction === "both" ? R + (w * maxH) / 2 : st.direction === "out" ? R + (w * 0.5 + 0.5) * maxH : R - (w * 0.5 + 0.5) * maxH;
      const x = Math.cos(ang) * Math.max(0, r);
      const y = Math.sin(ang) * Math.max(0, r);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.closePath();
    if (st.fill) {
      c.save();
      c.globalAlpha = 0.3;
      c.fillStyle = style;
      c.fill("evenodd");
      c.restore();
    }
    c.lineWidth = Math.max(1, (st.thickness / 1000) * M);
    c.lineJoin = "round";
    c.strokeStyle = style;
    c.stroke();
  }

  private drawRings(c: CanvasRenderingContext2D, st: SpectrumSettings, n: number, R: number, maxH: number, M: number) {
    const rings = Math.min(32, n);
    const gap = maxH / rings;
    const across = this.acrossFill(st) ? this.radialAcross(c, st, st.direction, R, maxH) : null;
    for (let j = 0; j < rings; j++) {
      const u = (j + 0.5) / rings;
      const v = this.at(u);
      const push = v * gap * 2.5;
      const base = j * gap;
      const r = st.direction === "out" ? R + base + push : st.direction === "in" ? R - base - push : R + (j - rings / 2) * gap + push / 2;
      if (r <= 0) continue;
      c.lineWidth = Math.max(0.5, (st.thickness / 1000) * M * (0.5 + 1.5 * Math.min(1, v)));
      c.globalAlpha = 0.25 + 0.75 * Math.min(1, v);
      c.strokeStyle = across ?? this.colorAt(st, u, v);
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  private drawSparks(
    c: CanvasRenderingContext2D,
    st: SpectrumSettings,
    f: SpectrumInput,
    n: number,
    R: number,
    maxH: number,
    M: number,
  ) {
    const resp = st.beatResponse / 100;
    const burst = this.burstNext ? 1 + Math.round((st.beatPulse / 100) * 3 * resp) : 0;
    this.burstNext = false;
    const rate = 260 / n; // particles per second per emitter at full level
    const size = Math.max(1, (st.thickness / 1000) * M);
    // Start at a different emitter each frame so a full pool never starves one side.
    const first = Math.floor(Math.random() * n);
    for (let e = 0; e < n; e++) {
      const i = (first + e) % n;
      const [ang, u] = this.around(st, i / n);
      const v = Math.min(1.2, this.at(u));
      this.emit[i] += v * v * rate * f.dt;
      let k = Math.floor(this.emit[i]) + (v > 0.15 ? burst : 0);
      this.emit[i] -= Math.floor(this.emit[i]);
      while (k-- > 0 && this.sparks.length < 900) {
        const a = ang + (Math.random() - 0.5) * ((Math.PI * 2) / n);
        const sign = st.direction === "in" ? -1 : st.direction === "both" ? (Math.random() < 0.5 ? -1 : 1) : 1;
        const speed = maxH * (0.6 + 0.8 * v) * sign;
        this.sparks.push({
          x: Math.cos(a) * R,
          y: Math.sin(a) * R,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 1,
          fade: 0.8 + Math.random() * 0.6,
          size: size * (0.6 + v),
          c: this.colorAt(st, u, v),
          rgb: this.rgbAt(st, u, v),
        });
      }
    }
    c.globalCompositeOperation = "lighter";
    this.sparks = this.sparks.filter((p) => {
      p.x += p.vx * f.dt;
      p.y += p.vy * f.dt;
      p.life -= p.fade * f.dt;
      if (p.life <= 0) return false;
      c.globalAlpha = Math.min(1, p.life * 1.4);
      if (st.sparkGlow) {
        const r = p.size * (0.5 + p.life * 0.5);
        const v = Math.hypot(p.vx, p.vy) || 1;
        const len = Math.min(v * 0.16, maxH * 0.6) * p.life;
        c.save();
        c.transform(p.vx / v, p.vy / v, -p.vy / v, p.vx / v, p.x, p.y);
        c.drawImage(this.stamps.tail(p.rgb), -len, -r, len, r * 2);
        this.stamps.draw(c, this.stamps.get({ shape: "glow", color: p.rgb, glow: 60 }), r * 1.5);
        c.restore();
        return true;
      }
      c.fillStyle = p.c;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (0.5 + p.life * 0.5), 0, Math.PI * 2);
      c.fill();
      return true;
    });
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }

  // ---- composite ----

  private composite(g: CanvasRenderingContext2D, st: SpectrumSettings, W: number, H: number, M: number) {
    g.save();
    g.globalAlpha = st.opacity / 100;
    if (this.filterOk) {
      const fl: string[] = [];
      if (st.blur > 0) fl.push(`blur(${((st.blur / 100) * M * 0.01).toFixed(2)}px)`);
      if (st.glow > 0) {
        const r = (st.glow / 100) * M * 0.025;
        const col = css(this.c1, 0.9);
        fl.push(`drop-shadow(0 0 ${r.toFixed(1)}px ${col})`);
        if (st.glow > 50) fl.push(`drop-shadow(0 0 ${(r * 0.4).toFixed(1)}px ${col})`);
      }
      if (st.shadow > 0) {
        const s = st.shadow / 100;
        fl.push(`drop-shadow(0 ${(M * 0.008 * s).toFixed(1)}px ${(M * 0.015 * s).toFixed(1)}px rgba(0,0,0,${(0.3 + 0.5 * s).toFixed(2)}))`);
      }
      g.filter = fl.length ? fl.join(" ") : "none";
    }
    g.drawImage(this.canvas, 0, 0);
    g.restore();

    if (st.bloom > 0 && this.filterOk) {
      // Bloom: a blurred, quarter-size copy added on top.
      const w = Math.max(1, Math.round(W / 4));
      const h = Math.max(1, Math.round(H / 4));
      const s = this.small;
      if (s.width !== w || s.height !== h) {
        s.width = w;
        s.height = h;
      }
      const sc = s.getContext("2d");
      if (!sc) return;
      sc.clearRect(0, 0, w, h);
      sc.filter = `blur(${(M / 4) * 0.02}px)`;
      sc.drawImage(this.canvas, 0, 0, w, h);
      sc.filter = "none";
      g.save();
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = Math.min(1, (st.bloom / 100) * (st.opacity / 100) * 1.2);
      g.drawImage(s, 0, 0, W, H);
      g.restore();
    }
  }
}
