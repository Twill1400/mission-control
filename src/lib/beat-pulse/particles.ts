// T3 particles: sparks, embers, snow, dust and bokeh, in any shape. Every shape
// is drawn once into a small picture per colour and stamped from then on, so
// detailed shapes cost no more than dots. "Classic" is the original flat-dot
// effect, which lives in the engine; looks saved before this file use it.

export const PARTICLE_STYLES = ["sparks", "embers", "snow", "dust", "bokeh", "classic"] as const;
export type ParticleStyle = (typeof PARTICLE_STYLES)[number];
export const PARTICLE_SHAPES = [
  "glow",
  "streak",
  "circle",
  "ring",
  "square",
  "triangle",
  "diamond",
  "star",
  "sparkle",
  "heart",
  "snowflake",
  "note",
  "bolt",
  "petal",
  "confetti",
  "text",
  "image",
] as const;
export type ParticleShape = (typeof PARTICLE_SHAPES)[number];
export const PARTICLE_ORIGINS = ["auto", "centre", "edges", "bottom", "top", "everywhere"] as const;
export type ParticleOrigin = (typeof PARTICLE_ORIGINS)[number];
export const PARTICLE_COLORS = ["effect", "picture", "rainbow", "white"] as const;
export type ParticleColor = (typeof PARTICLE_COLORS)[number];

export type ParticleSettings = {
  style: ParticleStyle;
  shapes: ParticleShape[]; // at least one; the first shows most
  text: string; // for the "text" shape
  recolor: boolean; // paint your picture or emoji in the particle colour
  color: ParticleColor;
  from: ParticleOrigin;
  count: number; // %
  size: number; // %
  speed: number; // %
  spin: number; // 0–100
  trail: number; // 0–100
  depth: number; // 0–100, how different near and far ones are
  glow: number; // 0–100
  pop: number; // 0–100, how much they jump on each hit
  twinkle: number; // 0–100, small flashes on the hi-hats
};

type NumKey = { [K in keyof ParticleSettings]: ParticleSettings[K] extends number ? K : never }[keyof ParticleSettings];
export const PARTICLE_LIMITS: Record<NumKey, [number, number]> = {
  count: [10, 300],
  size: [25, 400],
  speed: [10, 300],
  spin: [0, 100],
  trail: [0, 100],
  depth: [0, 100],
  glow: [0, 100],
  pop: [0, 100],
  twinkle: [0, 100],
};
export const MAX_TEXT = 12;

type StyleKeys = "shapes" | "color" | "from" | "spin" | "trail" | "depth" | "glow" | "pop" | "twinkle";
const BASE: Pick<ParticleSettings, StyleKeys> = { shapes: ["glow"], color: "effect", from: "auto", spin: 40, trail: 0, depth: 60, glow: 60, pop: 40, twinkle: 30 };
/** What each style starts with. */
export const STYLE_DEFAULTS: Record<ParticleStyle, Pick<ParticleSettings, StyleKeys>> = {
  sparks: { ...BASE, shapes: ["glow", "streak"], trail: 65 },
  embers: { ...BASE, trail: 20, depth: 70, pop: 30, twinkle: 0 },
  snow: { ...BASE, shapes: ["snowflake", "sparkle"], color: "white", depth: 80, glow: 35, pop: 20, twinkle: 20 },
  dust: { ...BASE, depth: 80, pop: 30 },
  bokeh: { ...BASE, shapes: ["circle"], depth: 60, pop: 45, twinkle: 0 },
  classic: BASE,
};

export const DEFAULT_PARTICLES: ParticleSettings = {
  style: "sparks",
  ...STYLE_DEFAULTS.sparks,
  text: "T3",
  recolor: false,
  count: 100,
  size: 100,
  speed: 100,
};

/** Switches style. Anything you changed yourself stays; the rest takes the new style's own values. */
export function withStyle(s: ParticleSettings, style: ParticleStyle): ParticleSettings {
  const was = STYLE_DEFAULTS[s.style];
  const next = STYLE_DEFAULTS[style];
  const out: ParticleSettings = { ...s, style };
  for (const k of Object.keys(next) as StyleKeys[]) {
    if (String(s[k]) === String(was[k])) Object.assign(out, { [k]: next[k] });
  }
  return out;
}

