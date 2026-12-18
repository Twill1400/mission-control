// What's on screen when, beyond the look: the clips and how they take turns,
// and the title, artist and logo. Belongs to a project, not to a look.
import { indexAt, type SongSection } from "./song-analysis";

export type LoopMode = "loop" | "smooth" | "bounce" | "once";
// starts: the song times it comes on screen, in order. It stays until its end time, if that one has one,
// or until the next clip (or itself again) comes on. ends lines up with starts; null means no end of its own.
export type ClipInfo = { id: string; starts: number[]; ends: (number | null)[]; loop: LoopMode; speed: number }; // speed: 1 = as filmed
export const MIN_SPEED = 0.1;
export const MAX_SPEED = 8;
export type ClipPlan = {
  mode: "times" | "beats" | "sections"; // at each clip's own start time, every few beats, or at each song section
  every: number; // beats, for "beats"
  fade: number; // seconds of cross-fade, 0 = cut
};
export const DEFAULT_PLAN: ClipPlan = { mode: "times", every: 8, fade: 0.5 };

export type Anchor = "tl" | "t" | "tr" | "l" | "c" | "r" | "bl" | "b" | "br";
export const ANCHORS: Anchor[] = ["tl", "t", "tr", "l", "c", "r", "bl", "b", "br"];
export type Titles = {
  on: boolean;
  title: string;
  artist: string;
  font: string;
  color: string;
  size: number; // % of the frame's short side
  pos: Anchor;
  show: "intro" | "ends" | "all"; // the first seconds, the first and last, or throughout
  seconds: number;
  logoOn: boolean;
  logoPos: Anchor;
  logoSize: number; // % of the frame's short side
  logoOpacity: number; // 0–100
};
export const DEFAULT_TITLES: Titles = {
  on: true,
  title: "",
  artist: "",
  font: "space-grotesk",
  color: "#FFFFFF",
  size: 8,
  pos: "t",
  show: "intro",
  seconds: 6,
  logoOn: true,
  logoPos: "tr",
  logoSize: 14,
  logoOpacity: 85,
};

const num = (v: unknown, min: number, max: number, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const pick = <T>(v: unknown, options: readonly T[], d: T): T => (options.includes(v as T) ? (v as T) : d);
const rec = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

export function normalizePlan(raw: unknown): ClipPlan {
  const r = rec(raw);
  return {
    mode: pick(r.mode, ["times", "beats", "sections"] as const, DEFAULT_PLAN.mode),
    every: pick(r.every, [1, 2, 4, 8, 16, 32], DEFAULT_PLAN.every),
    fade: num(r.fade, 0, 3, DEFAULT_PLAN.fade),
  };
}
const MIN_SHOW = 0.1; // seconds: an end closer than this to its start is no end
const time = (t: number) => Math.round(Math.min(36000, Math.max(0, t)) * 100) / 100;
/** Start times kept in order, without repeats, each with its end (or null). */
export function tidyTurns(starts: readonly number[], ends: readonly (number | null | undefined)[] = []): { starts: number[]; ends: (number | null)[] } {
  const seen = new Set<number>();
  const pairs = starts
    .map((t, i) => {
      const from = time(t);
      const e = ends[i];
      const to = typeof e === "number" && Number.isFinite(e) ? time(e) : null;
      return { from, to: to != null && to - from >= MIN_SHOW ? to : null };
    })
    .sort((a, b) => a.from - b.from)
    .filter((p) => !seen.has(p.from) && !!seen.add(p.from))
    .slice(0, 100);
  if (!pairs.length) pairs.push({ from: 0, to: null });
  return { starts: pairs.map((p) => p.from), ends: pairs.map((p) => p.to) };
}
export function normalizeClip(raw: unknown): ClipInfo | null {
  const r = rec(raw);
  if (typeof r.id !== "string" || !/^[a-z0-9]{1,16}$/.test(r.id)) return null;
  const ok = (t: unknown): t is number => typeof t === "number" && Number.isFinite(t);
  const list = Array.isArray(r.starts) ? r.starts : [num(r.start, 0, 36000, 0)];
  const ends = Array.isArray(r.ends) ? r.ends : [];
  const keep = list.flatMap((t, i) => (ok(t) ? [i] : []));
  return {
    id: r.id,
    ...tidyTurns(
      keep.map((i) => list[i] as number),
      keep.map((i) => (ok(ends[i]) ? (ends[i] as number) : null)),
    ),
    loop: pick(r.loop, ["loop", "smooth", "bounce", "once"] as const, "loop"),
    speed: num(r.speed, MIN_SPEED, MAX_SPEED, 1),
  };
}
/** A project's clips. Ones saved before clips could show more than once had the first always start the video. */
export function normalizeClips(raw: unknown): ClipInfo[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.map(normalizeClip).filter((c) => c !== null);
  const older = !raw.some((c) => Array.isArray(rec(c).starts));
  if (older && out.length) {
    const first = out.reduce((a, c) => (c.starts[0] < a.starts[0] ? c : a));
    Object.assign(first, tidyTurns([0, ...first.starts.slice(1)], first.ends));
  }
  return out;
}
export function normalizeTitles(raw: unknown): Titles {
  const r = rec(raw);
  const D = DEFAULT_TITLES;
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 120) : "");
  return {
    on: bool(r.on, D.on),
    title: text(r.title),
    artist: text(r.artist),
    font: typeof r.font === "string" && r.font.length <= 60 ? r.font : D.font,
    color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : D.color,
    size: num(r.size, 3, 18, D.size),
    pos: pick(r.pos, ANCHORS, D.pos),
    show: pick(r.show, ["intro", "ends", "all"] as const, D.show),
    seconds: num(r.seconds, 2, 30, D.seconds),
    logoOn: bool(r.logoOn, D.logoOn),
    logoPos: pick(r.logoPos, ANCHORS, D.logoPos),
    logoSize: num(r.logoSize, 4, 60, D.logoSize),
    logoOpacity: num(r.logoOpacity, 5, 100, D.logoOpacity),
  };
}
export function normalizeSections(raw: unknown): SongSection[] {
  if (!Array.isArray(raw)) return [];
  const out = raw
    .map((x) => ({ t: num(rec(x).t, 0, 36000, 0), level: pick(rec(x).level, ["quiet", "steady", "peak"] as const, "steady") }))
    .slice(0, 200)
    .sort((a, b) => a.t - b.t);
  if (out.length) out[0].t = 0;
  return out;
}

