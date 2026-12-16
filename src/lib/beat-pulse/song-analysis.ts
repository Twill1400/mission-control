// Listens to the whole song once, up front: the beat grid, a waveform for the
// timeline, and how intense each part is (quiet, steady or peak). Everything is
// worked out from the samples alone, so the preview and the export agree.

export type Level = "quiet" | "steady" | "peak";
export const LEVELS: Level[] = ["quiet", "steady", "peak"];
export type SongSection = { t: number; level: Level };
export type SongAnalysis = {
  duration: number;
  bpm: number; // 0 when no steady beat was found
  beats: number[]; // seconds
  wave: Float32Array; // 0–1 peaks, evenly spread over the song
  sections: SongSection[]; // in order, the first at 0
};

const RATE = 100; // analysis frames per second
const WAVE_POINTS = 1200;
const MIN_SECTION = 6; // seconds

export function analyseSong(buf: AudioBuffer): SongAnalysis {
  const sr = buf.sampleRate;
  const a = buf.getChannelData(0);
  const b = buf.numberOfChannels > 1 ? buf.getChannelData(1) : a;
  const hop = sr / RATE;
  const n = Math.max(1, Math.floor(buf.length / hop));
  const low = new Float32Array(n); // kick and bass energy
  const all = new Float32Array(n);
  const wave = new Float32Array(WAVE_POINTS);
  const k = 1 - Math.exp((-2 * Math.PI * 150) / sr);
  let lp = 0;
  let lp2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const s = (a[i] + b[i]) / 2;
    lp += k * (s - lp);
    lp2 += k * (lp - lp2);
    const f = Math.min(n - 1, (i / hop) | 0);
    low[f] += lp2 * lp2;
    all[f] += s * s;
    const w = Math.min(WAVE_POINTS - 1, ((i / buf.length) * WAVE_POINTS) | 0);
    const v = Math.abs(s);
    if (v > wave[w]) wave[w] = v;
  }
  const top = wave.reduce((m, v) => Math.max(m, v), 0.001);
  for (let i = 0; i < WAVE_POINTS; i++) wave[i] /= top;
  for (let i = 0; i < n; i++) {
    low[i] = Math.sqrt(low[i] / hop);
    all[i] = Math.sqrt(all[i] / hop);
  }
  const { bpm, beats } = findBeats(low, all);
  return { duration: buf.duration, bpm, beats, wave, sections: findSections(all, low, beats, buf.duration) };
}

/** Tempo from how the onsets repeat, then the beat times that best fit it (Ellis' dynamic programming tracker). */
function findBeats(low: Float32Array, all: Float32Array): { bpm: number; beats: number[] } {
  const n = low.length;
  const none = { bpm: 0, beats: [] };
  if (n < RATE * 4) return none;
  // Onset strength: how much louder (in log terms) each moment is than the one before.
  const on = new Float32Array(n);
  let mean = 0;
  const flux = (e: Float32Array, i: number) => Math.max(0, Math.log(1e-3 + e[i]) - Math.log(1e-3 + e[i - 1]));
  for (let i = 1; i < n; i++) {
    on[i] = flux(low, i) + 0.5 * flux(all, i);
    mean += on[i] / n;
  }
  let sd = 0;
  for (let i = 0; i < n; i++) sd += ((on[i] - mean) * (on[i] - mean)) / n;
  sd = Math.sqrt(sd);
  if (sd < 1e-4) return none;
  const sm = new Float32Array(n);
  for (let i = 2; i < n - 2; i++) {
    sm[i] = ((on[i - 2] + on[i + 2]) * 0.25 + (on[i - 1] + on[i + 1]) * 0.7 + on[i] - mean) / sd;
  }
  const corr = (lag: number) => {
    let s = 0;
    for (let i = lag; i < n; i++) s += sm[i] * sm[i - lag];
    return s / (n - lag);
  };
  let best = 0;
  let period = 0;
  for (let lag = Math.round((RATE * 60) / 190); lag <= Math.round((RATE * 60) / 60); lag++) {
    // Favour everyday tempos, so 120 isn't heard as 60.
    const lean = Math.exp(-0.5 * (Math.log2((RATE * 60) / lag / 120) / 0.9) ** 2);
    const s = (corr(lag) + 0.5 * corr(lag * 2)) * lean;
    if (s > best) {
      best = s;
      period = lag;
    }
  }
  if (!period || best < 0.05) return none;
  const score = new Float32Array(n);
  const from = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = Math.max(0, i - Math.round(period * 1.8)); j <= i - Math.round(period * 0.55); j++) {
      const s = score[j] - 12 * Math.log((i - j) / period) ** 2;
      if (s > m) {
        m = s;
        from[i] = j;
      }
    }
    score[i] = sm[i] + m;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - Math.round(period * 1.5)); i < n; i++) if (score[i] > score[end]) end = i;
  const beats: number[] = [];
  for (let i = end; i >= 0; i = from[i]) beats.push(i / RATE);
  beats.reverse();
  if (beats.length < 4) return none;
  // Tempo from the gaps between clearly heard beats, so quiet stretches with no drums don't skew it.
  const heard = (t: number) => Math.max(0, sm[Math.round(t * RATE)] ?? 0);
  const gaps = beats.slice(1).map((t, i) => ({ g: t - beats[i], w: Math.min(heard(t), heard(beats[i])) }));
  const near = (g: number) => gaps.filter((x) => Math.abs(x.g - g) < g * 0.04);
  const weigh = (l: typeof gaps) => l.reduce((x, y) => x + y.w, 0);
  const mode = gaps.reduce((m, x) => (weigh(near(x.g)) > weigh(near(m.g)) ? x : m));
  const good = near(mode.g);
  const total = weigh(good);
  const gap = total > 0 ? good.reduce((x, y) => x + y.g * y.w, 0) / total : period / RATE;
  return { bpm: Math.round(60 / gap), beats };
}

