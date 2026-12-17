// Fast export: plays the song through an offline audio context that stops at
// every frame, so the same engine as the preview draws each one exactly, as
// fast as this computer can go. Frames are encoded here (WebCodecs), then the
// server adds the sound.
import { Visualizer, type Clip, type Settings, type Visual } from "./engine";
import type { LyricLine } from "./lyrics";
import type { ClipInfo, ClipPlan, Titles } from "./scene";
import type { SongSection } from "./song-analysis";

export type ExportJob = {
  song: AudioBuffer;
  from: number; // seconds
  to: number;
  width: number;
  height: number;
  fps: 30 | 60;
  fadeOut: boolean; // picture and sound ease out at the end (and the sound in, when starting mid-song)
  settings: Settings;
  lines: LyricLine[];
  clips: { info: ClipInfo; file: File; video: boolean }[];
  plan: ClipPlan;
  beats: number[];
  sections: SongSection[];
  titles: Titles;
  logo: HTMLImageElement | null;
  partImage: HTMLImageElement | null;
  fontFor: (id: string) => string;
  name: string;
  signal: AbortSignal;
  onProgress: (done: number, total: number) => void;
};

const STEP = 1 / 60; // the engine listens 60 times a second, whatever the frame rate
const WARM_UP = 1.5; // seconds of song heard before the first frame, so effects are already moving
const FADE = 1.2;

export const canExportFast = () =>
  typeof VideoEncoder !== "undefined" && typeof OfflineAudioContext !== "undefined" && "suspend" in OfflineAudioContext.prototype;

export async function exportVideo(job: ExportJob): Promise<Blob> {
  const { song, fps, width, height, signal } = job;
  const from = Math.max(0, job.from);
  const to = Math.min(song.duration, job.to);
  const frames = Math.max(1, Math.round((to - from) * fps));
  const perFrame = 60 / fps;
  const warm = Math.round(Math.min(WARM_UP, from) * 60);
  const steps = warm + (frames - 1) * perFrame;
  const startAt = from - warm * STEP;

  const config: VideoEncoderConfig = {
    codec: fps === 60 ? "avc1.64002a" : "avc1.640028",
    width,
    height,
    framerate: fps,
    bitrate: fps === 60 ? 15_000_000 : 10_000_000,
    latencyMode: "quality",
    avc: { format: "annexb" },
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error("This browser can't encode video this way. Use “Record in real time” instead.");

  const ac = new OfflineAudioContext(2, Math.ceil((steps * STEP + 0.5) * song.sampleRate), song.sampleRate);
  const source = ac.createBufferSource();
  source.buffer = song;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const vis = new Visualizer(canvas, null, job.settings, { ac, source });
  const parts: BlobPart[] = [];
  let failed: unknown = null;
  let lastStamp = -1;
  let reordered = false;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      parts.push(data);
      if (chunk.timestamp < lastStamp) reordered = true;
      lastStamp = chunk.timestamp;
    },
    error: (err) => {
      failed = err;
      encoder.dispatchEvent(new Event("dequeue")); // so nothing waits on it for ever
    },
  });

  const opened: Clip[] = [];
  try {
    encoder.configure(config);
    for (const c of job.clips) opened.push({ ...c.info, el: await openVisual(c.file, c.video) });
    vis.clips = opened;
    vis.plan = job.plan;
    vis.beats = job.beats;
    vis.sections = job.sections;
    vis.titles = job.titles;
    vis.logo = job.logo;
    vis.partImage = job.partImage;
    vis.lines = job.lines;
    vis.fontFor = job.fontFor;
    vis.onMilkdropPreset = (name) => (vis.settings = { ...vis.settings, mdPreset: name });
    vis.span = [from, to];
    await vis.prepareOffline();
    source.start(0, startAt);

    let reached = steps > 0 ? ac.suspend(STEP) : null;
    const rendered = ac.startRendering();
    rendered.catch(() => {});
    for (let i = 0; i <= steps; i++) {
      if (i > 0) {
        await reached;
        // Book the next stop before letting the song move on.
        reached = i < steps ? ac.suspend((i + 1) * STEP) : null;
      }
      signal.throwIfAborted();
      if (failed) throw failed;
      const t = startAt + i * STEP;
      vis.step(t, STEP);
      const k = (i - warm) / perFrame;
      if (k >= 0 && Number.isInteger(k)) {
        vis.blackout = job.fadeOut ? Math.max(0, 1 - (to - t - 1 / fps) / FADE) : 0;
        await vis.frameAt(1 / fps);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((k * 1e6) / fps), duration: Math.round(1e6 / fps) });
        encoder.encode(frame, { keyFrame: k % (fps * 2) === 0 });
        frame.close();
        // An event, not a timer: browsers slow timers right down in a hidden window.
        while (encoder.encodeQueueSize > 6) await new Promise((r) => encoder.addEventListener("dequeue", r, { once: true }));
        job.onProgress(k + 1, frames);
      }
      if (i > 0 && i < steps) void ac.resume();
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally {
    if (encoder.state !== "closed") encoder.close();
    for (const c of opened) closeVisual(c.el);
    vis.dispose();
  }

  const body = new FormData();
  body.append("video", new Blob(parts, { type: "video/h264" }), "video.h264");
  body.append("audio", wavOf(song, from, frames / fps, job.fadeOut), "audio.wav");
  body.append("fps", String(fps));
  body.append("reordered", reordered ? "1" : "");
  body.append("name", job.name);
  const res = await fetch("/api/beat-pulse/mux", { method: "POST", body, signal });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || "The MP4 couldn't be put together.");
  return res.blob();
}

function openVisual(file: File, video: boolean): Promise<Visual> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const fail = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`“${file.name}” couldn't be opened.`));
    };
    if (video) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.onloadeddata = () => resolve(v);
      v.onerror = fail;
      v.src = url;
    } else {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = fail;
      img.src = url;
    }
  });
}
function closeVisual(el: Visual) {
  const url = el.src;
  el.onerror = null;
  el.removeAttribute("src");
  if (el instanceof HTMLVideoElement) el.load();
  URL.revokeObjectURL(url);
}

/** A stretch of the song as a 16-bit stereo WAV. */
function wavOf(song: AudioBuffer, from: number, length: number, fadeOut: boolean): Blob {
  const sr = song.sampleRate;
  const first = Math.round(from * sr);
  const n = Math.round(length * sr);
  const L = song.getChannelData(0);
  const R = song.numberOfChannels > 1 ? song.getChannelData(1) : L;
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + n * 4, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 2, true);
  out.setUint32(24, sr, true);
  out.setUint32(28, sr * 4, true);
  out.setUint16(32, 4, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, n * 4, true);
  // Starting mid-song gets a very short fade-in, so there's no click.
  const fadeIn = from > 0 ? (fadeOut ? 0.15 : 0.01) * sr : 0;
  const tail = (fadeOut ? FADE : 0.01) * sr;
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, fadeIn ? i / fadeIn : 1, (n - i) / tail);
    for (const [c, d] of [L, R].entries()) {
      const v = Math.max(-1, Math.min(1, (d[first + i] ?? 0) * g));
      out.setInt16(44 + i * 4 + c * 2, v * 32767, true);
    }
  }
  return new Blob([out.buffer as ArrayBuffer], { type: "audio/wav" });
}
