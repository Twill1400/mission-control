"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  EFFECTS,
  SOURCES,
  Visualizer,
  type EffectId,
  type EffectSetting,
  type CardShape,
  type Layout,
  type LyricPos,
  type MilkdropStatus,
  type Settings,
  type Source,
} from "@/lib/beat-pulse/engine";
import type { SpectrumSettings } from "@/lib/beat-pulse/spectrum";
import SpectrumPanel from "./SpectrumPanel";
import { parseLrc, stringifyLrc } from "@/lib/beat-pulse/lyrics";
import {
  BUILT_INS,
  DEFAULTS,
  cleanName,
  copyName,
  loadLast,
  loadUserPresets,
  presetFromJson,
  presetToJson,
  sameSettings,
  saveLast,
  saveUserPresets,
  type Preset,
} from "@/lib/beat-pulse/presets";

type Aspect = "1:1" | "9:16" | "16:9";
const DIMS: Record<Aspect, [number, number]> = { "1:1": [1080, 1080], "9:16": [1080, 1920], "16:9": [1920, 1080] };
const LANGS = [
  ["en", "English"],
  ["es", "Spanish"],
  ["auto", "Detect"],
] as const;

type Job = { phase: "idle" | "working" | "done" | "error"; msg: string };
type Export = { phase: "idle" | "recording" | "converting" | "ready" | "error"; url?: string; name?: string; msg?: string };

const SOURCE_LABEL: Record<Source, string> = { kick: "Kick", snare: "Snare", hats: "Hi-hats", volume: "Volume" };
const EFFECT_LABEL: Record<EffectId, string> = {
  zoom: "Zoom punch",
  breathe: "Breathe",
  tilt: "Tilt",
  shake: "Shake",
  flash: "Flash",
  particles: "Particles",
  glow: "Glow",
  rgb: "RGB split",
  glitch: "Glitch",
  blur: "Motion blur",
};
const MOTION_FX = EFFECTS.slice(0, 6);
const LOOK_FX = EFFECTS.slice(6);

const display = { fontFamily: "var(--font-bp-display), var(--font-bp-body), sans-serif" };
const h2 = "m-0 text-[13px] font-medium uppercase tracking-[0.08em] text-[#A3A7B0]";
const card = "flex flex-col gap-4 rounded-2xl border border-[#2A2D35] bg-[#17191E] p-5";
const pill = (on: boolean) =>
  `min-h-11 cursor-pointer rounded-[10px] border text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
    on ? "border-[#F3F1EC] bg-[#F3F1EC] text-[#0E0F12]" : "border-[#3A3E48] bg-transparent text-[#F3F1EC]"
  }`;
const fileBox =
  "relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-[#3A3E48] px-3.5 py-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#FF6A3D]";

function baseName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-") || "beat-pulse";
}