/** One clip's turn on screen: which clip, and when its turn began. */
export type Turn = { i: number; since: number; fresh?: boolean; until?: number | null }; // fresh: the video starts from its beginning; until: its own end
export type Pick = { cur: Turn; prev: Turn | null; mix: number }; // mix: how far cur has faded in over prev

/** Which clip shows at song time t. The same t always gives the same answer, so scrubbing and exporting agree. */
export function pickClip(clips: readonly ClipInfo[], plan: ClipPlan, t: number, beats: readonly number[], sections: readonly SongSection[]): Pick | null {
  const n = clips.length;
  if (!n) return null;
  let turn: (slot: number) => Turn;
  let slot: number;
  if (plan.mode === "times" || n === 1) {
    // Every time any clip comes on, in order. Before the first one, and after a clip's own end, there's no picture.
    const order = clips.flatMap((c, i) => c.starts.map((t, j) => ({ i, t, end: c.ends?.[j] ?? null }))).sort((a, b) => a.t - b.t || a.i - b.i);
    slot = indexAt(order.map((o) => o.t), t);
    if (slot < 0) return null;
    const end = order[slot].end;
    if (end != null && t >= end) return null;
    turn = (s) => ({ i: order[s].i, since: order[s].t, fresh: true, until: order[s].end });
  } else if (plan.mode === "sections") {
    const times = sections.length ? sections.map((s) => s.t) : [0];
    slot = Math.max(0, indexAt(times, t));
    turn = (s) => ({ i: s % n, since: times[s] });
  } else if (beats.length) {
    slot = Math.floor(Math.max(0, indexAt(beats, t)) / plan.every);
    turn = (s) => ({ i: s % n, since: s ? beats[s * plan.every] : 0 });
  } else {
    const len = plan.every * 0.5; // no beat found: as if it were 120 BPM
    slot = Math.floor(t / len);
    turn = (s) => ({ i: s % n, since: s * len });
  }
  const cur = turn(slot);
  const prev = slot > 0 ? turn(slot - 1) : null;
  // The same clip again starts over with a cut: one video can't be in two places at once.
  // A clip that ended before this one came on has nothing to fade from.
  if (!prev || prev.i === cur.i || plan.fade <= 0 || (prev.until != null && prev.until <= cur.since)) return { cur, prev: null, mix: 1 };
  const mix = Math.min(1, (t - cur.since) / plan.fade);
  return { cur, prev: mix < 1 ? prev : null, mix };
}

/** Where a video should be in its own time at song time t. */
export function clipTime(clip: ClipInfo, turn: Turn, t: number, dur: number): number {
  const speed = clip.speed || 1;
  if (clip.loop === "once") return Math.min(Math.max(0, dur - 0.05), Math.max(0, t - turn.since) * speed);
  // At set times a clip starts from its beginning; when clips keep swapping they carry on instead.
  const pos = turn.fresh ? Math.max(0, t - turn.since) : t;
  return (pos * speed) % dur;
}

/** 0–1 visibility of the title at time t, within the part of the song being shown. */
export function titleAlpha(s: Titles, t: number, from: number, to: number): number {
  if (s.show === "all") return 1;
  const FADE = 0.6;
  const window = (a: number, b: number) => Math.max(0, Math.min(1, (t - a) / FADE, (b - t) / FADE));
  const intro = window(from, from + s.seconds);
  return s.show === "ends" ? Math.max(intro, window(Math.max(from, to - s.seconds), to + FADE)) : intro;
}