export function normalizeParticles(raw: unknown): ParticleSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PARTICLES, ...STYLE_DEFAULTS.classic, style: "classic" };
  const r = raw as Record<string, unknown>;
  const pick = <T>(v: unknown, options: readonly T[], d: T): T => (options.includes(v as T) ? (v as T) : d);
  const style = pick(r.style, PARTICLE_STYLES, "classic");
  const base: ParticleSettings = { ...DEFAULT_PARTICLES, ...STYLE_DEFAULTS[style], style };
  const shapes = Array.isArray(r.shapes) ? PARTICLE_SHAPES.filter((x) => (r.shapes as unknown[]).includes(x)) : [];
  // Keep the chosen order: the first shows most.
  if (Array.isArray(r.shapes)) shapes.sort((a, b) => (r.shapes as unknown[]).indexOf(a) - (r.shapes as unknown[]).indexOf(b));
  const out: ParticleSettings = {
    ...base,
    shapes: shapes.length ? shapes : base.shapes,
    text: typeof r.text === "string" ? [...r.text].slice(0, MAX_TEXT).join("") : base.text,
    recolor: typeof r.recolor === "boolean" ? r.recolor : base.recolor,
    color: pick(r.color, PARTICLE_COLORS, base.color),
    from: pick(r.from, PARTICLE_ORIGINS, base.from),
  };
  for (const k of Object.keys(PARTICLE_LIMITS) as NumKey[]) {
    const v = r[k];
    const [min, max] = PARTICLE_LIMITS[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.min(max, Math.max(min, v));
  }
  return out;
}

// ---- shapes ----

type RGB = [number, number, number];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rgb = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const toWhite = (c: RGB, t: number): RGB => c.map((v) => Math.round(v + (255 - v) * t)) as RGB;
export const hexToRgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Shapes made of light: they brighten what's behind them. The others sit on top of it. */
const LIGHT = new Set<ParticleShape>(["glow", "streak", "circle", "ring", "sparkle"]);
/** Shapes that need room to be recognised, and how much bigger they're drawn. */
const BIG: Partial<Record<ParticleShape, number>> = {
  square: 1.3,
  triangle: 1.6,
  diamond: 1.5,
  ring: 1.7,
  star: 1.9,
  sparkle: 1.7,
  heart: 2.1,
  snowflake: 2.6,
  note: 2.7,
  bolt: 2.3,
  petal: 2.1,
  confetti: 1.7,
  text: 2.9,
  image: 3.2,
};
/** These sway instead of turning all the way over. */
const UPRIGHT = new Set<ParticleShape>(["note", "heart", "text", "image", "bolt"]);
/** These flip as they fall, like paper. */
const TUMBLE = new Set<ParticleShape>(["petal", "confetti"]);

/** Draws a shape about 2r across, centred on 0,0, in the current fill and stroke colour. */
export function paintShape(g: CanvasRenderingContext2D, shape: ParticleShape, r: number) {
  const poly = (pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r)));
    g.closePath();
    g.fill();
  };
  const burst = (points: number, inner: number) =>
    poly(
      Array.from({ length: points * 2 }, (_, i) => {
        const a = (i * Math.PI) / points - Math.PI / 2;
        const k = i % 2 ? inner : 1;
        return [Math.cos(a) * k, Math.sin(a) * k];
      }),
    );
  g.lineCap = g.lineJoin = "round";
  switch (shape) {
    case "ring":
      g.lineWidth = r * 0.16;
      g.beginPath();
      g.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      g.stroke();
      return;
    case "square":
      g.beginPath();
      g.roundRect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6, r * 0.16);
      g.fill();
      return;
    case "triangle":
      return poly([[0, -0.95], [0.92, 0.7], [-0.92, 0.7]]);
    case "diamond":
      return poly([[0, -1], [0.68, 0], [0, 1], [-0.68, 0]]);
    case "star":
      return burst(5, 0.42);
    case "sparkle":
      g.beginPath();
      g.moveTo(0, -r);
      for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) g.quadraticCurveTo(0, 0, x * r, y * r);
      g.fill();
      return;
    case "heart":
      g.beginPath();
      g.moveTo(0, r * 0.92);
      g.bezierCurveTo(-r * 1.5, -r * 0.1, -r * 0.75, -r * 1.15, 0, -r * 0.4);
      g.bezierCurveTo(r * 0.75, -r * 1.15, r * 1.5, -r * 0.1, 0, r * 0.92);
      g.fill();
      return;
    case "snowflake":
      g.lineWidth = r * 0.12;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const at = (d: number, off = 0): [number, number] => [Math.cos(a + off) * d * r, Math.sin(a + off) * d * r];
        g.moveTo(0, 0);
        g.lineTo(...at(0.94));
        for (const [from, to, off] of [[0.42, 0.66, 0.42], [0.66, 0.88, 0.3]]) {
          g.moveTo(...at(to, off));
          g.lineTo(...at(from));
          g.lineTo(...at(to, -off));
        }
      }
      g.stroke();
      return;
    case "note":
      g.beginPath();
      g.ellipse(-r * 0.25, r * 0.62, r * 0.4, r * 0.29, -0.35, 0, Math.PI * 2);
      g.fill();
      g.fillRect(r * 0.0, -r * 0.95, r * 0.13, r * 1.55);
      g.beginPath();
      g.moveTo(r * 0.02, -r * 0.95);
      g.bezierCurveTo(r * 0.15, -r * 0.45, r * 0.85, -r * 0.35, r * 0.48, r * 0.3);
      g.bezierCurveTo(r * 0.6, -r * 0.15, r * 0.25, -r * 0.3, r * 0.02, -r * 0.35);
      g.fill();
      return;
    case "bolt":
      return poly([[0.2, -1], [-0.6, 0.15], [-0.08, 0.15], [-0.25, 1], [0.6, -0.25], [0.08, -0.25]]);
    case "petal":
      g.beginPath();
      g.moveTo(0, r * 0.95);
      g.bezierCurveTo(-r * 0.95, r * 0.15, -r * 0.6, -r * 0.95, -r * 0.08, -r * 0.82);
      g.lineTo(0, -r * 0.66);
      g.lineTo(r * 0.08, -r * 0.82);
      g.bezierCurveTo(r * 0.6, -r * 0.95, r * 0.95, r * 0.15, 0, r * 0.95);
      g.fill();
      return;
    case "confetti":
      g.fillRect(-r * 0.9, -r * 0.45, r * 1.8, r * 0.9);
      return;
    case "streak":
      g.save();
      g.rotate(-Math.PI / 4);
      g.beginPath();
      g.ellipse(0, 0, r, r * 0.11, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      return;
    default:
      g.beginPath();
      g.arc(0, 0, r * 0.9, 0, Math.PI * 2);
      g.fill();
  }
}

