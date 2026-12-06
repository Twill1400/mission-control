// How the lyric captions look: font, colour, outline, shadow, box, layout and
// how each line comes in. Pure data, so it can be saved, exported and checked.

export type TextCase = "none" | "upper" | "lower" | "title";
export type BoxKind = "none" | "box" | "rows" | "band";
export type TextAlign = "left" | "center" | "right";
export type LyricAnim = "none" | "fade" | "pop" | "rise" | "slide" | "words" | "type";

export type LyricStyle = {
  font: string; // id from LYRIC_FONTS, or "user:<id>" for an uploaded font
  weight: number; // 100–900
  italic: boolean;
  textCase: TextCase;
  color: string;
  gradient: boolean; // top-to-bottom fade from color to color2
  color2: string;
  opacity: number; // 0–100
  strokeWidth: number; // outline, % of the font size
  strokeColor: string;
  shadowColor: string;
  shadowBlur: number; // % of the font size; with no offset this reads as a glow
  shadowX: number; // % of the font size
  shadowY: number;
  shadowOpacity: number; // 0–100
  box: BoxKind; // none; one box round the line; a box per row; a band across the frame
  boxColor: string;
  boxOpacity: number; // 0–100
  boxPadding: number; // % of the font size
  boxRadius: number; // % of the font size
  align: TextAlign;
  letterSpacing: number; // hundredths of an em
  lineHeight: number; // % of the font size
  maxWidth: number; // % of the frame width
  offsetX: number; // % of the frame width
  offsetY: number; // % of the frame height
  anim: LyricAnim;
  animTime: number; // ms
  karaoke: boolean; // words light up as the line goes by
  karaokeColor: string;
};

export type FontKind = "sans" | "display" | "serif" | "script" | "mono";
export type LyricFont = {
  id: string;
  label: string;
  kind: FontKind;
  weights: number[]; // weights the font really has; others are rounded to the nearest
  /** CSS variable set by next/font on the Beat Pulse layout, or a plain CSS family list for fonts on this computer. */
  cssVar?: string;
  family?: string;
};

const ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const range = (a: number, b: number) => ALL.filter((w) => w >= a && w <= b);

