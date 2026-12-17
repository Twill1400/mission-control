// T3 presets: the built-in looks, saving your own to this browser,
// and exporting / importing them as .json files. Anything loaded from storage
// or a file goes through normalizeSettings, so a bad value can't break the page.
import { EFFECTS, SOURCES, type EffectId, type EffectSetting, type Settings } from "./engine";
import { DEFAULT_LYRIC_STYLE, normalizeLyricStyle, type LyricStyle } from "./lyric-style";
import { noteListChange, type LocalStore } from "./library-sync";
import type { LibraryKind } from "./library-types";
import { DEFAULT_PARTICLES, normalizeParticles, withStyle, type ParticleSettings } from "./particles";
import { DEFAULT_SPEC, normalizeSpec, withMode, type SpectrumSettings } from "./spectrum";

export type Preset = { name: string; settings: Settings };
export type BuiltIn = Preset & { description: string };

export const DEFAULTS: Settings = {
  master: 100,
  sensitivity: 60,
  snap: 70,
  release: 280,
  bounce: 35,
  follow: 0,
  effects: {
    zoom: { amount: 70, source: "kick" },
    breathe: { amount: 35, source: "volume" },
    tilt: { amount: 40, source: "snare" },
    shake: { amount: 0, source: "kick" },
    flash: { amount: 35, source: "snare" },
    particles: { amount: 60, source: "kick" },
    glow: { amount: 40, source: "kick" },
    rgb: { amount: 30, source: "snare" },
    glitch: { amount: 0, source: "hats" },
    blur: { amount: 35, source: "kick" },
  },
  vignette: 60,
  grain: 15,
  whole: true,
  layout: "card",
  cardShape: "frame",
  cardSize: 62,
  cardRadius: 6,
  bgBlur: 60,
  bgDim: 35,
  bgDrift: 50,
  md: false,
  mdPreset: "Flexi, martin + geiss - dedicated to the sherwin maxawow",
  mdOpacity: 85,
  mdCycle: 0,
  mdBlend: 2.5,
  spec: DEFAULT_SPEC,
  parts: DEFAULT_PARTICLES,
  bg: "#0E0F12",
  accent: "#FF6A3D",
  showLyrics: true,
  lyricPos: "bottom",
  lyricSize: 5.5,
  lyricStyle: DEFAULT_LYRIC_STYLE,
};

type Overrides = Partial<Omit<Settings, "effects" | "spec" | "parts">> & {
  effects?: Partial<Record<EffectId, EffectSetting>>;
  spec?: Partial<SpectrumSettings>;
  parts?: Partial<ParticleSettings>;
};

function make(o: Overrides): Settings {
  const { spec, parts, ...rest } = o;
  const base = spec?.mode ? withMode(DEFAULT_SPEC, spec.mode) : DEFAULT_SPEC;
  return {
    ...DEFAULTS,
    ...rest,
    effects: { ...DEFAULTS.effects, ...o.effects },
    spec: { ...base, color1: rest.accent ?? base.color1, ...spec },
    parts: { ...withStyle(DEFAULT_PARTICLES, parts?.style ?? "sparks"), ...parts },
  };
}

const off = (source: EffectSetting["source"] = "kick"): EffectSetting => ({ amount: 0, source });