const isEmoji = (s: string) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s);

// ---- the pictures that get stamped ----

const S = 256; // a stamp's width
const R = 72; // the shape inside it; the rest is room for its glow
type Stamp = { big: HTMLCanvasElement; small: HTMLCanvasElement };
type StampSpec = { shape: ParticleShape; color: RGB; glow: number; soft?: boolean; text?: string; image?: HTMLImageElement | null; recolor?: boolean };

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
};

/** A dark shape with clear space around it, like a black logo. */
function isDarkCutout(c: HTMLCanvasElement): boolean {
  const { data } = c.getContext("2d")!.getImageData(S / 2 - R, S / 2 - R, R * 2, R * 2);
  let solid = 0;
  let light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    solid++;
    light += Math.max(data[i], data[i + 1], data[i + 2]);
  }
  return solid > 0 && solid < R * R * 4 * 0.7 && light / solid < 70;
}

export class Stamps {
  private made = new Map<string, Stamp>();
  private images = new WeakMap<HTMLImageElement, number>();
  private nextImage = 1;

  /** Colours are rounded a little, so slowly changing ones share stamps. */
  static round = (c: RGB): RGB => c.map((v) => Math.min(255, Math.round(v / 17) * 17)) as RGB;

  private keep(key: string, make: () => Stamp): Stamp {
    const had = this.made.get(key);
    if (had) return had;
    if (this.made.size > 160) this.made.clear();
    const s = make();
    this.made.set(key, s);
    return s;
  }

  get(o: StampSpec): Stamp {
    const c = Stamps.round(o.color);
    const glow = Math.round(o.glow / 10) / 10;
    let img = 0;
    if (o.shape === "image" && o.image) {
      img = this.images.get(o.image) ?? this.nextImage++;
      this.images.set(o.image, img);
    }
    const own = !o.recolor && (o.shape === "image" || (o.shape === "text" && isEmoji(o.text ?? "")));
    const key = `${o.shape}|${own ? "own" : c}|${glow}|${o.soft ? 1 : 0}|${o.shape === "text" ? o.text : ""}|${img}`;
    return this.keep(key, () => {
      const [big, g] = canvas(S, S);
      g.translate(S / 2, S / 2);
      if (o.shape === "glow") this.paintGlow(g, c, glow);
      else if (o.shape === "circle") this.paintDisc(g, c);
      else this.paintSolid(g, o, c, glow, own);
      let out = big;
      if (o.soft && o.shape !== "glow") {
        const [blurred, b] = canvas(S, S);
        if ("filter" in b) b.filter = "blur(9px)";
        b.drawImage(big, 0, 0);
        out = blurred;
      }
      const [small, s] = canvas(S / 4, S / 4);
      s.imageSmoothingQuality = "high";
      s.drawImage(out, 0, 0, S / 4, S / 4);
      return { big: out, small };
    });
  }