function percentile(v: number[], p: number) {
  const s = [...v].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
}

/** Splits the song where its loudness (leaning on the bass) really changes. */
function findSections(all: Float32Array, low: Float32Array, beats: number[], duration: number): SongSection[] {
  const step = RATE / 2; // half-second blocks
  const blocks: number[] = [];
  for (let i = 0; i + step <= all.length; i += step) {
    let s = 0;
    for (let j = i; j < i + step; j++) s += all[j] * all[j] + 1.5 * low[j] * low[j];
    blocks.push(10 * Math.log10(s / step + 1e-7));
  }
  if (blocks.length < 8) return [{ t: 0, level: "steady" }];
  const sm = blocks.map((_, i) => {
    const w = blocks.slice(Math.max(0, i - 3), i + 4);
    return w.reduce((x, y) => x + y, 0) / w.length;
  });
  const floor = percentile(sm, 0.05);
  const ceil = percentile(sm, 0.95);
  const span = ceil - floor;
  if (span < 3) return [{ t: 0, level: "steady" }]; // the same loudness throughout
  const levelOf = (db: number): Level => {
    const x = (db - floor) / span;
    // A quiet part must be clearly quieter, not just the lowest bit of an even song.
    return x > 0.78 ? "peak" : x < 0.45 && ceil - db > 4 ? "quiet" : "steady";
  };
  let runs: { from: number; to: number }[] = [];
  let prev: Level | null = null;
  sm.forEach((db, i) => {
    const l = levelOf(db);
    if (l !== prev) runs.push({ from: i, to: i + 1 });
    else runs[runs.length - 1].to = i + 1;
    prev = l;
  });
  const avg = (r: { from: number; to: number }) => {
    let s = 0;
    for (let i = r.from; i < r.to; i++) s += blocks[i];
    return s / (r.to - r.from);
  };
  // Fold short runs into the neighbour they sound most like.
  while (runs.length > 1) {
    const i = runs.reduce((m, r, j) => (r.to - r.from < runs[m].to - runs[m].from ? j : m), 0);
    if ((runs[i].to - runs[i].from) / 2 >= MIN_SECTION) break;
    const L = runs[i - 1];
    const R = runs[i + 1];
    const intoLeft = !R || (L && Math.abs(avg(L) - avg(runs[i])) <= Math.abs(avg(R) - avg(runs[i])));
    if (intoLeft) L.to = runs[i].to;
    else R.from = runs[i].from;
    runs = runs.filter((_, j) => j !== i);
  }
  // Smoothing blurs where a change happens; the biggest jump nearby is the real spot.
  const jump = (i: number, up: boolean) => {
    let best = i;
    let top = -Infinity;
    for (let j = Math.max(1, i - 4); j <= Math.min(blocks.length - 1, i + 4); j++) {
      const d = (blocks[j] - blocks[j - 1]) * (up ? 1 : -1);
      if (d > top) {
        top = d;
        best = j;
      }
    }
    return best / 2;
  };
  const out: SongSection[] = [];
  for (const r of runs) {
    const level = levelOf(avg(r));
    const last = out[out.length - 1];
    if (last?.level === level) continue;
    const t = last ? nearest(beats, jump(r.from, LEVELS.indexOf(level) > LEVELS.indexOf(last.level)), 0.6) : 0;
    out.push({ t: Math.min(duration, t), level });
  }
  return out;
}

/** The beat closest to t, if there's one within reach. */
export function nearest(beats: number[], t: number, reach = Infinity): number {
  let best = t;
  let d = reach;
  for (const b of beats) {
    const e = Math.abs(b - t);
    if (e < d) {
      d = e;
      best = b;
    }
  }
  return best;
}

/** How many entries of a sorted list are at or before t, minus one (−1 before the first). */
export function indexAt(times: readonly number[], t: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (times[m] <= t) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}

const POWER: Record<Level, number> = { quiet: 0.2, steady: 0.75, peak: 1.3 };

/** Effect strength the song asks for at time t, easing over each change so a drop lands on time. */
export function sectionPower(sections: readonly SongSection[], t: number): number {
  let i = 0;
  while (i + 1 < sections.length && sections[i + 1].t <= t) i++;
  const cur = sections[i];
  if (!cur) return 1;
  const p = POWER[cur.level];
  const before = sections[i - 1];
  if (!before) return p;
  // Fast up, slow down.
  const ease = POWER[before.level] < p ? 0.12 : 1.2;
  const x = Math.min(1, (t - cur.t) / ease);
  return POWER[before.level] + (p - POWER[before.level]) * x * x * (3 - 2 * x);
}

/** The most intense stretch of a given length, starting on a beat. */
export function findHook(a: SongAnalysis, sections: readonly SongSection[], length: number): number {
  if (length >= a.duration) return 0;
  const starts = [...sections.map((s) => s.t), ...a.beats.filter((_, i) => i % 8 === 0)].filter((t) => t + length <= a.duration);
  let best = 0;
  let top = -1;
  for (const t of starts.length ? starts : [0]) {
    let s = 0;
    for (let x = t; x < t + length; x += 0.5) {
      s += POWER[sections[Math.max(0, indexAt(sections.map((q) => q.t), x))]?.level ?? "steady"];
      s += 0.3 * a.wave[Math.min(a.wave.length - 1, Math.floor((x / a.duration) * a.wave.length))];
    }
    if (sections.some((q) => q.t === t && q.level === "peak")) s *= 1.15; // better to open on a drop
    if (s > top + 1e-6) {
      top = s;
      best = t;
    }
  }
  return best;
}
