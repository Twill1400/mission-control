// T3 engine: reads the song through Web Audio, finds kick, snare and
// hi-hat hits, moves each effect with a spring, and draws the frame.
import { applyCase, rgba, type LyricStyle } from "./lyric-style";
import type { LyricLine } from "./lyrics";
import { MilkdropLayer } from "./milkdrop";
import { ParticleLayer, pictureColors, type Box, type ParticleSettings } from "./particles";
import { PostFX } from "./postfx";
import { DEFAULT_PLAN, DEFAULT_TITLES, clipTime, pickClip, titleAlpha, type Pick, type Anchor, type ClipInfo, type ClipPlan, type Titles } from "./scene";
import { sectionPower, type SongSection } from "./song-analysis";
import { SpectrumLayer, type SpecRange, type SpectrumSettings } from "./spectrum";

export type LyricPos = "top" | "middle" | "bottom";
export type Source = "kick" | "snare" | "hats" | "volume";
export type EffectId =
  | "zoom"
  | "breathe"
  | "tilt"
  | "shake"
  | "flash"
  | "particles"
  | "glow"
  | "rgb"
  | "glitch"
  | "blur";
export type Layout = "fill" | "card";
export type CardShape = "frame" | "square" | "image";
export type EffectSetting = { amount: number; source: Source }; // amount 0–100, 0 = off

export const SOURCES: Source[] = ["kick", "snare", "hats", "volume"];
export const EFFECTS: EffectId[] = ["zoom", "breathe", "tilt", "shake", "flash", "particles", "glow", "rgb", "glitch", "blur"];

export type Settings = {
  master: number; // 0–150, scales every effect
  sensitivity: number; // 0–100, how small a jump counts as a hit
  snap: number; // 0–100, how fast effects reach their peak
  release: number; // ms, how long a hit takes to fade
  bounce: number; // 0–100, spring overshoot
  follow: number; // 0–100, how much effects ease off in quiet parts and build in the peaks
  effects: Record<EffectId, EffectSetting>;
  vignette: number; // 0–100
  grain: number; // 0–100, film grain
  whole: boolean; // show all of the picture, instead of cropping it to fill its space
  layout: Layout; // fill: image covers the frame; card: image floats over a blurred copy
  cardShape: CardShape; // frame: same shape as the video; square; image: the picture's own shape
  cardSize: number; // % of the frame
  cardRadius: number; // corner radius, % of card's short side
  bgBlur: number; // 0–100
  bgDim: number; // 0–100
  bgDrift: number; // 0–100, slow background movement
  md: boolean; // MilkDrop background on
  mdPreset: string; // MilkDrop preset name
  mdOpacity: number; // 0–100
  mdCycle: number; // seconds between automatic preset changes, 0 = never
  mdBlend: number; // seconds to cross-fade between presets
  spec: SpectrumSettings;
  parts: ParticleSettings;
  bg: string;
  accent: string;
  showLyrics: boolean;
  lyricPos: LyricPos;
  lyricSize: number; // % of the frame's short side
  lyricStyle: LyricStyle;
};

export type Meters = Partial<Record<Source, HTMLElement | null>>;
export type MilkdropStatus =
  | { state: "off" }
  | { state: "loading" }
  | { state: "ready"; names: string[] }
  | { state: "error"; message: string };

export type Visual = HTMLImageElement | HTMLVideoElement;
export type Clip = ClipInfo & { el: Visual };
/** For exporting: the engine listens to this instead of the page's player, and is told the time. */
export type OfflineSource = { ac: OfflineAudioContext; source: AudioNode };

/** Pixel size of an image or a video frame (0 until it has loaded). */
function sizeOf(v: Visual): [number, number] {
  return v instanceof HTMLVideoElement ? [v.videoWidth, v.videoHeight] : [v.naturalWidth, v.naturalHeight];
}

/** Moves a video to an exact time and waits until that picture is ready to draw. */
function seekTo(v: HTMLVideoElement, t: number): Promise<void> {
  if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      v.removeEventListener("seeked", done);
      resolve();
    };
    const timer = setTimeout(() => {
      v.removeEventListener("seeked", done);
      reject(new Error("A video clip stopped responding."));
    }, 10_000);
    v.addEventListener("seeked", done);
    v.currentTime = t;
  });
}

type Particle = { x: number; y: number; vx: number; vy: number; life: number; decay: number; size: number };
type Spring = { x: number; v: number };

// Shortest gap between two hits of the same instrument.
const MIN_GAP: Record<Source, number> = { kick: 240, snare: 180, hats: 90, volume: 300 };

/** One instrument's band: a filter feeding an analyser, read as true (linear) power. */
class Band {
  level = 0; // 0–1, loudness relative to recent peak
  hit = 0; // 0–1, jumps to 1 on a hit and fades over the release time
  score = 0; // this frame's jump above the recent average, in standard deviations (0 = no onset)
  private buf: Float32Array<ArrayBuffer>;
  private hist: number[] = [];
  private prev = 0;
  private peak = 0.02;
  private lastHit = 0;
  constructor(
    readonly an: AnalyserNode,
    private minGap: number,
  ) {
    this.buf = new Float32Array(an.fftSize);
  }
  reset() {
    this.hist = [];
    this.peak = 0.02;
    this.level = 0;
    this.hit = 0;
  }
  /** Returns true on a new hit. */
  update(now: number, k: number, decay: number, playing: boolean): boolean {
    this.hit *= decay;
    this.score = 0;
    if (!playing) {
      this.level *= 0.9;
      return false;
    }
    this.an.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const power = sum / this.buf.length;
    const rms = Math.sqrt(power);
    this.peak = Math.max(rms, this.peak * 0.9995, 0.005);
    this.level = Math.min(1, rms / this.peak);
    const h = this.hist;
    const mean = h.length ? h.reduce((a, b) => a + b, 0) / h.length : power;
    const sd = h.length ? Math.sqrt(h.reduce((a, b) => a + (b - mean) * (b - mean), 0) / h.length) : 0;
    h.push(power);
    if (h.length > 50) h.shift();
    const rising = power > this.prev;
    this.prev = power;
    if (h.length > 15 && rising && sd > 0 && power > mean * 1.2 && rms > this.peak * 0.25) this.score = (power - mean) / sd;
    if (
      h.length > 15 &&
      rising &&
      power > mean + k * sd &&
      power > mean * 1.2 &&
      rms > this.peak * 0.25 &&
      now - this.lastHit > this.minGap
    ) {
      this.lastHit = now;
      this.hit = 1;
      return true;
    }
    return false;
  }
}