export const BUILT_INS: BuiltIn[] = [
  { name: "Default", description: "Balanced punch with a card on blur", settings: DEFAULTS },
  {
    name: "Hard Hitting",
    description: "Big, fast punches on every kick",
    settings: make({
      master: 120,
      snap: 95,
      release: 160,
      bounce: 45,
      effects: {
        zoom: { amount: 90, source: "kick" },
        breathe: { amount: 20, source: "volume" },
        tilt: { amount: 55, source: "kick" },
        shake: { amount: 35, source: "kick" },
        flash: { amount: 50, source: "kick" },
        particles: { amount: 80, source: "kick" },
        glow: { amount: 55, source: "kick" },
        rgb: { amount: 45, source: "kick" },
        glitch: off("hats"),
        blur: { amount: 55, source: "kick" },
      },
      parts: { shapes: ["streak", "glow"], speed: 130, pop: 70 },
      vignette: 70,
      grain: 10,
      cardSize: 66,
      bgDim: 45,
    }),
  },
  {
    name: "Chill",
    description: "Slow, floaty motion that follows the volume",
    settings: make({
      master: 80,
      sensitivity: 50,
      snap: 35,
      release: 600,
      bounce: 15,
      effects: {
        zoom: { amount: 35, source: "kick" },
        breathe: { amount: 60, source: "volume" },
        tilt: { amount: 15, source: "snare" },
        shake: off(),
        flash: { amount: 10, source: "snare" },
        particles: { amount: 55, source: "kick" },
        glow: { amount: 45, source: "volume" },
        rgb: off("snare"),
        glitch: off("hats"),
        blur: { amount: 15, source: "kick" },
      },
      parts: { style: "bokeh" },
      grain: 20,
      bgBlur: 80,
      bgDim: 25,
      bgDrift: 80,
      spec: { mode: "mirror" },
      accent: "#7FD1FF",
    }),
  },
  {
    name: "Glitch",
    description: "Digital tears on the hi-hats, colour splits on the snare",
    settings: make({
      master: 110,
      snap: 90,
      release: 200,
      bounce: 30,
      effects: {
        zoom: { amount: 50, source: "kick" },
        breathe: { amount: 20, source: "volume" },
        tilt: { amount: 30, source: "snare" },
        shake: { amount: 20, source: "snare" },
        flash: { amount: 30, source: "hats" },
        particles: { amount: 40, source: "hats" },
        glow: { amount: 30, source: "kick" },
        rgb: { amount: 80, source: "snare" },
        glitch: { amount: 75, source: "hats" },
        blur: { amount: 30, source: "kick" },
      },
      parts: { shapes: ["square", "streak"], spin: 0, twinkle: 60 },
      grain: 35,
      layout: "fill",
      spec: { on: false },
      accent: "#39FF88",
    }),
  },
  {
    name: "Club",
    description: "Strobe flashes, sparks and a ring of bars",
    settings: make({
      master: 115,
      snap: 85,
      release: 220,
      bounce: 50,
      effects: {
        zoom: { amount: 70, source: "kick" },
        breathe: { amount: 25, source: "volume" },
        tilt: { amount: 35, source: "snare" },
        shake: { amount: 25, source: "kick" },
        flash: { amount: 70, source: "kick" },
        particles: { amount: 90, source: "kick" },
        glow: { amount: 70, source: "kick" },
        rgb: { amount: 35, source: "snare" },
        glitch: off("hats"),
        blur: { amount: 40, source: "kick" },
      },
      parts: { shapes: ["glow", "sparkle", "streak"], twinkle: 60, pop: 60 },
      cardSize: 52,
      cardRadius: 50,
      spec: { mode: "circle", glow: 45, beatScale: 25 },
      accent: "#FF3DCB",
    }),
  },
  {
    name: "MilkDrop Trip",
    description: "Classic MilkDrop visuals behind your art, changing every 20 s",
    settings: make({
      md: true,
      mdOpacity: 100,
      mdCycle: 20,
      mdBlend: 4,
      bgDim: 20,
      cardSize: 55,
      cardRadius: 4,
      effects: {
        zoom: { amount: 60, source: "kick" },
        breathe: { amount: 30, source: "volume" },
        tilt: { amount: 25, source: "snare" },
        shake: off(),
        flash: { amount: 15, source: "snare" },
        particles: off(),
        glow: { amount: 45, source: "kick" },
        rgb: { amount: 20, source: "snare" },
        glitch: off("hats"),
        blur: { amount: 25, source: "kick" },
      },
      spec: { on: false },
      accent: "#B07CFF",
    }),
  },
  {
    name: "Minimal",
    description: "Just a clean zoom and a gentle breathe",
    settings: make({
      master: 80,
      snap: 60,
      release: 320,
      bounce: 10,
      effects: {
        zoom: { amount: 40, source: "kick" },
        breathe: { amount: 25, source: "volume" },
        tilt: off("snare"),
        shake: off(),
        flash: off("snare"),
        particles: off(),
        glow: off(),
        rgb: off("snare"),
        glitch: off("hats"),
        blur: off(),
      },
      vignette: 40,
      grain: 0,
      cardRadius: 3,
      bgDim: 50,
      spec: { on: false },
    }),
  },
  {
    name: "Lo-fi",
    description: "Warm grain, soft glow, lazy movement",
    settings: make({
      master: 85,
      snap: 30,
      release: 700,
      bounce: 20,
      effects: {
        zoom: { amount: 25, source: "kick" },
        breathe: { amount: 50, source: "volume" },
        tilt: { amount: 10, source: "snare" },
        shake: off(),
        flash: off("snare"),
        particles: { amount: 50, source: "kick" },
        glow: { amount: 25, source: "volume" },
        rgb: { amount: 15, source: "volume" },
        glitch: off("hats"),
        blur: off(),
      },
      parts: { style: "dust" },
      vignette: 80,
      grain: 60,
      bgDim: 45,
      spec: { mode: "bars", colorMode: "solid" },
      accent: "#FFC46B",
    }),
  },
  {
    name: "Snowfall",
    description: "Snowflakes that gust on the kick, in your picture's colours",
    settings: make({
      master: 90,
      snap: 50,
      release: 450,
      bounce: 20,
      effects: {
        zoom: { amount: 35, source: "kick" },
        breathe: { amount: 40, source: "volume" },
        tilt: { amount: 12, source: "snare" },
        shake: off(),
        flash: off("snare"),
        particles: { amount: 80, source: "kick" },
        glow: { amount: 40, source: "volume" },
        rgb: off("snare"),
        glitch: off("hats"),
        blur: off(),
      },
      parts: { style: "snow", color: "picture" },
      bgDim: 40,
      spec: { mode: "mirror", colorMode: "solid" },
      accent: "#CFE6FF",
    }),
  },
];