export default function Studio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const meterRefs = useRef<Partial<Record<Source, HTMLSpanElement | null>>>({});
  const visRef = useRef<Visualizer | null>(null);
  const jobAbort = useRef<AbortController | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);

  // This component only renders in the browser (see page.tsx), so storage is safe to read here.
  const [initial] = useState(loadLast);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [presetName, setPresetName] = useState(initial.presetName);
  const [userPresets, setUserPresets] = useState<Preset[]>(loadUserPresets);
  const [newName, setNewName] = useState("");
  const [mdStatus, setMdStatus] = useState<MilkdropStatus>({ state: "off" });
  const [presetMsg, setPresetMsg] = useState("");
  const [aspect, setAspect] = useState<Aspect>("1:1");
  const [imageName, setImageName] = useState("");
  const [song, setSong] = useState<{ url: string; name: string; file: File } | null>(null);
  const [lyrics, setLyricsState] = useState("");
  const [language, setLanguage] = useState("en");
  const [job, setJob] = useState<Job>({ phase: "idle", msg: "" });
  const [elapsed, setElapsed] = useState(0);
  const [bpm, setBpm] = useState(0);
  const [exp, setExp] = useState<Export>({ phase: "idle" });
  const [status, setStatus] = useState("Add an image or video and a song, then press play.");

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const patchSpec = useCallback(
    (p: Partial<SpectrumSettings>) => setSettings((s) => ({ ...s, spec: { ...s.spec, ...p } })),
    [],
  );

  // Remember the current look between visits.
  useEffect(() => {
    saveLast(settings, presetName);
  }, [settings, presetName]);

  const allPresets: Preset[] = [...BUILT_INS, ...userPresets];
  const current = allPresets.find((p) => p.name === presetName);
  const edited = !current || !sameSettings(current.settings, settings);

  function applyPreset(p: Preset) {
    setSettings(p.settings);
    setPresetName(p.name);
    setPresetMsg("");
  }

  function storeUserPresets(list: Preset[]) {
    setUserPresets(list);
    saveUserPresets(list);
  }

  function savePreset() {
    const name = cleanName(newName);
    if (!name) return setPresetMsg("Type a name for this look first.");
    if (BUILT_INS.some((b) => b.name.toLowerCase() === name.toLowerCase()))
      return setPresetMsg("That name is used by a built-in look. Pick another.");
    const replaced = userPresets.some((p) => p.name === name);
    storeUserPresets([...userPresets.filter((p) => p.name !== name), { name, settings }]);
    setPresetName(name);
    setNewName("");
    setPresetMsg(replaced ? `Updated “${name}”.` : `Saved “${name}”.`);
  }

  /** Saves the current look as a new one of your own, named "… copy". */
  function duplicateLook() {
    const taken = (n: string) => allPresets.some((x) => x.name.toLowerCase() === n.toLowerCase());
    const name = copyName(presetName, taken);
    storeUserPresets([...userPresets, { name, settings }]);
    setPresetName(name);
    setPresetMsg(`Made “${name}”.`);
  }

  /** Throws away edits and goes back to the look as it was saved. */
  function revertLook() {
    if (!current) return;
    applyPreset(current);
    setPresetMsg(`Back to “${current.name}” as saved.`);
  }

  function deletePreset(name: string) {
    storeUserPresets(userPresets.filter((p) => p.name !== name));
    setPresetMsg(`Deleted “${name}”.`);
  }

  function exportPreset() {
    const name = edited ? `${presetName} (edited)` : presetName;
    const blob = new Blob([presetToJson({ name, settings })], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "beat-pulse"}.beatpulse.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPresetMsg(`Exported “${name}”.`);
  }

  async function importPreset(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 200_000) return setPresetMsg("That file is too big to be a preset.");
    try {
      const p = presetFromJson(await f.text(), f.name.replace(/(\.beatpulse)?\.json$/i, ""));
      let name = p.name;
      const taken = (n: string) => allPresets.some((x) => x.name.toLowerCase() === n.toLowerCase());
      for (let i = 2; taken(name); i++) name = `${p.name} ${i}`;
      storeUserPresets([...userPresets, { name, settings: p.settings }]);
      applyPreset({ name, settings: p.settings });
      setPresetMsg(`Imported “${name}”.`);
    } catch (err) {
      setPresetMsg(err instanceof Error ? err.message : "Could not read that file.");
    }
  }
  const setFx = (id: EffectId, patch: Partial<EffectSetting>) =>
    setSettings((s) => ({ ...s, effects: { ...s.effects, [id]: { ...s.effects[id], ...patch } } }));

  // Engine lifecycle.
  useEffect(() => {
    const vis = new Visualizer(canvasRef.current!, audioRef.current!, DEFAULTS);
    vis.meters = meterRefs.current;
    vis.onBpm = setBpm;
    vis.onMilkdrop = setMdStatus;
    vis.onMilkdropPreset = (name) => setSettings((s) => ({ ...s, mdPreset: name }));
    vis.start();
    visRef.current = vis;
    return () => vis.destroy();
  }, []);
  useEffect(() => {
    if (visRef.current) visRef.current.settings = settings;
  }, [settings]);
  useEffect(() => {
    if (visRef.current) visRef.current.lines = parseLrc(lyrics);
  }, [lyrics]);

  // Elapsed-seconds counter while Whisper works.
  useEffect(() => {
    if (job.phase !== "working") return;
    const started = Date.now();
    const id = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, [job.phase]);

  const transcribe = useCallback(async (file: File, lang: string) => {
    jobAbort.current?.abort();
    const ctl = new AbortController();
    jobAbort.current = ctl;
    setElapsed(0);
    setJob({ phase: "working", msg: "Listening for lyrics" });
    try {
      const body = new FormData();
      body.append("audio", file);
      body.append("language", lang);
      const res = await fetch("/api/beat-pulse/transcribe", { method: "POST", body, signal: ctl.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Transcription failed.");
      const text = stringifyLrc(data.lines);
      setLyricsState(text);
      setJob({
        phase: "done",
        msg: data.lines.length
          ? `Found ${data.lines.length} lines. Fix any misheard words below.`
          : "No sung words were found. Paste lyrics below instead.",
      });
    } catch (err) {
      if (ctl.signal.aborted) return;
      setJob({ phase: "error", msg: err instanceof Error ? err.message : "Transcription failed." });
    }
  }, []);

  function onVisual(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const isVideo = f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
    const url = URL.createObjectURL(f);
    const show = (v: HTMLImageElement | HTMLVideoElement) => {
      const old = visRef.current?.visual;
      if (visRef.current) visRef.current.visual = v;
      if (old instanceof HTMLVideoElement) old.pause();
      if (old) URL.revokeObjectURL(old.src);
    };
    const fail = () => {
      URL.revokeObjectURL(url);
      setImageName("");
      setStatus(`Couldn't open “${f.name}”. Try a JPG, PNG, MP4 or MOV.`);
    };
    if (isVideo) {
      // Muted: the song is the sound. The engine plays it in time with the song.
      const v = document.createElement("video");
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = "auto";
      v.onloadeddata = () => show(v);
      v.onerror = fail;
      v.src = url;
      setImageName(`${f.name} (video)`);
    } else {
      const img = new Image();
      img.onload = () => show(img);
      img.onerror = fail;
      img.src = url;
      setImageName(f.name);
    }
  }

  function onSong(e: React.ChangeEvent<HTMLInputElement>) {
    if (recRef.current) stopRecording();
    const f = e.target.files?.[0];
    if (!f) return;
    if (song) URL.revokeObjectURL(song.url);
    setSong({ url: URL.createObjectURL(f), name: f.name, file: f });
    setLyricsState("");
    visRef.current?.resetSong();
    setStatus("Song loaded. Press play while the lyrics are being found.");
    void transcribe(f, language);
  }

  function tapSync() {
    const audio = audioRef.current;
    if (!audio || !song) return setStatus("Add a song first, then press play.");
    const ls = parseLrc(lyrics);
    const i = ls.findIndex((l) => l.t == null && l.text);
    if (i < 0) return setStatus(ls.length ? "Every line already has a time." : "Paste lyrics into the box first.");
    ls[i] = { ...ls[i], t: audio.currentTime };
    setLyricsState(stringifyLrc(ls));
  }

  function resetSync() {
    setLyricsState(stringifyLrc(parseLrc(lyrics).map((l) => ({ t: null, text: l.text }))));
    if (audioRef.current) audioRef.current.currentTime = 0;
  }

  async function startRecording() {
    const audio = audioRef.current;
    const vis = visRef.current;
    if (!audio || !vis || !song) return setStatus("Add a song first.");
    let session;
    try {
      session = vis.record();
    } catch (err) {
      return setStatus(err instanceof Error ? err.message : "Recording is not available.");
    }
    recRef.current = session;
    if (exp.url) URL.revokeObjectURL(exp.url);
    setExp({ phase: "recording" });
    setStatus("Recording. It stops when the song ends, or press Stop.");
    audio.currentTime = 0;
    try {
      await audio.play();
    } catch {
      session.stop();
      setStatus("The song couldn't start playing, so recording stopped.");
    }
    const raw = await session.done;
    recRef.current = null;
    setExp({ phase: "converting" });
    setStatus("Making the MP4…");
    const name = `${baseName(song.name)}-pulse`;
    try {
      const body = new FormData();
      body.append("video", raw, raw.type.includes("mp4") ? "in.mp4" : "in.webm");
      body.append("name", name);
      const res = await fetch("/api/beat-pulse/convert", { method: "POST", body });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || "Conversion failed.");
      const mp4 = await res.blob();
      setExp({ phase: "ready", url: URL.createObjectURL(mp4), name: `${name}.mp4`, msg: `${(mp4.size / 1048576).toFixed(1)} MB MP4` });
      setStatus("Your MP4 is ready.");
    } catch (err) {
      // Fall back to the browser's own recording so nothing is lost.
      const ext = raw.type.includes("mp4") ? "mp4" : "webm";
      setExp({
        phase: "error",
        url: URL.createObjectURL(raw),
        name: `${name}.${ext}`,
        msg: `${err instanceof Error ? err.message : "Conversion failed."} You can still download the original ${ext.toUpperCase()}.`,
      });
      setStatus("The MP4 step failed.");
    }
  }

  function stopRecording() {
    recRef.current?.stop();
    audioRef.current?.pause();
  }

  const fxRows = (title: string, ids: EffectId[]) => (
            <div className="flex flex-col gap-1">
              <div className="grid grid-cols-[1fr_96px] gap-2 text-xs text-[#A3A7B0]">
                <span>{title}</span>
                <span>Reacts to</span>
              </div>
              {ids.map((id) => {
                const fx = settings.effects[id];
                return (
                  <div key={id} className="grid grid-cols-[1fr_96px] items-center gap-2 border-b border-[#2A2D35] py-2 last:border-b-0">
                    <label className="flex flex-col gap-0.5 text-sm">
                      <span className="flex justify-between">
                        {EFFECT_LABEL[id]}
                        <span className="text-[#A3A7B0]">{fx.amount ? fx.amount : "Off"}</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={fx.amount}
                        onChange={(e) => setFx(id, { amount: +e.target.value })}
                        className="h-7 w-full accent-[#FF6A3D]"
                      />
                    </label>
                    <label className="sr-only" htmlFor={`src-${id}`}>
                      {EFFECT_LABEL[id]} reacts to
                    </label>
                    <select
                      id={`src-${id}`}
                      value={fx.source}
                      onChange={(e) => setFx(id, { source: e.target.value as Source })}
                      className="min-h-10 rounded-lg border border-[#3A3E48] bg-[#0E0F12] px-2 text-[13px] text-[#F3F1EC]"
                    >
                      {SOURCES.map((src) => (
                        <option key={src} value={src}>
                          {SOURCE_LABEL[src]}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
  );

  const ls = parseLrc(lyrics);
  const next = ls.find((l) => l.t == null && l.text);
  const nextLine = !lyrics.trim() ? "Paste lyrics first" : next ? `Next: ${next.text}` : "All lines timed";
  const [cw, ch] = DIMS[aspect];
  const recording = exp.phase === "recording";

  return (
    <main className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-6 pb-12 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <Link href="/" className="text-[13px] text-[#A3A7B0] hover:text-[#F3F1EC]">
            ← Mission Control
          </Link>
          <h1 className="m-0 text-[40px] font-bold tracking-[-0.02em]" style={display}>
            Beat Pulse
          </h1>
          <p className="m-0 text-[15px] text-[#A3A7B0]">
            Add a song and an image or video. It pulses on every kick drum, lyrics fill in by themselves, and you export
            an MP4.
          </p>
        </div>
        <div className="flex items-center gap-5 text-[13px] text-[#A3A7B0]">
          {SOURCES.map((src) => (
            <span key={src} className="flex items-center gap-2">
              {SOURCE_LABEL[src]}
              <span
                ref={(el) => {
                  meterRefs.current[src] = el;
                }}
                className="inline-block size-3.5 rounded-full opacity-20"
                style={{ background: settings.accent }}
              />
            </span>
          ))}
          <span className="flex items-baseline gap-1.5">
            BPM
            <span className="min-w-10 text-[22px] font-bold text-[#F3F1EC]" style={display}>
              {bpm || "—"}
            </span>
          </span>
        </div>
      </header>

      <div className="flex flex-wrap items-start gap-6">
        <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
          <div className="flex h-[560px] items-center justify-center overflow-hidden rounded-2xl border border-[#2A2D35] bg-[#08090B] p-4">
            <canvas
              ref={canvasRef}
              width={cw}
              height={ch}
              role="img"
              aria-label="Visualizer preview"
              className="block max-h-full max-w-full rounded-lg"
            />
          </div>
          <audio
            ref={audioRef}
            src={song?.url}
            controls
            className="h-11 w-full"
            onPlay={() => visRef.current?.ensureAudio()}
            onEnded={stopRecording}
            onPause={() => {
              if (recRef.current) stopRecording();
            }}
          />
          <p className="m-0 text-[13px] text-[#A3A7B0]" aria-live="polite">
            {status}
          </p>

          <div className={`${card} mt-2`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={h2} style={display}>
                Lyrics
              </h2>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="size-[18px] accent-[#FF6A3D]"
                  checked={settings.showLyrics}
                  onChange={(e) => set("showLyrics", e.target.checked)}
                />
                Show lyrics on video
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[#0E0F12] px-3.5 py-3 text-sm" aria-live="polite">
              {job.phase === "working" && (
                <span className="inline-block size-2.5 animate-pulse rounded-full" style={{ background: settings.accent }} />
              )}
              <span className={`flex-1 ${job.phase === "error" ? "text-[#FF8A80]" : ""}`}>
                {job.phase === "idle" && "Lyrics are found automatically when you add a song."}
                {job.phase === "working" && `Listening for lyrics… ${elapsed}s (about a quarter of the song's length)`}
                {(job.phase === "done" || job.phase === "error") && job.msg}
              </span>
              <label className="flex items-center gap-2 text-[13px] text-[#A3A7B0]">
                Language
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="min-h-9 rounded-lg border border-[#3A3E48] bg-[#17191E] px-2 text-[#F3F1EC]"
                >
                  {LANGS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {song && job.phase !== "working" && (
                <button
                  type="button"
                  onClick={() => transcribe(song.file, language)}
                  className="min-h-9 cursor-pointer rounded-lg border border-[#3A3E48] px-3 text-[13px] font-semibold"
                >
                  Find lyrics again
                </button>
              )}
              {job.phase === "working" && (
                <button
                  type="button"
                  onClick={() => {
                    jobAbort.current?.abort();
                    setJob({ phase: "idle", msg: "" });
                  }}
                  className="min-h-9 cursor-pointer rounded-lg border border-[#3A3E48] px-3 text-[13px] font-semibold"
                >
                  Cancel
                </button>
              )}
            </div>

            <label className="flex flex-col gap-1.5 text-sm">
              Lyrics, one line each. Fix any misheard word here.
              <textarea
                rows={10}
                value={lyrics}
                onChange={(e) => setLyricsState(e.target.value)}
                placeholder="Lyrics appear here after you add a song, or paste your own"
                spellCheck={false}
                className="w-full resize-y rounded-[10px] border border-[#3A3E48] bg-[#0E0F12] px-3 py-2.5 font-mono text-[13px] leading-[1.55] text-[#F3F1EC]"
              />
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={tapSync}
                className="flex min-h-12 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border bg-transparent px-3 py-1.5 text-sm font-semibold"
                style={{ borderColor: settings.accent }}
              >
                Tap: next line starts now
                <span className="max-w-full truncate text-xs font-normal text-[#A3A7B0]">{nextLine}</span>
              </button>
              <button
                type="button"
                onClick={resetSync}
                className="min-h-12 cursor-pointer rounded-xl border border-[#3A3E48] bg-transparent text-sm font-semibold"
              >
                Reset timing and restart song
              </button>
            </div>
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
              <div className="grid grid-cols-3 gap-1.5">
                {(["top", "middle", "bottom"] as LyricPos[]).map((p) => (
                  <button key={p} type="button" aria-pressed={settings.lyricPos === p} onClick={() => set("lyricPos", p)} className={pill(settings.lyricPos === p)}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </button>
                ))}
              </div>
              <label className="flex flex-col gap-1 text-sm">
                <span className="flex justify-between">
                  Text size <span className="text-[#A3A7B0]">{settings.lyricSize}</span>
                </span>
                <input
                  type="range"
                  min={3}
                  max={10}
                  step={0.5}
                  value={settings.lyricSize}
                  onChange={(e) => set("lyricSize", +e.target.value)}
                  className="h-7 w-full accent-[#FF6A3D]"
                />
              </label>
            </div>
          </div>
        </section>

        <aside className={`${card} min-w-0 flex-[1_1_320px] gap-5`}>
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={h2} style={display}>
                Presets
              </h2>
              <span className="truncate text-xs text-[#A3A7B0]">
                Now: {presetName}
                {edited ? " (edited)" : ""}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BUILT_INS.map((p) => {
                const on = p.name === presetName && !edited;
                return (
                  <button
                    key={p.name}
                    type="button"
                    aria-pressed={on}
                    title={p.description}
                    onClick={() => applyPreset(p)}
                    className={`flex min-h-11 cursor-pointer flex-col items-start justify-center rounded-[10px] border px-3 py-2 text-left ${
                      on ? "border-[#F3F1EC] bg-[#F3F1EC] text-[#0E0F12]" : "border-[#3A3E48] bg-transparent text-[#F3F1EC]"
                    }`}
                  >
                    <span className="text-[13px] font-semibold">{p.name}</span>
                    <span className={`text-[11px] leading-tight ${on ? "text-[#3A3E48]" : "text-[#A3A7B0]"}`}>{p.description}</span>
                  </button>
                );
              })}
            </div>

            {userPresets.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-[#A3A7B0]">Your looks</span>
                {userPresets.map((p) => {
                  const on = p.name === presetName && !edited;
                  return (
                    <div key={p.name} className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => applyPreset(p)}
                        className={`min-h-10 flex-1 cursor-pointer truncate rounded-[10px] border px-3 text-left text-[13px] font-semibold ${
                          on ? "border-[#F3F1EC] bg-[#F3F1EC] text-[#0E0F12]" : "border-[#3A3E48] bg-transparent text-[#F3F1EC]"
                        }`}
                      >
                        {p.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${p.name}`}
                        onClick={() => deletePreset(p.name)}
                        className="flex size-10 cursor-pointer items-center justify-center rounded-[10px] border border-[#3A3E48] text-[#A3A7B0] hover:text-[#F3F1EC]"
                      >
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 7h16" />
                          <path d="M10 11v6M14 11v6" />
                          <path d="M6 7l1 13h10l1-13" />
                          <path d="M9 7V4h6v3" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                savePreset();
              }}
            >
              <label className="sr-only" htmlFor="preset-name">
                Name for this look
              </label>
              <input
                id="preset-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={40}
                placeholder="Name this look"
                className="min-h-10 min-w-0 flex-1 rounded-[10px] border border-[#3A3E48] bg-[#0E0F12] px-3 text-sm text-[#F3F1EC]"
              />
              <button type="submit" className="min-h-10 cursor-pointer rounded-[10px] border-0 px-4 text-sm font-bold text-[#0E0F12]" style={{ background: settings.accent }}>
                Save
              </button>
            </form>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={duplicateLook} className="min-h-10 cursor-pointer rounded-[10px] border border-[#3A3E48] text-[13px] font-semibold">
                Duplicate look
              </button>
              <button
                type="button"
                onClick={revertLook}
                disabled={!current || !edited}
                className="min-h-10 cursor-pointer rounded-[10px] border border-[#3A3E48] text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-40"
              >
                Undo edits
              </button>
              <button type="button" onClick={exportPreset} className="min-h-10 cursor-pointer rounded-[10px] border border-[#3A3E48] text-[13px] font-semibold">
                Export look
              </button>
              <label className="relative flex min-h-10 cursor-pointer items-center justify-center rounded-[10px] border border-[#3A3E48] text-[13px] font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#FF6A3D]">
                Import look
                <input type="file" accept=".json,application/json" onChange={importPreset} className="absolute size-px opacity-0" />
              </label>
            </div>
            {presetMsg && (
              <p className="m-0 text-[13px] text-[#A3A7B0]" aria-live="polite">
                {presetMsg}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2.5">
            <h2 className={h2} style={display}>
              Inputs
            </h2>
            <label className={fileBox}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <circle cx="9" cy="9" r="2" />
                <path d="M21 15l-5-5L5 21" />
              </svg>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[15px] font-semibold">Image or video</span>
                <span className="truncate text-[13px] text-[#A3A7B0]">{imageName || "Choose a JPG, PNG, MP4 or MOV"}</span>
              </span>
              <input type="file" accept="image/*,video/*" onChange={onVisual} className="absolute size-px opacity-0" />
            </label>
            <label className={fileBox}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[15px] font-semibold">Song</span>
                <span className="truncate text-[13px] text-[#A3A7B0]">{song?.name || "Choose an MP3, WAV, M4A, or a video's sound"}</span>
              </span>
              <input type="file" accept="audio/*,video/*" onChange={onSong} className="absolute size-px opacity-0" />
            </label>
          </div>

          <div className="flex flex-col gap-2.5">
            <h2 className={h2} style={display}>
              Format
            </h2>
            {recording && <p className="m-0 -mt-1 text-xs text-[#A3A7B0]">Locked while recording. Stop the recording to change it.</p>}
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["1:1", "Square"],
                  ["9:16", "Story"],
                  ["16:9", "Wide"],
                ] as [Aspect, string][]
              ).map(([id, name]) => (
                <button key={id} type="button" aria-pressed={aspect === id} onClick={() => setAspect(id)} className={pill(aspect === id)} disabled={recording}>
                  {name} {id}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className={h2} style={display}>
              Layers
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["card", "Card on blur"],
                  ["fill", "Full frame"],
                ] as [Layout, string][]
              ).map(([id, name]) => (
                <button key={id} type="button" aria-pressed={settings.layout === id} onClick={() => set("layout", id)} className={pill(settings.layout === id)}>
                  {name}
                </button>
              ))}
            </div>
            {settings.layout === "card" && (
              <div className="flex flex-col gap-1.5 text-sm">
                <span>Card shape</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["frame", `Match ${aspect}`],
                      ["square", "Square"],
                      ["image", "Image's own"],
                    ] as [CardShape, string][]
                  ).map(([id, name]) => (
                    <button key={id} type="button" aria-pressed={settings.cardShape === id} onClick={() => set("cardShape", id)} className={pill(settings.cardShape === id)}>
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {settings.layout === "card" &&
              (
                [
                  ["cardSize", "Card size", 30, 95, "%"],
                  ["cardRadius", "Corner rounding", 0, 50, ""],
                  ["bgBlur", "Background blur", 0, 100, ""],
                  ["bgDim", "Background darkness", 0, 90, ""],
                  ["bgDrift", "Background drift", 0, 100, ""],
                ] as const
              ).map(([k, label, min, max, unit]) => (
                <label key={k} className="flex flex-col gap-1 text-sm">
                  <span className="flex justify-between">
                    {label}
                    <span className="text-[#A3A7B0]">
                      {settings[k]}
                      {unit}
                    </span>
                  </span>
                  <input type="range" min={min} max={max} value={settings[k]} onChange={(e) => set(k, +e.target.value)} className="h-7 w-full accent-[#FF6A3D]" />
                </label>
              ))}
            <div className="flex flex-col gap-3 rounded-xl bg-[#0E0F12] p-3.5">
              <label className="flex min-h-8 cursor-pointer items-center gap-2.5 text-sm font-semibold">
                <input type="checkbox" className="size-[18px] accent-[#FF6A3D]" checked={settings.md} onChange={(e) => set("md", e.target.checked)} />
                MilkDrop background
              </label>
              <p className="m-0 text-xs leading-normal text-[#A3A7B0]" aria-live="polite">
                {!settings.md && "Classic trippy visuals that react to the song, behind your image (or over it in Full frame)."}
                {settings.md && mdStatus.state !== "ready" && mdStatus.state !== "error" && "Loading MilkDrop…"}
                {settings.md && mdStatus.state === "error" && <span className="text-[#FF8A80]">{mdStatus.message}</span>}
                {settings.md && mdStatus.state === "ready" && `${mdStatus.names.length} presets. They react most once the song is playing.`}
              </p>
              {settings.md && mdStatus.state === "ready" && (
                <>
                  <label className="flex flex-col gap-1 text-sm">
                    Preset
                    <select
                      value={mdStatus.names.includes(settings.mdPreset) ? settings.mdPreset : mdStatus.names[0]}
                      onChange={(e) => set("mdPreset", e.target.value)}
                      className="min-h-10 w-full rounded-lg border border-[#3A3E48] bg-[#17191E] px-2 text-[13px] text-[#F3F1EC]"
                    >
                      {mdStatus.names.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["Previous", -1],
                        ["Random", 0],
                        ["Next", 1],
                      ] as const
                    ).map(([label, step]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          const names = mdStatus.names;
                          const i = Math.max(0, names.indexOf(settings.mdPreset));
                          const next =
                            step === 0
                              ? names[Math.floor(Math.random() * names.length)]
                              : names[(i + step + names.length) % names.length];
                          set("mdPreset", next);
                        }}
                        className="min-h-10 cursor-pointer rounded-[10px] border border-[#3A3E48] text-[13px] font-semibold"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {settings.md &&
                (
                  [
                    ["mdOpacity", "Strength", 0, 100, 1, ""],
                    ["mdCycle", "Change preset every", 0, 120, 5, " s"],
                    ["mdBlend", "Cross-fade", 0, 10, 0.5, " s"],
                  ] as const
                ).map(([k, label, min, max, step, unit]) => (
                  <label key={k} className="flex flex-col gap-1 text-sm">
                    <span className="flex justify-between">
                      {label}
                      <span className="text-[#A3A7B0]">
                        {k === "mdCycle" && settings.mdCycle === 0 ? "Never" : `${settings[k]}${unit}`}
                      </span>
                    </span>
                    <input type="range" min={min} max={max} step={step} value={settings[k]} onChange={(e) => set(k, +e.target.value)} className="h-7 w-full accent-[#FF6A3D]" />
                  </label>
                ))}
            </div>
          </div>

          <div className="flex flex-col gap-3.5">
            <h2 className={h2} style={display}>
              Pulse
            </h2>
            {(
              [
                ["master", "Master intensity", 0, 150, 1, "%"],
                ["sensitivity", "Hit sensitivity", 0, 100, 1, ""],
              ] as const
            ).map(([k, label, min, max, step, unit]) => (
              <label key={k} className="flex flex-col gap-1 text-sm">
                <span className="flex justify-between">
                  {label}
                  <span className="text-[#A3A7B0]">
                    {settings[k]}
                    {unit}
                  </span>
                </span>
                <input type="range" min={min} max={max} step={step} value={settings[k]} onChange={(e) => set(k, +e.target.value)} className="h-7 w-full accent-[#FF6A3D]" />
              </label>
            ))}

            <div className="flex flex-col gap-3 rounded-xl bg-[#0E0F12] p-3.5">
              <span className="text-sm font-semibold">Motion feel</span>
              {(
                [
                  ["snap", "Snap", 0, 100, 1, "", "How fast effects hit their peak"],
                  ["release", "Release", 60, 1000, 10, " ms", "How long a hit takes to fade"],
                  ["bounce", "Bounce", 0, 100, 1, "", "How much effects overshoot and wobble"],
                ] as const
              ).map(([k, label, min, max, step, unit, hint]) => (
                <label key={k} className="flex flex-col gap-0.5 text-sm">
                  <span className="flex justify-between">
                    {label}
                    <span className="text-[#A3A7B0]">
                      {settings[k]}
                      {unit}
                    </span>
                  </span>
                  <span className="text-xs text-[#A3A7B0]">{hint}</span>
                  <input type="range" min={min} max={max} step={step} value={settings[k]} onChange={(e) => set(k, +e.target.value)} className="h-7 w-full accent-[#FF6A3D]" />
                </label>
              ))}
            </div>

            {fxRows("Motion effects", MOTION_FX)}
            {fxRows("Look effects", LOOK_FX)}
            <label className="flex flex-col gap-1 text-sm">
              <span className="flex justify-between">
                Film grain <span className="text-[#A3A7B0]">{settings.grain ? settings.grain : "Off"}</span>
              </span>
              <input type="range" min={0} max={100} value={settings.grain} onChange={(e) => set("grain", +e.target.value)} className="h-7 w-full accent-[#FF6A3D]" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="flex justify-between">
                Vignette <span className="text-[#A3A7B0]">{settings.vignette ? settings.vignette : "Off"}</span>
              </span>
              <input type="range" min={0} max={100} value={settings.vignette} onChange={(e) => set("vignette", +e.target.value)} className="h-7 w-full accent-[#FF6A3D]" />
            </label>
            <div className="flex flex-col gap-2 text-sm">
              <label className="flex items-center justify-between gap-2.5">
                Background
                <input type="color" value={settings.bg} onChange={(e) => set("bg", e.target.value)} className="h-8 w-11 rounded-md border border-[#3A3E48] bg-transparent p-0" />
              </label>
              <label className="flex items-center justify-between gap-2.5">
                Accent
                <input type="color" value={settings.accent} onChange={(e) => set("accent", e.target.value)} className="h-8 w-11 rounded-md border border-[#3A3E48] bg-transparent p-0" />
              </label>
            </div>
          </div>

          <div className="border-t border-[#2A2D35] pt-4">
            <SpectrumPanel spec={settings.spec} patch={patchSpec} frame={[cw, ch]} accent={settings.accent} />
          </div>

          <div className="flex flex-col gap-2.5 border-t border-[#2A2D35] pt-4">
            <h2 className={h2} style={display}>
              Export
            </h2>
            {recording ? (
              <button type="button" onClick={stopRecording} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F3F1EC] bg-transparent text-[15px] font-bold">
                <span className="size-3 rounded-sm bg-[#F3F1EC]" />
                Stop recording
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={exp.phase === "converting"}
                className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-0 text-[15px] font-bold text-[#0E0F12] disabled:cursor-wait disabled:opacity-60"
                style={{ background: settings.accent }}
              >
                <span className="size-3 rounded-full bg-[#0E0F12]" />
                {exp.phase === "converting" ? "Making MP4…" : "Record video"}
              </button>
            )}
            {exp.url && (exp.phase === "ready" || exp.phase === "error") && (
              <>
                <a
                  href={exp.url}
                  download={exp.name}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-xl border text-[15px] font-semibold no-underline"
                  style={{ borderColor: settings.accent, color: settings.accent }}
                >
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3v12" />
                    <path d="M7 10l5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  Download {exp.name}
                </a>
                <p className={`m-0 text-[13px] ${exp.phase === "error" ? "text-[#FF8A80]" : "text-[#A3A7B0]"}`}>{exp.msg}</p>
                <video src={exp.url} controls playsInline className="max-h-[220px] w-full rounded-[10px] bg-black" />
              </>
            )}
            <p className="m-0 text-xs leading-normal text-[#A3A7B0]">
              Recording plays the song from the start in real time and stops when it ends. It is then turned into a
              standard MP4 on this Mac.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