export class Visualizer {
  settings: Settings;
  lines: LyricLine[] = [];
  /** The pictures and videos shown in the frame. Videos play in time with the song. */
  clips: Clip[] = [];
  plan: ClipPlan = DEFAULT_PLAN;
  beats: number[] = [];
  sections: SongSection[] = [];
  titles: Titles = DEFAULT_TITLES;
  logo: HTMLImageElement | null = null;
  /** Your own picture, for particles shaped like it. */
  partImage: HTMLImageElement | null = null;
  /** The part of the song being shown, for titles that appear at the start and end. */
  span: [number, number] = [0, Infinity];
  /** 0–1, fades the whole frame to black. */
  blackout = 0;
  /** Skips drawing while an export needs the graphics chip. */
  hold = false;
  onBpm: (bpm: number) => void = () => {};
  onMilkdrop: (status: MilkdropStatus) => void = () => {};
  /** Called when the engine picks a new MilkDrop preset itself (auto-cycle). */
  onMilkdropPreset: (name: string) => void = () => {};
  meters: Meters = {};
  /** Turns a lyric font id into a CSS font-family list. Set by the page, which knows where the fonts live. */
  fontFor: (id: string) => string = () => "system-ui, sans-serif";
  private previewAt = 0;

  /** Plays the caption entrance once while paused, so it can be tried out. */
  previewLyric() {
    this.previewAt = performance.now();
  }

  private canvas: HTMLCanvasElement; // visible output (WebGL)
  private frame: HTMLCanvasElement; // 2D frame before post effects
  private overlay = document.createElement("canvas"); // lyrics, laid on after the effects so nothing distorts them
  private post: PostFX;
  private bgCache = new WeakMap<Visual, { key: string; canvas: HTMLCanvasElement }>();
  private audio: HTMLAudioElement | null;
  private ac: BaseAudioContext | null = null;
  private offline: OfflineSource | null;
  private offT = 0; // song time and clock while exporting
  private offMs = 0;
  private an: AnalyserNode | null = null;
  private monitor: GainNode | null = null; // speaker level only; analysis and recording don't pass through it
  private monitorLevel = 1;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private src: AudioNode | null = null;
  private md: MilkdropLayer | null = null;
  private mdLoading = false;
  private mdChangedAt = 0;
  private freq = new Uint8Array(0);
  private spectrum = new SpectrumLayer();
  private inst: Partial<Record<Source, Band>> = {};
  private springs = Object.fromEntries(EFFECTS.map((e) => [e, { x: 0, v: 0 }])) as Record<EffectId, Spring>;
  private tiltDir = 1;
  private beatTimes: number[] = [];
  private lastBpm = 0;
  private parts: Particle[] = []; // the classic style's
  private particles = new ParticleLayer();
  private box: Box | null = null; // where the picture was last drawn
  private picked: { img: Visual | null; at: number; colors: [number, number, number][] } = { img: null, at: 0, colors: [] };
  private tiny = document.createElement("canvas");
  private scores: Partial<Record<Source, number>> = {}; // strongest jump since the last frame was painted
  private power = 1; // what the song's current section does to every effect
  private raf = 0;
  private lastT = 0;

  constructor(canvas: HTMLCanvasElement, audio: HTMLAudioElement | null, settings: Settings, offline: OfflineSource | null = null) {
    this.canvas = canvas;
    this.offline = offline;
    this.frame = document.createElement("canvas");
    this.post = new PostFX(canvas);
    this.audio = audio;
    this.settings = settings;
  }

  /** Where we are in the song, in seconds. */
  private get songTime() {
    return this.offline ? this.offT : (this.audio?.currentTime ?? 0);
  }
  private get playing() {
    return !!this.an && (!!this.offline || (!!this.audio && !this.audio.paused));
  }
  private clock() {
    return this.offline ? this.offMs : performance.now();
  }

  start() {
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop); // first, so one bad frame can't stop the preview
      if (!this.hold) this.draw(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    if (this.ac instanceof AudioContext) void this.ac.close();
  }

  // ---- exporting: the caller moves the song forward and asks for each frame ----

  /** Connects to the offline song and waits for anything that loads late. Call once before step(). */
  async prepareOffline() {
    this.buildGraph();
    if (!this.settings.md) return;
    const [w, h] = this.mdSize(this.canvas.width, this.canvas.height);
    this.md = await MilkdropLayer.create(this.ac!, this.src!, w, h);
    this.mdChangedAt = 0;
  }

  /** Listens to the song at time t, dt seconds after the last step. Effects are tuned for 60 steps a second. */
  step(t: number, dt: number) {
    this.offT = t;
    this.offMs += dt * 1000;
    this.analyse(this.canvas.width, this.canvas.height, dt);
  }

  /** Paints the frame for the last step, with every video on exactly the right picture. */
  async frameAt(dt: number) {
    const p = pickClip(this.clips, this.plan, this.offT, this.beats, this.sections);
    for (const turn of p ? [p.cur, p.prev] : []) {
      const clip = turn && this.clips[turn.i];
      if (!clip || !(clip.el instanceof HTMLVideoElement)) continue;
      await seekTo(clip.el, clipTime(clip, this.plan, turn, this.offT, clip.el.duration));
    }
    this.paint(dt, this.offMs / 1000);
  }