// ---- validation ----

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;
const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

/** Turns anything (stored JSON, an imported file) into valid settings, keeping defaults for what's missing. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fx = (r.effects && typeof r.effects === "object" ? r.effects : {}) as Record<string, unknown>;
  const D = DEFAULTS;
  const effects = {} as Settings["effects"];
  for (const id of EFFECTS) {
    const e = (fx[id] && typeof fx[id] === "object" ? fx[id] : {}) as Record<string, unknown>;
    effects[id] = { amount: num(e.amount, 0, 100, D.effects[id].amount), source: pick(e.source, SOURCES, D.effects[id].source) };
  }
  return {
    master: num(r.master, 0, 150, D.master),
    sensitivity: num(r.sensitivity, 0, 100, D.sensitivity),
    snap: num(r.snap, 0, 100, D.snap),
    release: num(r.release, 60, 1000, D.release),
    bounce: num(r.bounce, 0, 100, D.bounce),
    follow: num(r.follow, 0, 100, D.follow),
    effects,
    vignette: num(r.vignette, 0, 100, D.vignette),
    grain: num(r.grain, 0, 100, D.grain),
    whole: typeof r.whole === "boolean" ? r.whole : D.whole,
    layout: pick(r.layout, ["fill", "card"] as const, D.layout),
    cardShape: pick(r.cardShape, ["frame", "square", "image"] as const, D.cardShape),
    cardSize: num(r.cardSize, 30, 100, D.cardSize),
    cardRadius: num(r.cardRadius, 0, 50, D.cardRadius),
    bgBlur: num(r.bgBlur, 0, 100, D.bgBlur),
    bgDim: num(r.bgDim, 0, 90, D.bgDim),
    bgDrift: num(r.bgDrift, 0, 100, D.bgDrift),
    md: bool(r.md, D.md),
    mdPreset: typeof r.mdPreset === "string" && r.mdPreset.length <= 200 ? r.mdPreset : D.mdPreset,
    mdOpacity: num(r.mdOpacity, 0, 100, D.mdOpacity),
    mdCycle: num(r.mdCycle, 0, 120, D.mdCycle),
    mdBlend: num(r.mdBlend, 0, 10, D.mdBlend),
    spec: normalizeSpec(r.spec, { spectrum: r.spectrum, dbColors: r.dbColors, accent: color(r.accent, D.accent) }),
    parts: normalizeParticles(r.parts),
    bg: color(r.bg, D.bg),
    accent: color(r.accent, D.accent),
    showLyrics: bool(r.showLyrics, D.showLyrics),
    lyricPos: pick(r.lyricPos, ["top", "middle", "bottom"] as const, D.lyricPos),
    lyricSize: num(r.lyricSize, 3, 10, D.lyricSize),
    lyricStyle: normalizeLyricStyle(r.lyricStyle),
  };
}

export function sameSettings(a: Settings, b: Settings) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---- storage (this browser; looks and styles are also backed up, see library-sync.ts) ----

const LAST_KEY = "beatPulse.settings.v1";
const USER_KEY = "beatPulse.presets.v1";
const MAX_USER = 500;

function read(key: string): unknown {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: settings just won't persist.
  }
}

export function loadLast(): { settings: Settings; presetName: string } {
  const r = read(LAST_KEY) as { settings?: unknown; presetName?: unknown } | null;
  return {
    settings: r?.settings ? normalizeSettings(r.settings) : DEFAULTS,
    presetName: typeof r?.presetName === "string" ? r.presetName.slice(0, 60) : "Default",
  };
}
export const saveLast = (settings: Settings, presetName: string) => write(LAST_KEY, { settings, presetName });

export function cleanName(name: unknown) {
  return typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
}

export function loadUserPresets(): Preset[] {
  const r = read(USER_KEY);
  if (!Array.isArray(r)) return [];
  return r
    .map((p) => ({ name: cleanName((p as Preset)?.name), settings: normalizeSettings((p as Preset)?.settings) }))
    .filter((p) => p.name)
    .slice(0, MAX_USER);
}
export function saveUserPresets(list: Preset[]) {
  noteListChange("looks", byName(loadUserPresets(), "settings"), byName(list, "settings"));
  write(USER_KEY, list.slice(0, MAX_USER));
}

/** A list of named things as {name: value}, the shape the backup uses. */
function byName<K extends string, T extends { name: string } & Record<K, unknown>>(list: T[], key: K): Record<string, unknown> {
  return Object.fromEntries(list.map((p) => [p.name, p[key]]));
}