  /** A bright point with light around it. */
  private paintGlow(g: CanvasRenderingContext2D, c: RGB, glow: number) {
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
    const a = 0.12 + 0.4 * glow;
    halo.addColorStop(0, rgb(c, a));
    halo.addColorStop(0.35, rgb(c, a * 0.36));
    halo.addColorStop(0.7, rgb(c, a * 0.07));
    halo.addColorStop(1, rgb(c, 0));
    g.fillStyle = halo;
    g.fillRect(-S / 2, -S / 2, S, S);
    const core = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.85);
    core.addColorStop(0, rgb(toWhite(c, 0.92)));
    core.addColorStop(0.3, rgb(toWhite(c, 0.6)));
    core.addColorStop(0.6, rgb(c, 0.6));
    core.addColorStop(1, rgb(c, 0));
    g.fillStyle = core;
    g.fillRect(-R, -R, R * 2, R * 2);
  }

  /** An out-of-focus light: an even disc, a little brighter at the rim. */
  private paintDisc(g: CanvasRenderingContext2D, c: RGB) {
    const d = g.createRadialGradient(0, 0, 0, 0, 0, R);
    d.addColorStop(0, rgb(c, 0.5));
    d.addColorStop(0.8, rgb(c, 0.62));
    d.addColorStop(0.92, rgb(toWhite(c, 0.35), 0.85));
    d.addColorStop(1, rgb(c, 0));
    g.fillStyle = d;
    g.fillRect(-R, -R, R * 2, R * 2);
  }

  private paintSolid(g: CanvasRenderingContext2D, o: StampSpec, c: RGB, glow: number, own: boolean) {
    const [shape, s] = canvas(S, S);
    s.translate(S / 2, S / 2);
    const light = s.createLinearGradient(0, -R, 0, R);
    light.addColorStop(0, rgb(toWhite(c, LIGHT.has(o.shape) ? 0.75 : 0.35)));
    light.addColorStop(1, rgb(LIGHT.has(o.shape) ? toWhite(c, 0.5) : c));
    s.fillStyle = s.strokeStyle = light;
    if (o.shape === "image" && o.image) {
      const k = (R * 2) / Math.max(o.image.naturalWidth || 1, o.image.naturalHeight || 1);
      const w = (o.image.naturalWidth || 1) * k;
      const h = (o.image.naturalHeight || 1) * k;
      s.imageSmoothingQuality = "high";
      s.drawImage(o.image, -w / 2, -h / 2, w, h);
    } else if (o.shape === "text") {
      const font = (px: number) => `800 ${px}px system-ui, "Apple Color Emoji", sans-serif`;
      s.font = font(100);
      const w = s.measureText(o.text ?? "").width || 1;
      s.font = font(Math.min(R * 1.8, (100 * R * 3) / w));
      s.textAlign = "center";
      s.textBaseline = "middle";
      s.fillText(o.text ?? "", 0, 0);
    } else paintShape(s, o.shape, R);
    if (o.recolor && (o.shape === "image" || o.shape === "text")) {
      // Tint a picture so its details stay; a plain dark cut-out takes the colour whole.
      s.globalCompositeOperation = isDarkCutout(shape) ? "source-in" : "multiply";
      const [mask, k] = canvas(S, S);
      k.drawImage(shape, 0, 0);
      s.fillStyle = light;
      s.fillRect(-S / 2, -S / 2, S, S);
      s.globalCompositeOperation = "destination-in";
      s.drawImage(mask, -S / 2, -S / 2);
    }
    if (glow > 0) {
      g.shadowColor = own ? "rgba(255,255,255,0.5)" : rgb(c, 0.95);
      g.shadowBlur = glow * 46;
    }
    g.drawImage(shape, -S / 2, -S / 2);
  }

  /** A tail of light, brightest at its right-hand end. */
  tail(color: RGB): HTMLCanvasElement {
    const c = Stamps.round(color);
    return this.keep(`tail|${c}`, () => {
      const [cv, g] = canvas(S, 32);
      const along = g.createLinearGradient(0, 0, S, 0);
      along.addColorStop(0, rgb(c, 0));
      along.addColorStop(0.6, rgb(c, 0.35));
      along.addColorStop(0.95, rgb(toWhite(c, 0.7)));
      along.addColorStop(1, rgb(toWhite(c, 0.7), 0));
      g.fillStyle = along;
      g.beginPath();
      g.moveTo(0, 16);
      g.lineTo(S * 0.93, 4);
      g.quadraticCurveTo(S, 16, S * 0.93, 28);
      g.closePath();
      g.fill();
      g.globalCompositeOperation = "destination-in";
      const across = g.createLinearGradient(0, 0, 0, 32);
      across.addColorStop(0.1, "rgba(0,0,0,0)");
      across.addColorStop(0.5, "#000");
      across.addColorStop(0.9, "rgba(0,0,0,0)");
      g.fillStyle = across;
      g.fillRect(0, 0, S, 32);
      return { big: cv, small: cv };
    }).big;
  }

  /** Draws a stamp with its shape 2r across. The caller sets the blend mode and opacity. */
  draw(g: CanvasRenderingContext2D, s: Stamp, r: number) {
    const half = (r * S) / 2 / R;
    g.drawImage(half < 40 ? s.small : s.big, -half, -half, half * 2, half * 2);
  }
}