  /** Frees the graphics memory. Only for an engine with its own canvas. */
  dispose() {
    this.destroy();
    this.post.dispose();
    this.md?.dispose();
  }

  /** How loud the song plays through the speakers, 0–1. Recordings are not affected. */
  setMonitorLevel(v: number) {
    this.monitorLevel = Math.max(0, Math.min(1, v));
    if (this.monitor && this.ac) this.monitor.gain.setTargetAtTime(this.monitorLevel, this.ac.currentTime, 0.02);
  }

  /** Must run from a user gesture (play / record) the first time. */
  ensureAudio() {
    this.buildGraph();
    if (this.ac instanceof AudioContext) void this.ac.resume();
  }

  /** Creates the audio graph (suspended until ensureAudio). */
  private buildGraph() {
    if (!this.ac) {
      const live = this.offline ? null : new AudioContext();
      const ac: BaseAudioContext = this.offline?.ac ?? live!;
      const src: AudioNode = this.offline?.source ?? live!.createMediaElementSource(this.audio!);
      const an = ac.createAnalyser();
      an.fftSize = 2048;
      an.smoothingTimeConstant = 0.5;
      src.connect(an);
      if (live) {
        const monitor = live.createGain();
        monitor.gain.value = this.monitorLevel;
        an.connect(monitor);
        monitor.connect(live.destination);
        this.monitor = monitor;
        this.dest = live.createMediaStreamDestination();
        src.connect(this.dest);
      } else an.connect(ac.destination); // keeps the offline song flowing
      this.freq = new Uint8Array(an.frequencyBinCount);
      const band = (type: BiquadFilterType | null, f: number, q: number, s: Source) => {
        const a = ac.createAnalyser();
        a.fftSize = 1024;
        if (type) {
          const flt = ac.createBiquadFilter();
          flt.type = type;
          flt.frequency.value = f;
          flt.Q.value = q;
          src.connect(flt);
          flt.connect(a);
        } else src.connect(a);
        if (!live) a.connect(ac.destination);
        this.inst[s] = new Band(a, MIN_GAP[s]);
      };
      band("lowpass", 150, 0.7, "kick"); // kick drum body
      band("bandpass", 2500, 0.9, "snare"); // snare crack and claps
      band("highpass", 7000, 0.7, "hats"); // hi-hats and cymbals
      band(null, 0, 0, "volume"); // the whole mix
      this.ac = ac;
      this.an = an;
      this.src = src;
    }
  }

  private mdSize(W: number, H: number): [number, number] {
    const k = 720 / Math.max(W, H);
    return [Math.round(W * k), Math.round(H * k)];
  }

  /** Loads MilkDrop the first time it's switched on. */
  private startMilkdrop(W: number, H: number) {
    if (this.md || this.mdLoading) return;
    this.mdLoading = true;
    this.buildGraph();
    this.onMilkdrop({ state: "loading" });
    const [w, h] = this.mdSize(W, H);
    MilkdropLayer.create(this.ac!, this.src!, w, h)
      .then((layer) => {
        this.md = layer;
        this.mdChangedAt = this.clock();
        this.onMilkdrop({ state: "ready", names: layer.names });
      })
      .catch((err) => {
        console.error("beat-pulse milkdrop", err);
        this.onMilkdrop({ state: "error", message: err instanceof Error ? err.message : "MilkDrop failed to load." });
      })
      .finally(() => {
        this.mdLoading = false;
      });
  }

  /** Draws the MilkDrop layer over what's already on the frame. */
  private drawMilkdrop(g: CanvasRenderingContext2D, W: number, H: number, overlay: boolean, dt: number) {
    const st = this.settings;
    if (!st.md) return;
    if (!this.md) return this.startMilkdrop(W, H);
    const md = this.md;
    const now = this.clock();
    if (st.mdCycle > 0 && this.playing && now - this.mdChangedAt > st.mdCycle * 1000) {
      const next = md.random(st.mdPreset);
      this.mdChangedAt = now;
      this.onMilkdropPreset(next);
      md.use(next, st.mdBlend);
    } else {
      const before = st.mdPreset;
      if (md.use(before, st.mdBlend) !== before) this.mdChangedAt = now;
    }
    const [w, h] = this.mdSize(W, H);
    md.resize(w, h);
    md.render(this.offline ? dt : undefined);
    g.save();
    g.globalAlpha = st.mdOpacity / 100;
    g.globalCompositeOperation = overlay ? "screen" : "source-over";
    g.drawImage(md.canvas, 0, 0, W, H);
    g.restore();
  }

  resetSong() {
    this.beatTimes = [];
    this.lastBpm = 0;
    Object.values(this.inst).forEach((b) => b.reset());
    this.onBpm(0);
  }

  /** Records the canvas plus the song's audio until stop() is called. */
  record(): { stop: () => void; done: Promise<Blob> } {
    this.ensureAudio();
    const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
    const type = types.find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error("This browser cannot record video.");
    const stream = new MediaStream([
      ...this.canvas.captureStream(30).getVideoTracks(),
      ...this.dest!.stream.getAudioTracks(),
    ]);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<Blob>((resolve) => {
      rec.onstop = () => resolve(new Blob(chunks, { type: type.split(";")[0] }));
    });
    rec.start(250);
    return { stop: () => rec.state !== "inactive" && rec.stop(), done };
  }