export const LYRIC_FONTS: LyricFont[] = [
  { id: "space-grotesk", label: "Space Grotesk", kind: "sans", weights: range(300, 700), cssVar: "--font-bp-display" },
  { id: "inter", label: "Inter", kind: "sans", weights: ALL, cssVar: "--font-bp-body" },
  { id: "montserrat", label: "Montserrat", kind: "sans", weights: ALL, cssVar: "--bp-font-montserrat" },
  { id: "poppins", label: "Poppins", kind: "sans", weights: [400, 600, 800], cssVar: "--bp-font-poppins" },
  { id: "syne", label: "Syne", kind: "sans", weights: range(400, 800), cssVar: "--bp-font-syne" },
  { id: "oswald", label: "Oswald", kind: "display", weights: range(200, 700), cssVar: "--bp-font-oswald" },
  { id: "bebas-neue", label: "Bebas Neue", kind: "display", weights: [400], cssVar: "--bp-font-bebas" },
  { id: "anton", label: "Anton", kind: "display", weights: [400], cssVar: "--bp-font-anton" },
  { id: "archivo-black", label: "Archivo Black", kind: "display", weights: [400], cssVar: "--bp-font-archivo-black" },
  { id: "righteous", label: "Righteous", kind: "display", weights: [400], cssVar: "--bp-font-righteous" },
  { id: "bangers", label: "Bangers", kind: "display", weights: [400], cssVar: "--bp-font-bangers" },
  { id: "playfair", label: "Playfair Display", kind: "serif", weights: range(400, 900), cssVar: "--bp-font-playfair" },
  { id: "dm-serif", label: "DM Serif Display", kind: "serif", weights: [400], cssVar: "--bp-font-dm-serif" },
  { id: "caveat", label: "Caveat", kind: "script", weights: range(400, 700), cssVar: "--bp-font-caveat" },
  { id: "pacifico", label: "Pacifico", kind: "script", weights: [400], cssVar: "--bp-font-pacifico" },
  { id: "permanent-marker", label: "Permanent Marker", kind: "script", weights: [400], cssVar: "--bp-font-marker" },
  { id: "roboto-mono", label: "Roboto Mono", kind: "mono", weights: range(100, 700), cssVar: "--bp-font-roboto-mono" },
  // Fonts that come with macOS (other systems fall back to a similar one).
  { id: "helvetica", label: "Helvetica Neue", kind: "sans", weights: [300, 400, 500, 700], family: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
  { id: "avenir", label: "Avenir Next", kind: "sans", weights: [400, 500, 600, 700, 800], family: '"Avenir Next", Avenir, "Segoe UI", sans-serif' },
  { id: "futura", label: "Futura", kind: "sans", weights: [400, 500, 700], family: 'Futura, "Century Gothic", sans-serif' },
  { id: "impact", label: "Impact", kind: "display", weights: [400], family: 'Impact, "Haettenschweiler", "Arial Narrow Bold", sans-serif' },
  { id: "georgia", label: "Georgia", kind: "serif", weights: [400, 700], family: "Georgia, serif" },
  { id: "times", label: "Times New Roman", kind: "serif", weights: [400, 700], family: '"Times New Roman", Times, serif' },
  { id: "courier", label: "Courier New", kind: "mono", weights: [400, 700], family: '"Courier New", Courier, monospace' },
];

export const FONT_KIND_LABEL: Record<FontKind, string> = {
  sans: "Sans serif",
  display: "Display",
  serif: "Serif",
  script: "Handwritten",
  mono: "Monospace",
};

export const USER_FONT_PREFIX = "user:";
export const isUserFont = (id: string) => id.startsWith(USER_FONT_PREFIX);
export const userFontFamily = (id: string) => `bp-user-${id.slice(USER_FONT_PREFIX.length)}`;

/** The weight to ask for: the nearest one the font really has. */
export function nearestWeight(font: LyricFont | undefined, w: number) {
  const ws = font?.weights ?? ALL;
  return ws.reduce((best, x) => (Math.abs(x - w) < Math.abs(best - w) ? x : best), ws[0]);
}

export const DEFAULT_LYRIC_STYLE: LyricStyle = {
  font: "space-grotesk",
  weight: 700,
  italic: false,
  textCase: "none",
  color: "#FFFFFF",
  gradient: false,
  color2: "#FFC46B",
  opacity: 100,
  strokeWidth: 0,
  strokeColor: "#000000",
  shadowColor: "#000000",
  shadowBlur: 0,
  shadowX: 0,
  shadowY: 0,
  shadowOpacity: 70,
  box: "box",
  boxColor: "#000000",
  boxOpacity: 62,
  boxPadding: 55,
  boxRadius: 35,
  align: "center",
  letterSpacing: 0,
  lineHeight: 122,
  maxWidth: 82,
  offsetX: 0,
  offsetY: 0,
  anim: "fade",
  animTime: 150,
  karaoke: false,
  karaokeColor: "#FFD23F",
};

export const LYRIC_LIMITS = {
  weight: [100, 900],
  opacity: [0, 100],
  strokeWidth: [0, 25],
  shadowBlur: [0, 100],
  shadowX: [-40, 40],
  shadowY: [-40, 40],
  shadowOpacity: [0, 100],
  boxOpacity: [0, 100],
  boxPadding: [0, 150],
  boxRadius: [0, 100],
  letterSpacing: [-10, 50],
  lineHeight: [80, 200],
  maxWidth: [30, 100],
  offsetX: [-40, 40],
  offsetY: [-40, 40],
  animTime: [0, 3000],
} as const satisfies Partial<Record<keyof LyricStyle, readonly [number, number]>>;

export type TextStyle = { name: string; description: string; style: LyricStyle };
const s = (o: Partial<LyricStyle>): LyricStyle => ({ ...DEFAULT_LYRIC_STYLE, ...o });

export const TEXT_STYLES: TextStyle[] = [
  { name: "Clean box", description: "White on a dark box", style: DEFAULT_LYRIC_STYLE },
  {
    name: "Bold outline",
    description: "Heavy caps with a black outline, no box",
    style: s({ font: "anton", weight: 400, textCase: "upper", box: "none", strokeWidth: 9, letterSpacing: 2, anim: "pop", animTime: 220 }),
  },
  {
    name: "Neon",
    description: "Glowing pink-blue, no box",
    style: s({ font: "righteous", weight: 400, color: "#FFFFFF", box: "none", shadowColor: "#FF3DCB", shadowBlur: 45, shadowOpacity: 100, strokeWidth: 2, strokeColor: "#FF3DCB", anim: "fade", animTime: 300 }),
  },
  {
    name: "Subtitle",
    description: "Small, plain, a box per row",
    style: s({ font: "inter", weight: 500, box: "rows", boxOpacity: 75, boxPadding: 30, boxRadius: 12, lineHeight: 135, anim: "none" }),
  },
  {
    name: "Big caps",
    description: "Tall condensed caps with a soft shadow",
    style: s({ font: "bebas-neue", weight: 400, textCase: "upper", box: "none", letterSpacing: 4, lineHeight: 100, shadowBlur: 20, shadowY: 6, shadowOpacity: 80, anim: "rise", animTime: 260 }),
  },
  {
    name: "Karaoke",
    description: "Words light up in yellow as the line plays",
    style: s({ font: "montserrat", weight: 800, box: "none", strokeWidth: 6, karaoke: true, karaokeColor: "#FFD23F", color: "#FFFFFF", anim: "fade" }),
  },
  {
    name: "Sunset",
    description: "Warm gradient letters",
    style: s({ font: "poppins", weight: 800, gradient: true, color: "#FFE29A", color2: "#FF5E62", box: "none", shadowBlur: 18, shadowY: 4, shadowOpacity: 60, anim: "words", animTime: 900 }),
  },
  {
    name: "Handwritten",
    description: "Marker style, slightly loose",
    style: s({ font: "permanent-marker", weight: 400, box: "none", shadowBlur: 10, shadowY: 4, shadowOpacity: 70, letterSpacing: 1, anim: "type", animTime: 1000 }),
  },
  {
    name: "Elegant",
    description: "Italic serif, no box",
    style: s({ font: "playfair", weight: 600, italic: true, box: "none", shadowBlur: 24, shadowOpacity: 70, anim: "fade", animTime: 500 }),
  },
  {
    name: "News band",
    description: "Left-aligned on a band across the frame",
    style: s({ font: "oswald", weight: 600, textCase: "upper", box: "band", boxColor: "#E5484D", boxOpacity: 92, boxPadding: 40, align: "left", letterSpacing: 2, anim: "slide", animTime: 260 }),
  },
  {
    name: "Comic",
    description: "Cartoon letters with a thick outline",
    style: s({ font: "bangers", weight: 400, color: "#FFE600", strokeWidth: 12, letterSpacing: 4, box: "none", shadowY: 8, shadowBlur: 0, shadowOpacity: 100, anim: "pop", animTime: 250 }),
  },
  {
    name: "Typewriter",
    description: "Mono, typed out letter by letter",
    style: s({ font: "courier", weight: 700, box: "box", boxColor: "#F3EDE0", boxOpacity: 92, color: "#1A1A1A", boxRadius: 6, anim: "type", animTime: 1200 }),
  },
];

// ---- validation ----

const num = (v: unknown, [min, max]: readonly [number, number], fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

export function normalizeLyricStyle(raw: unknown): LyricStyle {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const D = DEFAULT_LYRIC_STYLE;
  const L = LYRIC_LIMITS;
  const font =
    typeof r.font === "string" && (LYRIC_FONTS.some((f) => f.id === r.font) || /^user:[a-z0-9-]{1,40}$/.test(r.font))
      ? r.font
      : D.font;
  return {
    font,
    weight: Math.round(num(r.weight, L.weight, D.weight) / 100) * 100,
    italic: bool(r.italic, D.italic),
    textCase: pick(r.textCase, ["none", "upper", "lower", "title"] as const, D.textCase),
    color: color(r.color, D.color),
    gradient: bool(r.gradient, D.gradient),
    color2: color(r.color2, D.color2),
    opacity: num(r.opacity, L.opacity, D.opacity),
    strokeWidth: num(r.strokeWidth, L.strokeWidth, D.strokeWidth),
    strokeColor: color(r.strokeColor, D.strokeColor),
    shadowColor: color(r.shadowColor, D.shadowColor),
    shadowBlur: num(r.shadowBlur, L.shadowBlur, D.shadowBlur),
    shadowX: num(r.shadowX, L.shadowX, D.shadowX),
    shadowY: num(r.shadowY, L.shadowY, D.shadowY),
    shadowOpacity: num(r.shadowOpacity, L.shadowOpacity, D.shadowOpacity),
    box: pick(r.box, ["none", "box", "rows", "band"] as const, D.box),
    boxColor: color(r.boxColor, D.boxColor),
    boxOpacity: num(r.boxOpacity, L.boxOpacity, D.boxOpacity),
    boxPadding: num(r.boxPadding, L.boxPadding, D.boxPadding),
    boxRadius: num(r.boxRadius, L.boxRadius, D.boxRadius),
    align: pick(r.align, ["left", "center", "right"] as const, D.align),
    letterSpacing: num(r.letterSpacing, L.letterSpacing, D.letterSpacing),
    lineHeight: num(r.lineHeight, L.lineHeight, D.lineHeight),
    maxWidth: num(r.maxWidth, L.maxWidth, D.maxWidth),
    offsetX: num(r.offsetX, L.offsetX, D.offsetX),
    offsetY: num(r.offsetY, L.offsetY, D.offsetY),
    anim: pick(r.anim, ["none", "fade", "pop", "rise", "slide", "words", "type"] as const, D.anim),
    animTime: num(r.animTime, L.animTime, D.animTime),
    karaoke: bool(r.karaoke, D.karaoke),
    karaokeColor: color(r.karaokeColor, D.karaokeColor),
  };
}

export const sameLyricStyle = (a: LyricStyle, b: LyricStyle) => JSON.stringify(a) === JSON.stringify(b);

export function applyCase(text: string, c: TextCase) {
  if (c === "upper") return text.toUpperCase();
  if (c === "lower") return text.toLowerCase();
  if (c === "title") return text.toLowerCase().replace(/(^|\s|["'(])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  return text;
}

/** "#rrggbb" + 0–100 opacity → rgba(). */
export function rgba(hex: string, opacity: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, opacity / 100))})`;
}