/** The strongest colours in a picture, brightened enough to glow. Empty when it can't be read. */
export function pictureColors(src: CanvasImageSource, scratch: HTMLCanvasElement): RGB[] {
  const N = 32;
  if (scratch.width !== N) scratch.width = scratch.height = N;
  const g = scratch.getContext("2d", { willReadFrequently: true })!;
  g.clearRect(0, 0, N, N);
  let data: Uint8ClampedArray;
  try {
    g.drawImage(src, 0, 0, N, N);
    data = g.getImageData(0, 0, N, N).data;
  } catch {
    return [];
  }
  // 12 groups by hue and one for near-greys, weighted toward vivid, bright pixels.
  const sums = Array.from({ length: 13 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < data.length; i += 4) {
    const [r, gr, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 128) continue;
    const max = Math.max(r, gr, b);
    const d = max - Math.min(r, gr, b);
    const sat = max ? d / max : 0;
    let slot = 12;
    if (sat > 0.2 && max > 40) {
      const h = max === r ? ((gr - b) / d + 6) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
      slot = Math.floor(h * 2) % 12;
    }
    const w = slot === 12 ? 0.12 * (max / 255) ** 2 : sat * (max / 255);
    const s = sums[slot];
    s[0] += r * w;
    s[1] += gr * w;
    s[2] += b * w;
    s[3] += w;
  }
  const best = sums.filter((s) => s[3] > 0).sort((a, b) => b[3] - a[3]);
  return best
    .filter((s) => s[3] > best[0][3] * 0.06)
    .slice(0, 5)
    .map((s) => {
      const c = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      const k = Math.max(1, 235 / Math.max(...c, 1));
      return Stamps.round(c.map((v) => Math.round(Math.min(255, v * k))) as RGB);
    });
}

const RAINBOW: RGB[] = Array.from({ length: 12 }, (_, i) => {
  const f = (n: number) => {
    const k = (n + i) % 12;
    return Math.round(255 * (0.6 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
});

// ---- movement ----

/** How a style moves. Distances are in short sides of the frame, times in seconds. */
type Motion = {
  alive: number; // how many float around at full strength
  burst: number; // how many fly out on a hit at full strength
  speed: [number, number];
  life: [number, number];
  size: [number, number];
  head: number; // the way they travel on their own: -1 up, 1 down, 0 any way
  from: Exclude<ParticleOrigin, "auto">;
  drag: number;
  gravity: number;
  swirl: number;
  flicker: number;
  alpha: number;
  gust: number; // sideways wind on each hit
  push: number; // shove away from the middle on each hit
};
const MOTION: Record<Exclude<ParticleStyle, "classic">, Motion> = {
  sparks: { alive: 14, burst: 75, speed: [0.3, 1.7], life: [0.45, 1.4], size: [0.003, 0.0095], head: 0, from: "edges", drag: 2.3, gravity: 0.3, swirl: 0.03, flicker: 0.25, alpha: 1, gust: 0, push: 0 },
  embers: { alive: 230, burst: 16, speed: [0.1, 0.34], life: [2.4, 5.5], size: [0.005, 0.013], head: -1, from: "bottom", drag: 0, gravity: -0.015, swirl: 0.11, flicker: 0.55, alpha: 1, gust: 0.1, push: 0.05 },
  snow: { alive: 300, burst: 0, speed: [0.07, 0.2], life: [14, 22], size: [0.005, 0.011], head: 1, from: "top", drag: 0, gravity: 0, swirl: 0.045, flicker: 0, alpha: 0.95, gust: 0.55, push: 0 },
  dust: { alive: 280, burst: 0, speed: [0.006, 0.035], life: [4, 9], size: [0.005, 0.012], head: 0, from: "everywhere", drag: 0, gravity: 0, swirl: 0.025, flicker: 0.4, alpha: 1, gust: 0, push: 0.16 },
  bokeh: { alive: 34, burst: 3, speed: [0.008, 0.04], life: [4, 8], size: [0.018, 0.055], head: 0, from: "everywhere", drag: 0, gravity: 0, swirl: 0.015, flicker: 0.2, alpha: 0.5, gust: 0, push: 0.05 },
};
const MAX = 650;

type P = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // 1 → 0
  fade: number; // per second
  seen: number; // seconds on screen
  quick: boolean; // a burst or a twinkle: appears at once
  size: number;
  z: number; // 0 far, 1 near
  shape: ParticleShape;
  color: RGB;
  angle: number;
  turn: number; // its own turning speed and direction, -1 to 1
  seed: number;
};

/** The picture on screen, for particles that fly off its edges: centre, half size, tilt. */
export type Box = { x: number; y: number; w: number; h: number; rot: number };
export type ParticleFrame = {
  W: number;
  H: number;
  dt: number;
  amount: number; // 0 and up, the effect's strength
  level: number; // 0–1, the song's loudness
  hit: number; // the beat spring, about 0–1
  accent: string;
  picture: RGB[];
  image: HTMLImageElement | null;
  box: Box | null;
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function chooseShape(shapes: ParticleShape[], z: number, depth: number, floating: boolean): ParticleShape {
  // The first shape shows most; the others share the rest.
  const shape = shapes.length === 1 || Math.random() < 0.6 ? shapes[0] : shapes[1 + Math.floor(Math.random() * (shapes.length - 1))];
  // Too far away to make out: a speck of light does.
  return floating && depth > 0.3 && z < 0.35 && (BIG[shape] ?? 1) > 1 ? "glow" : shape;
}

export class ParticleLayer {
  private parts: P[] = [];
  private stamps = new Stamps();
  private key = "";
  private look = "";
  private t = 0;
  private level = 0;
  private owed = 0; // fractions of a particle still to come
  private wind = 0;
  private side = 1;
  private hits = 0; // since the last frame
  private ticks = 0;

  clear() {
    this.parts = [];
    this.key = "";
  }
  /** A beat the particles react to. */
  beat() {
    this.hits = Math.min(2, this.hits + 1);
  }
  /** A hi-hat, for twinkles. */
  tick() {
    this.ticks = Math.min(2, this.ticks + 1);
  }

  draw(g: CanvasRenderingContext2D, st: ParticleSettings, f: ParticleFrame) {
    if (st.style === "classic") return;
    const m = MOTION[st.style];
    const { W, H, dt } = f;
    const M = Math.min(W, H);
    this.t += dt;
    this.level += (f.level - this.level) * Math.min(1, dt * 1.5);

    const usable = st.shapes.filter((s) => (s === "image" ? !!f.image : s === "text" ? !!st.text.trim() : true));
    const shapes = usable.length ? usable : (["glow"] as ParticleShape[]);
    const colors = st.color === "picture" && f.picture.length ? f.picture : st.color === "rainbow" ? RAINBOW : [st.color === "white" ? ([255, 255, 255] as RGB) : hexToRgb(f.accent)];
    const busy = Math.max(...shapes.map((s) => BIG[s] ?? 1)) > 2 ? 0.6 : 1;
    const many = (st.count / 100) * busy * Math.min(1.5, f.amount * 1.3);
    const alive = m.alive * many * (0.45 + 0.55 * this.level);
    const depth = st.depth / 100;

    const add = (kind: "float" | "burst" | "twinkle") => {
      if (this.parts.length >= MAX) return null;
      const p = this.make(st, m, f, M, kind, shapes, colors, depth);
      this.parts.push(p);
      return p;
    };

    // Start with the air already full, and again when the style or frame changes.
    const key = `${st.style}|${W}x${H}`;
    if (key !== this.key) {
      this.key = key;
      this.parts = [];
      for (let i = 0; i < alive; i++) {
        const p = add("float");
        if (!p) break;
        p.x = Math.random() * W;
        p.y = Math.random() * H;
        // Falling ones last until they leave; the rest are caught at any age.
        p.life = st.style === "snow" ? 1 - Math.random() * 0.3 : rand(0.15, 1);
        p.seen = 1;
      }
    }
    // A new shape or colour shows at once, not only on the next ones.
    const look = `${shapes}|${st.color}|${st.color === "effect" ? f.accent : ""}`;
    if (look !== this.look) {
      this.look = look;
      for (const p of this.parts) {
        if (p.quick) continue;
        p.shape = chooseShape(shapes, p.z, depth, true);
        p.color = colors[Math.floor(Math.random() * colors.length)];
      }
    }
    const floating = this.parts.reduce((n, p) => n + (p.quick ? 0 : 1), 0);
    if (floating < alive) {
      // Enough to replace those that fade, and to catch up when the song gets louder.
      this.owed += (alive / ((m.life[0] + m.life[1]) / 2) + (alive - floating) * 0.35) * dt;
      for (; this.owed >= 1; this.owed--) add("float");
    } else this.owed = 0;

    for (; this.hits > 0; this.hits--) {
      const n = m.burst ? Math.round((6 + m.burst * Math.min(1.3, f.amount)) * (st.count / 100) * busy) : 0;
      for (let i = 0; i < n; i++) add("burst");
      if (m.gust) {
        this.side = -this.side;
        this.wind += this.side * m.gust * (0.4 + f.amount) * (st.pop / 50);
      }
      if (m.push) {
        for (const p of this.parts) {
          const dx = p.x - W / 2;
          const dy = p.y - H / 2;
          const k = (m.push * M * (st.pop / 50) * (0.4 + f.amount) * (0.4 + p.z)) / (Math.hypot(dx, dy) || 1);
          p.vx += dx * k;
          p.vy += dy * k;
        }
      }
    }
    for (; this.ticks > 0; this.ticks--) {
      const n = Math.round((st.twinkle / 100) * (2 + 8 * Math.min(1, f.amount)));
      for (let i = 0; i < n; i++) add("twinkle");
    }
    this.wind = clamp(this.wind, -1.2, 1.2) * Math.exp(-dt * 1.8);
    this.parts.sort((a, b) => a.z - b.z); // far ones first

    const pop = 1 + Math.max(-0.2, f.hit) * (st.pop / 100);
    const speed = st.speed / 100;
    const rush = m.burst > 20 ? pop : 1; // sparks also surge on a hit
    const spin = (st.spin / 100) * (1 + 2 * Math.max(0, pop - 1));
    const drag = Math.exp(-m.drag * dt);
    const settle = Math.exp(-dt * 1.2);
    const pad = M * 0.12;
    g.save();
    const base = g.getTransform();
    this.parts = this.parts.filter((p) => {
      const near = 1 + depth * (0.35 + 1.1 * p.z - 1); // far ones move slower
      p.life -= p.fade * dt;
      p.seen += dt;
      if (p.life <= 0) return false;
      const sway = m.swirl * M * near * speed;
      const mx = p.vx * near * speed * rush + Math.sin((p.y / M) * 4.1 + this.t * 0.9 + p.seed) * sway + this.wind * M * near * 0.5;
      const my = p.vy * near * speed * rush + Math.cos((p.x / M) * 3.7 - this.t * 0.7 + p.seed * 1.7) * sway * 0.6;
      p.x += mx * dt;
      p.y += my * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.vy += m.gravity * M * dt;
      if (m.push) {
        // A shove wears off and they go back to drifting.
        const top = m.speed[1] * M;
        const v = Math.hypot(p.vx, p.vy);
        if (v > top) {
          p.vx *= settle;
          p.vy *= settle;
        }
      }
      if (m.head && !p.quick) {
        // Wind can carry these off one side; they come back on the other.
        if (p.x < -pad) p.x += W + pad * 2;
        else if (p.x > W + pad) p.x -= W + pad * 2;
      }
      if (p.x < -pad * 2 || p.x > W + pad * 2 || p.y < -pad * 2 || p.y > H + pad * 2) return false;

      let a = m.alpha * Math.min(1, p.life * (p.quick ? 2.2 : 4)) * (p.quick ? 1 : Math.min(1, p.seen * 1.6));
      a *= 1 - depth * 0.6 * (1 - p.z);
      a *= 1 - m.flicker * (0.5 + 0.5 * Math.sin(this.t * (3 + 5 * Math.abs(p.turn)) + p.seed * 7));
      const soft = depth > 0.25 && p.z > 0.93 && !p.quick;
      let r = p.size * (st.size / 100) * (1 + depth * (0.45 + 1.05 * p.z * p.z - 1)) * pop * (soft ? (BIG[p.shape] ? 1.25 : 2) : 1);
      if (soft) a *= 0.45;
      if (p.quick) r *= 0.45 + 0.55 * p.life;
      if (a < 0.01 || r < 0.2) return true;

      const big = BIG[p.shape] ?? 1;
      const flying = Math.hypot(mx, my);
      g.globalAlpha = clamp(a);
      // Tails for the fast ones; a streak is nothing but tail.
      const streak = p.shape === "streak";
      const reach = streak ? Math.max(r * 4, flying * 0.075) : flying * 0.07 * (st.trail / 50);
      if (streak || (st.trail > 0 && reach > r * 2)) {
        const thick = r * (streak ? 1.7 : 1.5);
        const c = mx / (flying || 1);
        const s = my / (flying || 1);
        g.globalCompositeOperation = "lighter";
        g.setTransform(base);
        g.transform(c, s, -s, c, p.x, p.y);
        const len = Math.min(reach, M * 0.35);
        g.drawImage(this.stamps.tail(p.color), -len, -thick / 2, len * 1.04, thick);
        if (streak) return true;
      }
      p.angle += p.turn * spin * 3.2 * dt;
      const ang = UPRIGHT.has(p.shape) ? Math.sin(this.t * (0.8 + Math.abs(p.turn)) + p.seed) * 0.9 * (st.spin / 100) : p.angle;
      const flip = TUMBLE.has(p.shape) && st.spin > 0 ? Math.cos(this.t * (1.5 + 3 * Math.abs(p.turn)) * (0.3 + spin) + p.seed) : 1;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const sy = Math.abs(flip) < 0.08 ? 0.08 : flip;
      g.globalCompositeOperation = LIGHT.has(p.shape) ? "lighter" : "source-over";
      g.setTransform(base);
      g.transform(cos, sin, -sin * sy, cos * sy, p.x, p.y);
      const stamp = this.stamps.get({ shape: p.shape, color: p.color, glow: st.glow, soft, text: st.text, image: f.image, recolor: st.recolor });
      const wide = p.shape === "text" ? Math.min(2, 0.8 + 0.2 * [...st.text].length) : 1;
      this.stamps.draw(g, stamp, r * big * wide);
      return true;
    });
    g.restore();
  }

  private make(st: ParticleSettings, m: Motion, f: ParticleFrame, M: number, kind: "float" | "burst" | "twinkle", shapes: ParticleShape[], colors: RGB[], depth: number): P {
    const { W, H } = f;
    const z = Math.random();
    const shape = chooseShape(shapes, z, depth, kind === "float");
    const p: P = {
      x: Math.random() * W,
      y: Math.random() * H,
      vx: 0,
      vy: 0,
      life: 1,
      fade: 1 / rand(...m.life),
      seen: 0,
      quick: kind !== "float",
      size: M * rand(...m.size),
      z,
      shape,
      color: colors[Math.floor(Math.random() * colors.length)],
      angle: Math.random() * Math.PI * 2,
      turn: rand(-1, 1),
      seed: Math.random() * Math.PI * 2,
    };
    if (kind === "twinkle") {
      p.shape = shapes.includes("sparkle") || shapes.every((s) => LIGHT.has(s)) ? "sparkle" : shapes[0];
      p.size = M * rand(0.004, 0.011);
      p.fade = 1 / rand(0.25, 0.6);
      return p;
    }

    let from = st.from === "auto" ? m.from : st.from;
    // Sparks drifting between hits are a light haze, not a stream from the edges.
    if (kind === "float" && m.burst > 20 && st.from === "auto") from = "everywhere";
    let out = Math.random() * Math.PI * 2; // the way out from where it starts
    if (from === "centre") {
      const d = M * rand(0.02, 0.1);
      p.x = W / 2 + Math.cos(out) * d;
      p.y = H / 2 + Math.sin(out) * d;
    } else if (from === "edges") {
      const b = f.box ?? { x: W / 2, y: H / 2, w: W / 2, h: H / 2, rot: 0 };
      const along = Math.random() * (b.w + b.h);
      const end = Math.random() < 0.5 ? -1 : 1;
      const [lx, ly] = along < b.w ? [rand(-b.w, b.w), end * b.h] : [end * b.w, rand(-b.h, b.h)];
      out = (along < b.w ? (end * Math.PI) / 2 : end > 0 ? 0 : Math.PI) + rand(-0.6, 0.6);
      // Nowhere to go past the frame: fly in instead.
      if (b.w > W * 0.485 && b.h > H * 0.485) out += Math.PI;
      p.x = b.x + lx * Math.cos(b.rot) - ly * Math.sin(b.rot);
      p.y = b.y + lx * Math.sin(b.rot) + ly * Math.cos(b.rot);
      out += b.rot;
    } else if (from === "bottom" || from === "top") {
      const up = from === "bottom" ? 1 : -1;
      p.y = up > 0 ? H + M * 0.03 : -M * 0.03;
      out = -up * (Math.PI / 2) + rand(-0.55, 0.55);
    }

    let v = M * rand(...m.speed);
    if (kind === "burst") v *= m.burst > 20 ? 0.6 + 0.5 * Math.min(1.5, f.amount) : 1.7;
    else if (m.burst > 20) {
      v = M * rand(0.01, 0.05);
      p.fade = 1 / rand(2, 5);
    }
    if (m.head && kind === "float") {
      // Rising from the top or falling from the bottom would leave at once.
      const head = from === "top" ? 1 : from === "bottom" ? -1 : m.head;
      p.vy = head * v;
      p.vx = rand(-0.2, 0.2) * v;
      // Long enough to cross the whole frame.
      p.fade = Math.min(p.fade, v / (H * 1.5));
      if (st.style === "embers") p.fade = 1 / rand(...m.life);
    } else {
      p.vx = Math.cos(out) * v;
      p.vy = Math.sin(out) * v;
    }
    return p;
  }
}