  private trackBpm(now: number) {
    const t = this.beatTimes;
    t.push(now);
    if (t.length > 24) t.shift();
    if (t.length < 6) return;
    const gaps = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b);
    let bpm = 60000 / gaps[Math.floor(gaps.length / 2)];
    while (bpm < 70) bpm *= 2;
    while (bpm > 190) bpm /= 2;
    bpm = Math.round(bpm);
    if (bpm !== this.lastBpm) {
      this.lastBpm = bpm;
      this.onBpm(bpm);
    }
  }

  /** What an effect is pushed toward right now, 0–1. */
  private drive(s: Source) {
    const b = this.inst[s];
    if (!b) return 0;
    return s === "volume" ? b.level : Math.max(b.hit, 0.3 * b.level);
  }

  private analyse(W: number, H: number, dt: number) {
    const st = this.settings;
    const playing = this.playing;
    this.power = 1 + (st.follow / 100) * (sectionPower(this.sections, this.songTime) - 1);
    if (playing && this.an) this.an.getByteFrequencyData(this.freq);

    // Instrument hits.
    const now = this.clock();
    const k = 2.0 - (st.sensitivity / 100) * 1.6;
    const decay = Math.exp(-dt / Math.max(0.03, st.release / 1000));
    const hits: Partial<Record<Source, boolean>> = {};
    for (const s of SOURCES) hits[s] = this.inst[s]?.update(now, k, decay, playing) ?? false;
    for (const s of SOURCES) this.scores[s] = Math.max(this.scores[s] ?? 0, this.inst[s]?.score ?? 0);
    if (hits.kick) this.trackBpm(now);
    if (hits[st.effects.tilt.source]) this.tiltDir = -this.tiltDir;
    if (st.effects.particles.amount > 0) {
      if (hits[st.effects.particles.source]) {
        if (st.parts.style === "classic") this.burst(W, H);
        else this.particles.beat();
      }
      if (hits.hats) this.particles.tick();
    }

    // Springs: snap sets how fast, bounce sets how much they overshoot.
    const omega = 8 + (st.snap / 100) * 40;
    const zeta = 1 - (st.bounce / 100) * 0.85;
    const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    for (const id of EFFECTS) {
      const sp = this.springs[id];
      const target = this.drive(st.effects[id].source);
      for (let i = 0; i < steps; i++) {
        const acc = omega * omega * (target - sp.x) - 2 * zeta * omega * sp.v;
        sp.v += acc * h;
        sp.x += sp.v * h;
      }
    }

    for (const s of SOURCES) {
      const el = this.meters[s];
      const b = this.inst[s];
      if (!el || !b) continue;
      const v = s === "volume" ? b.level : b.hit;
      el.style.opacity = String(0.2 + 0.8 * v);
      el.style.transform = `scale(${1 + v * 0.5})`;
    }
  }

  /** Effect strength right now: spring position × its amount × master × the song section. */
  private fx(id: EffectId) {
    return this.springs[id].x * this.amount(id);
  }
  /** How strong an effect is set to be, 0 and up. */
  private amount(id: EffectId) {
    const st = this.settings;
    return (st.effects[id].amount / 100) * (st.master / 100) * this.power;
  }

  /** Plays the videos on screen with the song, and lines up the one that's about to start. */
  private syncVideos(p: Pick | null) {
    const t = this.songTime;
    const live = this.playing && !!this.audio?.src;
    const soon = live && this.clips.length > 1 ? pickClip(this.clips, this.plan, t + 1, this.beats, this.sections)?.cur : null;
    this.clips.forEach((clip, i) => {
      const v = clip.el;
      if (!(v instanceof HTMLVideoElement)) return;
      const dur = v.duration;
      if (!Number.isFinite(dur) || dur <= 0 || v.readyState < 1) return;
      const turn = p?.cur.i === i ? p.cur : p?.prev?.i === i ? p.prev : null;
      if (!turn) {
        if (!v.paused) v.pause();
        if (soon?.i === i && !v.seeking) {
          const first = clipTime(clip, this.plan, soon, soon.since, dur);
          if (Math.abs(v.currentTime - first) > 0.05) v.currentTime = first;
        }
        return;
      }
      const target = clipTime(clip, this.plan, turn, t, dur);
      const held = clip.loop === "once" && target >= dur - 0.06;
      const rate = clip.speed || 1;
      if (v.playbackRate !== rate) v.playbackRate = rate;
      if (live && !held) {
        if (v.paused) void v.play().catch(() => {});
        // Correct drift, but don't fight the loop point.
        const drift = Math.abs(v.currentTime - target);
        if (drift > 0.3 && (clip.loop === "once" || drift < dur - 0.3)) v.currentTime = target;
      } else {
        if (!v.paused) v.pause();
        if (this.audio?.src && Math.abs(v.currentTime - target) > 0.05 && !v.seeking) v.currentTime = target;
      }
    });
  }

  /** A small, blurred copy of the visual for the card layout's background. Rebuilt when it changes (every frame for video). */
  private blurredBg(img: Visual) {
    const blur = this.settings.bgBlur;
    const isVideo = img instanceof HTMLVideoElement;
    const key = `${img.src}|${blur}`;
    const had = this.bgCache.get(img);
    if (!isVideo && had?.key === key) return had.canvas;
    const [iw, ih] = sizeOf(img);
    const w = isVideo ? 240 : 360;
    const h = Math.round((w * ih) / iw);
    const c = had?.canvas ?? document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    const px = (blur / 100) * 22;
    g.filter = px > 0 ? `blur(${px}px)` : "none";
    // Overdraw past the edges so the blur doesn't fade to transparent.
    const m = px * 3;
    g.drawImage(img, -m, -m, w + m * 2, h + m * 2);
    g.filter = "none";
    this.bgCache.set(img, { key, canvas: c });
    return c;
  }

  private drawCover(g: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, W: number, H: number) {
    const r = Math.max(W / sw, H / sh);
    g.drawImage(src, (-sw * r) / 2, (-sh * r) / 2, sw * r, sh * r);
  }

  private draw(t: number) {
    const dt = this.lastT ? Math.min(0.1, (t - this.lastT) / 1000) : 1 / 60;
    this.lastT = t;
    this.analyse(this.canvas.width, this.canvas.height, dt);
    this.paint(dt, t / 1000);
  }

  /** Draws one frame. ts: a running clock in seconds, for slow drifts and noise. */
  private paint(dt: number, ts: number) {
    const c = this.frame;
    if (c.width !== this.canvas.width || c.height !== this.canvas.height) {
      c.width = this.canvas.width;
      c.height = this.canvas.height;
    }
    const g = c.getContext("2d");
    if (!g) return;
    const W = c.width;
    const H = c.height;
    const M = Math.min(W, H);
    const st = this.settings;

    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = st.bg;
    g.fillRect(0, 0, W, H);

    const zoom = this.fx("zoom");
    const breathe = this.fx("breathe");
    const sc = Math.max(0.98, 1 + 0.45 * zoom + 0.12 * breathe);
    const rot = this.tiltDir * 0.09 * this.fx("tilt");
    // Smooth noise instead of random jumps, so shake reads as camera motion.
    const sh = this.fx("shake") * M * 0.06;
    const dx = sh * (Math.sin(ts * 37.1) * 0.6 + Math.sin(ts * 61.7 + 1.3) * 0.4);
    const dy = sh * (Math.sin(ts * 41.3 + 2.1) * 0.6 + Math.sin(ts * 53.9 + 0.7) * 0.4);

    const whole = st.whole || (st.layout === "card" && st.cardShape === "image");
    /** The largest scale that keeps a w × h picture inside the frame, however it's tilted or shaken. */
    const room = (w: number, h: number) => {
      const cos = Math.abs(Math.cos(rot));
      const sin = Math.abs(Math.sin(rot));
      return Math.min((W - 2 * Math.abs(dx)) / (w * cos + h * sin), (H - 2 * Math.abs(dy)) / (w * sin + h * cos));
    };

    // The clip on screen, over the one it's fading from.
    const pick = pickClip(this.clips, this.plan, this.songTime, this.beats, this.sections);
    if (!this.offline) this.syncVideos(pick);
    this.box = null;
    const layers: { img: Visual; alpha: number }[] = [];
    if (pick) {
      const add = (i: number, alpha: number) => {
        const img = this.clips[i].el;
        if (sizeOf(img)[0] && alpha > 0) layers.push({ img, alpha });
      };
      // Uncropped pictures fade out as well, since they don't cover each other.
      if (pick.prev) add(pick.prev.i, whole ? 1 - pick.mix : 1);
      add(pick.cur.i, layers.length ? pick.mix : 1);
    }
    if (layers.length && (st.layout === "card" || whole)) {
      // Background: blurred copy, slowly drifting, swelling with the music.
      const drift = st.bgDrift / 100;
      for (const { img } of layers) {
        const bg = this.blurredBg(img);
        g.save();
        if (img !== layers[0].img && pick) g.globalAlpha = pick.mix;
        g.translate(W / 2 + Math.sin(ts * 0.13) * W * 0.03 * drift, H / 2 + Math.cos(ts * 0.11) * H * 0.03 * drift);
        g.rotate(Math.sin(ts * 0.07) * 0.03 * drift);
        g.scale(1.12 + 0.06 * breathe + 0.04 * zoom, 1.12 + 0.06 * breathe + 0.04 * zoom);
        this.drawCover(g, bg, bg.width, bg.height, W, H);
        g.restore();
      }
      this.drawMilkdrop(g, W, H, false, dt);
      if (st.bgDim > 0) {
        g.fillStyle = `rgba(0,0,0,${st.bgDim / 100})`;
        g.fillRect(0, 0, W, H);
      }
      for (const { img, alpha } of layers) {
        const [iw, ih] = sizeOf(img);
        // Card: the sharp image inside cardSize% of the frame. Frame and square
        // shapes crop the picture to fill the card; otherwise it keeps its own
        // shape. A whole full-frame picture leaves a little room to pulse in.
        const box = st.layout === "card" ? st.cardSize / 100 : 0.92;
        let cw: number;
        let ch: number;
        if (whole) {
          const fit = Math.min((W * box) / iw, (H * box) / ih);
          cw = iw * fit;
          ch = ih * fit;
        } else if (st.cardShape === "square") {
          cw = ch = Math.min(W, H) * box;
        } else {
          cw = W * box;
          ch = H * box;
        }
        const cover = Math.max(cw / iw, ch / ih);
        const rad = st.layout === "card" ? (Math.min(cw, ch) * st.cardRadius) / 100 : 0;
        const s = whole ? Math.min(sc, room(cw, ch)) : sc;
        this.box = { x: W / 2 + dx, y: H / 2 + dy, w: (cw * s) / 2, h: (ch * s) / 2, rot };
        g.save();
        g.globalAlpha = alpha;
        g.translate(W / 2 + dx, H / 2 + dy);
        g.rotate(rot);
        g.scale(s, s);
        g.beginPath();
        g.roundRect(-cw / 2, -ch / 2, cw, ch, rad);
        if (img === layers[0].img || whole) {
          g.shadowColor = "rgba(0,0,0,0.55)";
          g.shadowBlur = M * 0.06;
          g.shadowOffsetY = M * 0.02;
          g.fillStyle = "#000";
          g.fill();
          g.shadowColor = "transparent";
        }
        g.clip();
        g.drawImage(img, (-iw * cover) / 2, (-ih * cover) / 2, iw * cover, ih * cover);
        g.restore();
      }
    } else {
      g.save();
      g.translate(W / 2 + dx, H / 2 + dy);
      g.rotate(rot);
      g.scale(sc, sc);
      for (const { img, alpha } of layers) {
        g.globalAlpha = alpha;
        this.drawCover(g, img, ...sizeOf(img), W, H);
      }
      g.globalAlpha = 1;
      if (!layers.length && !this.offline) {
        g.strokeStyle = st.accent;
        g.lineWidth = M * 0.012;
        g.beginPath();
        g.arc(0, 0, M * 0.2, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = "#A3A7B0";
        g.font = `600 ${Math.round(M * 0.035)}px Inter, system-ui, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("Your image or video here", 0, 0);
      }
      g.restore();
      // Full frame: MilkDrop is screened over the image (or fills the frame when there's no image).
      this.drawMilkdrop(g, W, H, layers.length > 0, dt);
    }

    if (st.vignette > 0) {
      const dark = (st.vignette / 100) * (0.85 - 0.35 * Math.min(1, Math.max(0, zoom)));
      const vg = g.createRadialGradient(W / 2, H / 2, M * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, `rgba(0,0,0,${dark})`);
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);
    }
    const sp = st.spec;
    this.spectrum.frame(g, sp, {
      W,
      H,
      M,
      dt,
      now: this.clock(),
      playing: this.playing,
      freq: this.freq,
      binHz: this.ac ? this.ac.sampleRate / (this.an?.fftSize ?? 2048) : 23.4,
      wave: this.waveSource(sp.range),
      score: this.scores[sp.beatSource] ?? 0,
      minGap: MIN_GAP[sp.beatSource],
      release: st.release,
      zoom: sc,
    });
    this.scores = {};
    if (st.effects.particles.amount <= 0) {
      this.parts = [];
      this.particles.clear();
    } else if (st.parts.style === "classic") {
      this.particles.clear();
      this.drawParticles(g, W, H, M, dt);
    } else {
      this.parts = [];
      this.particles.draw(g, st.parts, {
        W,
        H,
        dt,
        amount: this.amount("particles"),
        level: this.inst.volume?.level ?? 0,
        hit: this.springs.particles.x,
        accent: st.accent,
        picture: st.parts.color === "picture" ? this.colorsOf(layers.at(-1)?.img ?? null, ts) : [],
        image: this.partImage,
        box: this.box,
      });
    }
    const flash = this.fx("flash");
    if (flash > 0.01) {
      g.globalCompositeOperation = "screen";
      g.globalAlpha = Math.min(0.6, 0.4 * flash);
      g.fillStyle = st.accent;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }
    const o = this.overlay;
    if (o.width !== W || o.height !== H) {
      o.width = W;
      o.height = H;
    }
    const og = o.getContext("2d");
    let overlayOn = false;
    if (og) {
      og.clearRect(0, 0, W, H);
      const titled = this.drawTitles(og, W, H, M);
      overlayOn = this.drawLyrics(og, W, H, M) || titled;
      if (this.blackout > 0) {
        og.fillStyle = `rgba(0,0,0,${Math.min(1, this.blackout)})`;
        og.fillRect(0, 0, W, H);
        overlayOn = true;
      }
    }

    const pos = (id: EffectId) => Math.max(0, this.fx(id));
    const glowAmt = this.amount("glow");
    this.post.render(c, {
      glow: glowAmt * 0.35 + 0.65 * pos("glow"),
      rgb: pos("rgb"),
      glitch: pos("glitch"),
      blur: pos("blur"),
      grain: st.grain / 100,
      time: ts,
    }, overlayOn ? o : null);
  }

  /** The main colours of the picture on screen. A video is looked at again every second. */
  private colorsOf(img: Visual | null, ts: number) {
    const p = this.picked;
    const stale = img instanceof HTMLVideoElement && Math.abs(ts - p.at) > 1;
    if (p.img !== img || stale) this.picked = { img, at: ts, colors: img ? pictureColors(img, this.tiny) : [] };
    return this.picked.colors;
  }

  private burst(W: number, H: number) {
    const amt = this.amount("particles");
    if (amt <= 0) return;
    const M = Math.min(W, H);
    const n = Math.round(10 + 60 * amt);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = M * (0.006 + Math.random() * 0.018) * (0.6 + amt);
      const r0 = M * (0.12 + Math.random() * 0.1);
      this.parts.push({
        x: W / 2 + Math.cos(a) * r0,
        y: H / 2 + Math.sin(a) * r0,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 1,
        decay: 0.012 + Math.random() * 0.02,
        size: M * (0.003 + Math.random() * 0.008),
      });
    }
    if (this.parts.length > 700) this.parts.splice(0, this.parts.length - 700);
  }

  private drawParticles(g: CanvasRenderingContext2D, W: number, H: number, M: number, dt: number) {
    const f = dt * 60; // speeds below are per frame at 60 fps
    const level = this.inst.volume?.level ?? 0;
    const amt = this.amount("particles");
    if (Math.random() < (0.15 + level * 0.6) * Math.min(1, amt * 1.5) * f) {
      this.parts.push({
        x: Math.random() * W,
        y: H + 10,
        vx: (Math.random() - 0.5) * M * 0.002,
        vy: -M * (0.002 + Math.random() * 0.004),
        life: 1,
        decay: 0.004 + Math.random() * 0.004,
        size: M * (0.002 + Math.random() * 0.004),
      });
    }
    const boost = 1 + Math.max(0, this.fx("particles")) * 2.5;
    g.globalCompositeOperation = "lighter";
    g.fillStyle = this.settings.accent;
    this.parts = this.parts.filter((q) => {
      q.x += q.vx * boost * f;
      q.y += q.vy * boost * f;
      q.vx *= 0.985 ** f;
      q.vy *= 0.985 ** f;
      q.life -= q.decay * f;
      if (q.life <= 0 || q.x < -20 || q.x > W + 20 || q.y < -20 || q.y > H + 40) return false;
      g.globalAlpha = Math.min(1, q.life * 1.2);
      g.beginPath();
      g.arc(q.x, q.y, q.size * (0.6 + q.life * 0.6), 0, Math.PI * 2);
      g.fill();
      return true;
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }

  /** Time-domain source for the waveform modes: the whole mix or one filtered band. */
  private waveSource(range: SpecRange): AnalyserNode | null {
    if (range === "bass") return this.inst.kick?.an ?? null;
    if (range === "mids") return this.inst.snare?.an ?? null;
    if (range === "treble") return this.inst.hats?.an ?? null;
    return this.an;
  }

  /** Space taken along the bottom by the spectrum, which text stays above. */
  private bottomGap(M: number) {
    const st = this.settings;
    return SpectrumLayer.coversBottom(st.spec) ? M * 0.08 + (st.spec.height / 100) * M + M * 0.04 : M * 0.08;
  }

  /** Draws the title, artist and logo. Returns false when there's nothing to show. */
  private drawTitles(g: CanvasRenderingContext2D, W: number, H: number, M: number): boolean {
    const s = this.titles;
    const pad = M * 0.07;
    /** Top-left corner of a w × h block at one of the nine positions. */
    const place = (a: Anchor, w: number, h: number): [number, number] => [
      a === "tl" || a === "l" || a === "bl" ? pad : a === "t" || a === "c" || a === "b" ? (W - w) / 2 : W - pad - w,
      a === "tl" || a === "t" || a === "tr" ? pad : a === "l" || a === "c" || a === "r" ? (H - h) / 2 : H - this.bottomGap(M) - h,
    ];
    let drew = false;
    if (s.logoOn && this.logo?.naturalWidth) {
      const k = ((s.logoSize / 100) * M) / Math.max(this.logo.naturalWidth, this.logo.naturalHeight);
      const w = this.logo.naturalWidth * k;
      const h = this.logo.naturalHeight * k;
      g.globalAlpha = s.logoOpacity / 100;
      g.drawImage(this.logo, ...place(s.logoPos, w, h), w, h);
      g.globalAlpha = 1;
      drew = true;
    }
    const title = s.title.trim();
    const artist = s.artist.trim();
    if (!s.on || (!title && !artist)) return drew;
    const t = this.songTime;
    const [from, to] = this.span;
    let alpha = titleAlpha(s, t, from, to);
    // While paused, show it in full anywhere it would appear, so it can be set up.
    if (!this.playing && (alpha > 0 || t === from)) alpha = 1;
    if (alpha <= 0) return drew;
    const fam = this.fontFor(s.font);
    const rows = [
      { text: title, fs: (s.size / 100) * M, weight: 700 },
      { text: artist, fs: (s.size / 100) * M * (title ? 0.5 : 1), weight: title ? 500 : 700 },
    ].filter((q) => q.text);
    g.save();
    g.globalAlpha = alpha;
    g.textBaseline = "middle";
    g.textAlign = "left";
    const sized = rows.map((q) => {
      g.font = `${q.weight} ${q.fs}px ${fam}`;
      const w = g.measureText(q.text).width;
      const k = Math.min(1, (W - pad * 2) / w); // long titles shrink to fit
      return { ...q, fs: q.fs * k, w: w * k };
    });
    const bw = Math.max(...sized.map((q) => q.w));
    const bh = sized.reduce((h, q) => h + q.fs * 1.2, 0);
    const [x, y0] = place(s.pos, bw, bh);
    const side = s.pos === "tl" || s.pos === "l" || s.pos === "bl" ? 0 : s.pos === "t" || s.pos === "c" || s.pos === "b" ? 0.5 : 1;
    g.fillStyle = s.color;
    g.shadowColor = "rgba(0,0,0,0.7)";
    g.shadowBlur = M * 0.02;
    g.shadowOffsetY = M * 0.003;
    let y = y0;
    for (const q of sized) {
      g.font = `${q.weight} ${q.fs}px ${fam}`;
      g.fillText(q.text, x + (bw - q.w) * side, y + q.fs * 0.6);
      y += q.fs * 1.2;
    }
    g.restore();
    return true;
  }

  /** Draws the current lyric line. Returns false when there's nothing to show. */
  private drawLyrics(g: CanvasRenderingContext2D, W: number, H: number, M: number): boolean {
    const st = this.settings;
    if (!st.showLyrics) return false;
    const now = this.songTime;
    const timed = this.lines.filter((l) => l.t != null && l.text).sort((a, b) => a.t! - b.t!);
    let k = -1;
    for (let i = 0; i < timed.length; i++) {
      if (timed[i].t! <= now) k = i;
      else break;
    }
    if (k < 0) return false;
    const cur = timed[k];
    const next = timed[k + 1];
    const age = now - cur.t!;
    if (!next && age > 6) return false;
    const lineDur = next ? Math.max(0.3, next.t! - cur.t!) : Math.min(6, Math.max(1.5, cur.text.length * 0.07));

    const ls = st.lyricStyle;
    const fs = Math.round((M * st.lyricSize) / 100);
    const lh = (fs * ls.lineHeight) / 100;
    const boxed = ls.box !== "none";
    const pad = boxed ? (fs * ls.boxPadding) / 100 : 0;

    g.save();
    g.font = `${ls.italic ? "italic " : ""}${ls.weight} ${fs}px ${this.fontFor(ls.font)}`;
    if ("letterSpacing" in g) g.letterSpacing = `${((ls.letterSpacing / 100) * fs).toFixed(2)}px`;
    g.textAlign = "left";
    g.textBaseline = "middle";

    // Lay the words out in rows.
    const words = applyCase(cur.text, ls.textCase).split(/\s+/).filter(Boolean);
    const space = g.measureText(" ").width;
    const maxW = Math.max(fs, (W * ls.maxWidth) / 100 - pad * 2);
    type Word = { text: string; x: number; w: number; i: number; c0: number };
    const rows: { words: Word[]; w: number }[] = [];
    let row: Word[] = [];
    let x = 0;
    let chars = 0;
    words.forEach((text, i) => {
      const w = g.measureText(text).width;
      if (row.length && x + w > maxW) {
        rows.push({ words: row, w: x - space });
        row = [];
        x = 0;
      }
      row.push({ text, x, w, i, c0: chars });
      chars += text.length;
      x += w + space;
    });
    if (row.length) rows.push({ words: row, w: x - space });
    if (!rows.length) {
      g.restore();
      return false;
    }

    const blockW = ls.box === "band" ? maxW : Math.max(...rows.map((r) => r.w));
    const textH = rows.length * lh;
    const bw = blockW + pad * 2;
    const bh = textH + pad * 1.4;
    let cy = H / 2;
    if (st.lyricPos === "top") cy = M * 0.08 + bh / 2;
    if (st.lyricPos === "bottom") {
      cy = H - this.bottomGap(M) - bh / 2;
    }
    cy += (ls.offsetY / 100) * H;
    const cx = W / 2 + (ls.offsetX / 100) * W;
    const rowX = (r: { w: number }) => (ls.align === "left" ? -blockW / 2 : ls.align === "right" ? blockW / 2 - r.w : -r.w / 2);

    // Entrance. While paused the line shows in full, unless an entrance preview is playing.
    const animAge = !this.offline && this.audio?.paused !== false ? (this.previewAt ? (performance.now() - this.previewAt) / 1000 : Infinity) : age;
    const p = ls.anim === "none" || ls.animTime <= 0 ? 1 : Math.min(1, (animAge * 1000) / ls.animTime);
    const ease = 1 - (1 - p) ** 3;
    const back = p >= 1 ? 1 : 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
    let alpha = ls.opacity / 100;
    g.translate(cx, cy);
    if (ls.anim === "fade") alpha *= ease;
    if (ls.anim === "pop") {
      alpha *= Math.min(1, p * 3);
      const sc = 0.55 + 0.45 * back;
      g.scale(sc, sc);
    }
    if (ls.anim === "rise") {
      alpha *= ease;
      g.translate(0, (1 - ease) * fs * 0.9);
    }
    if (ls.anim === "slide") {
      alpha *= ease;
      g.translate(-(1 - ease) * W * 0.1, 0);
    }
    const unitP = (u: number, n: number) => {
      // words / type: each unit comes in over its share of the entrance
      if (ls.anim !== "words" && ls.anim !== "type") return 1;
      return Math.max(0, Math.min(1, p * n - u));
    };
    g.globalAlpha = alpha;

    // Box.
    if (boxed && ls.boxOpacity > 0) {
      g.save();
      if (ls.anim === "words" || ls.anim === "type") g.globalAlpha = alpha * Math.min(1, p * 4);
      g.fillStyle = rgba(ls.boxColor, ls.boxOpacity);
      const rad = (fs * ls.boxRadius) / 100;
      g.beginPath();
      if (ls.box === "box") g.roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(rad, bh / 2));
      else if (ls.box === "band") g.rect(-cx - 2, -bh / 2, W + 4, bh);
      else {
        rows.forEach((r, i) => {
          const y = -textH / 2 + lh * i;
          const h = lh + pad * 0.6;
          g.roundRect(rowX(r) - pad, y + (lh - h) / 2, r.w + pad * 2, h, Math.min(rad, h / 2));
        });
      }
      g.fill();
      g.restore();
    }

    // Text.
    const stroke = ls.strokeWidth > 0 ? (fs * ls.strokeWidth) / 100 : 0;
    const shadow = ls.shadowOpacity > 0 && (ls.shadowBlur > 0 || ls.shadowX !== 0 || ls.shadowY !== 0);
    const setShadow = (on: boolean) => {
      g.shadowColor = on ? rgba(ls.shadowColor, ls.shadowOpacity) : "transparent";
      g.shadowBlur = on ? (fs * ls.shadowBlur) / 100 : 0;
      g.shadowOffsetX = on ? (fs * ls.shadowX) / 100 : 0;
      g.shadowOffsetY = on ? (fs * ls.shadowY) / 100 : 0;
    };
    g.lineJoin = "round";
    g.miterLimit = 2;
    g.lineWidth = stroke * 2;
    g.strokeStyle = ls.strokeColor;
    const sung = ls.karaoke ? Math.min(1, age / (lineDur * 0.9)) * words.length : -1;
    const nUnits = ls.anim === "type" ? Math.max(1, chars) : words.length;

    rows.forEach((r, ri) => {
      const y = -textH / 2 + lh * (ri + 0.5);
      const x0 = rowX(r);
      let fill: string | CanvasGradient = ls.color;
      if (ls.gradient) {
        const gr = g.createLinearGradient(0, y - fs * 0.5, 0, y + fs * 0.5);
        gr.addColorStop(0, ls.color);
        gr.addColorStop(1, ls.color2);
        fill = gr;
      }
      for (const w of r.words) {
        let text = w.text;
        let a = 1;
        let dy = 0;
        if (ls.anim === "type") {
          const shown = Math.floor(p * nUnits + 0.0001) - w.c0;
          if (shown <= 0) continue;
          text = text.slice(0, shown);
        } else if (ls.anim === "words") {
          a = unitP(w.i, nUnits);
          if (a <= 0) continue;
          dy = (1 - (1 - (1 - a) ** 3)) * fs * 0.35;
        }
        g.globalAlpha = alpha * a;
        const lit = sung >= 0 && w.i + 0.5 <= sung;
        g.fillStyle = lit ? ls.karaokeColor : fill;
        if (stroke) {
          setShadow(shadow);
          g.strokeText(text, x0 + w.x, y + dy);
          setShadow(false);
          g.fillText(text, x0 + w.x, y + dy);
        } else {
          setShadow(shadow);
          g.fillText(text, x0 + w.x, y + dy);
        }
      }
    });
    g.restore();
    return true;
  }
}