// ---- files ----

export function presetToJson(p: Preset) {
  return JSON.stringify({ app: "beat-pulse", version: 1, name: p.name, settings: p.settings }, null, 2);
}

/** Reads an exported preset file. Throws a readable message on a bad file. */
export function presetFromJson(text: string, fallbackName: string): Preset {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file isn't a T3 preset.");
  }
  const r = raw as { app?: unknown; name?: unknown; settings?: unknown };
  if (!r || typeof r !== "object" || !r.settings) throw new Error("That file isn't a T3 preset.");
  return { name: cleanName(r.name) || cleanName(fallbackName) || "Imported", settings: normalizeSettings(r.settings) };
}

// ---- spectrum styles (just the spectrum, kept apart from whole looks) ----

export type SpecPreset = { name: string; spec: SpectrumSettings };
const SPEC_KEY = "beatPulse.spectrumPresets.v1";

export function loadSpecPresets(): SpecPreset[] {
  const r = read(SPEC_KEY);
  if (!Array.isArray(r)) return [];
  return r
    .map((p) => ({ name: cleanName((p as SpecPreset)?.name), spec: normalizeSpec((p as SpecPreset)?.spec) }))
    .filter((p) => p.name)
    .slice(0, MAX_USER);
}
export function saveSpecPresets(list: SpecPreset[]) {
  noteListChange("spectrum", byName(loadSpecPresets(), "spec"), byName(list, "spec"));
  write(SPEC_KEY, list.slice(0, MAX_USER));
}

// ---- text styles (just the lyric look) ----

export type TextPreset = { name: string; style: LyricStyle };
const TEXT_KEY = "beatPulse.textStyles.v1";

export function loadTextPresets(): TextPreset[] {
  const r = read(TEXT_KEY);
  if (!Array.isArray(r)) return [];
  return r
    .map((p) => ({ name: cleanName((p as TextPreset)?.name), style: normalizeLyricStyle((p as TextPreset)?.style) }))
    .filter((p) => p.name)
    .slice(0, MAX_USER);
}
export function saveTextPresets(list: TextPreset[]) {
  noteListChange("text", byName(loadTextPresets(), "style"), byName(list, "style"));
  write(TEXT_KEY, list.slice(0, MAX_USER));
}

/** Direct access for the backup: replacing here isn't itself a change to back up. */
export const LOCAL_LIBRARY: Record<LibraryKind, LocalStore> = {
  looks: {
    read: () => byName(loadUserPresets(), "settings"),
    replace: (m) => write(USER_KEY, Object.entries(m).map(([name, settings]) => ({ name, settings }))),
  },
  spectrum: {
    read: () => byName(loadSpecPresets(), "spec"),
    replace: (m) => write(SPEC_KEY, Object.entries(m).map(([name, spec]) => ({ name, spec }))),
  },
  text: {
    read: () => byName(loadTextPresets(), "style"),
    replace: (m) => write(TEXT_KEY, Object.entries(m).map(([name, style]) => ({ name, style }))),
  },
};

/** "Name", "Name copy", "Name copy 2"… whichever is free. */
export function copyName(name: string, taken: (n: string) => boolean) {
  const base = cleanName(`${name.replace(/ copy( \d+)?$/, "")} copy`).slice(0, 34);
  let n = base;
  for (let i = 2; taken(n); i++) n = `${base} ${i}`;
  return n;
}
