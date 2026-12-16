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
import { DEFAULT_LYRIC_STYLE, LYRIC_FONTS, isUserFont, nearestWeight, userFontFamily, type LyricStyle } from "@/lib/beat-pulse/lyric-style";
import SpectrumPanel from "./SpectrumPanel";
import TextPanel from "./TextPanel";
import { LOCAL_FONTS, loadUserFonts, readUserFont, removeUserFont, restoreUserFont, type UserFont } from "./user-fonts";
import ProjectMenu from "./ProjectMenu";
import * as projects from "./projects-client";
import { LIBRARY_EVENT, syncLibrary } from "@/lib/beat-pulse/library-sync";
import type { MediaKind } from "@/lib/beat-pulse/project-types";
import Transport from "./Transport";
import { ColorField, Hint, Icon, Param, Row, Section, Segmented, Switch, type IconName } from "./ui";
import { parseLrc, stringifyLrc } from "@/lib/beat-pulse/lyrics";
import {
  BUILT_INS,
  DEFAULTS,
  LOCAL_LIBRARY,
  cleanName,
  copyName,
  loadLast,
  loadUserPresets,
  normalizeSettings,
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

/** The parts of the page a project saves, apart from its files. */
type Work = { aspect: Aspect; language: string; lyrics: string; presetName: string; settings: Settings };
/** The open project, and what it held when last saved, to tell when there are changes. */
type OpenProject = { id: string; name: string; key: string; visual: File | null; song: File | null; fontId?: string };

/** MilkDrop changes its own preset while cycling; that isn't an edit. */
function docKey({ settings, ...rest }: Work) {
  return JSON.stringify({ ...rest, settings: settings.mdCycle > 0 ? { ...settings, mdPreset: "" } : settings });
}

let syncOnce: Promise<void> | null = null; // once per page load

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
const SOURCE_SHORT: Record<Source, string> = { kick: "K", snare: "S", hats: "H", volume: "V" };
const EFFECT_TIP: Record<EffectId, string> = {
  zoom: "Punches in on each hit",
  breathe: "Slow swell that follows the music",
  tilt: "Tips left and right on each hit",
  shake: "Camera shake",
  flash: "Flashes the frame in the effect colour",
  particles: "Sparks that burst out on each hit",
  glow: "Bright parts bleed light",
  rgb: "Splits red, green and blue apart",
  glitch: "Digital tears across the frame",
  blur: "Zoom blur toward the centre",
};
type NumSettingKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
const MOTION_FX = EFFECTS.slice(0, 6);
const LOOK_FX = EFFECTS.slice(6);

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
  const visualSeq = useRef(0); // newest image or video asked for
  const openSeq = useRef(0); // newest project or file asked for
  const [project, setProject] = useState<OpenProject | null>(null);
  const [projectBusy, setProjectBusy] = useState("");
  const [projectsOpen, setProjectsOpen] = useState(false);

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
  const [visualFile, setVisualFile] = useState<File | null>(null);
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
  const patchLyric = useCallback(
    (p: Partial<LyricStyle>) => setSettings((s) => ({ ...s, lyricStyle: { ...s.lyricStyle, ...p } })),
    [],
  );
  const [userFonts, setUserFonts] = useState<UserFont[]>([]);

  // Remember the current look between visits.
  useEffect(() => {
    saveLast(settings, presetName);
  }, [settings, presetName]);

  const allPresets: Preset[] = [...BUILT_INS, ...userPresets];
  const current = allPresets.find((p) => p.name === presetName);
  const edited = !current || !sameSettings(keepCaptions(current.settings, settings), settings);

  // Looks never change the captions: those come from the Text tab only.
  function applyPreset(p: Preset) {
    setSettings((s) => keepCaptions(p.settings, s));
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
    vis.fontFor = fontFamilyFor;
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

  // Your own font files and saved looks: this browser's copy first, then whatever the backup on this Mac adds.
  useEffect(() => {
    let live = true;
    const reload = () => {
      setUserPresets(loadUserPresets());
      void loadUserFonts().then((fonts) => live && setUserFonts(fonts));
    };
    void loadUserFonts().then((fonts) => live && setUserFonts(fonts));
    window.addEventListener(LIBRARY_EVENT, reload);
    syncOnce ??= syncLibrary(LOCAL_LIBRARY, LOCAL_FONTS).catch((err) => console.warn("beat-pulse backup", err));
    return () => {
      live = false;
      window.removeEventListener(LIBRARY_EVENT, reload);
    };
  }, []);

  // Fetch the caption font as soon as it's picked, so the video never draws a stand-in.
  const { font: capFont, weight: capWeight, italic: capItalic } = settings.lyricStyle;
  useEffect(() => {
    const w = nearestWeight(LYRIC_FONTS.find((f) => f.id === capFont), capWeight);
    void document.fonts.load(`${capItalic ? "italic " : ""}${w} 48px ${fontFamilyFor(capFont)}`).catch(() => {});
  }, [capFont, capWeight, capItalic, userFonts]);

  async function forgetUserFont(f: UserFont) {
    try {
      await removeUserFont(f.id);
    } catch {
      // Not removed from storage; still hidden for now.
    }
    setUserFonts((list) => list.filter((x) => x.id !== f.id));
    if (settings.lyricStyle.font === f.id) patchLyric({ font: DEFAULT_LYRIC_STYLE.font });
  }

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

  /** Shows an image or video. Resolves false, changing nothing, if the file can't be opened. */
  function loadVisual(f: File): Promise<boolean> {
    const isVideo = f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
    const url = URL.createObjectURL(f);
    const seq = ++visualSeq.current;
    return new Promise((resolve) => {
      const show = (v: HTMLImageElement | HTMLVideoElement) => {
        if (seq !== visualSeq.current) {
          URL.revokeObjectURL(url); // something newer was picked meanwhile
          return resolve(false);
        }
        clearVisual();
        if (visRef.current) visRef.current.visual = v;
        setVisualFile(f);
        setImageName(isVideo ? `${f.name} (video)` : f.name);
        resolve(true);
      };
      const fail = () => {
        URL.revokeObjectURL(url);
        if (seq === visualSeq.current) setStatus(`Couldn't open “${f.name}”. Try a JPG, PNG, MP4 or MOV.`);
        resolve(false);
      };
      if (isVideo) {
        // Muted: the song is the sound. The engine plays it in time with the song.
        const v = document.createElement("video");
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = "auto";
        v.onloadeddata = () => {
          v.onloadeddata = null;
          show(v);
        };
        v.onerror = fail;
        v.src = url;
      } else {
        const img = new Image();
        img.onload = () => show(img);
        img.onerror = fail;
        img.src = url;
      }
    });
  }

  function clearVisual() {
    const old = visRef.current?.visual;
    if (visRef.current) visRef.current.visual = null;
    if (old) {
      old.onerror = null;
      if (old instanceof HTMLVideoElement) old.pause();
      URL.revokeObjectURL(old.src);
    }
    setVisualFile(null);
    setImageName("");
  }

  /** Swaps the song (or removes it), along with its lyrics. */
  function replaceSong(f: File | null, text: string) {
    jobAbort.current?.abort();
    setJob({ phase: "idle", msg: "" });
    audioRef.current?.pause();
    if (song) URL.revokeObjectURL(song.url);
    setSong(f && { url: URL.createObjectURL(f), name: f.name, file: f });
    setLyricsState(text);
    visRef.current?.resetSong();
  }

  function onVisual(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ""; // so picking the same file again still counts
    if (!f) return;
    openSeq.current++;
    void loadVisual(f);
  }

  function onSong(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (recRef.current) stopRecording();
    openSeq.current++;
    replaceSong(f, "");
    setStatus("Song loaded. Press play while the lyrics are being found.");
    void transcribe(f, language);
  }

  // An <audio> that loses its src keeps the old song until it's told to reload.
  useEffect(() => {
    if (!song) audioRef.current?.load();
  }, [song]);

  // ---- projects: everything on the page, saved to a folder on this Mac ----

  const workKey = docKey({ aspect, language, lyrics, presetName, settings });
  const songFile = song?.file ?? null;
  const dirty = project
    ? workKey !== project.key || visualFile !== project.visual || songFile !== project.song
    : !!(visualFile || song || lyrics.trim());

  /** Returns an error message, or empty when it worked. */
  async function storeProject(name: string, asNew: boolean): Promise<string> {
    const into = asNew ? null : project;
    setProjectBusy("Saving…");
    try {
      const files: Partial<Record<MediaKind, File>> = {};
      const keep: MediaKind[] = [];
      const add = (kind: MediaKind, now: File | null, saved: File | null | undefined) => {
        if (!now) return;
        if (now === saved) keep.push(kind);
        else files[kind] = now;
      };
      add("visual", visualFile, into?.visual);
      add("song", songFile, into?.song);
      const font = settings.lyricStyle.font;
      const fontId = isUserFont(font) ? font : undefined;
      if (fontId && into?.fontId === fontId) keep.push("font");
      else if (fontId) {
        const f = await readUserFont(fontId);
        if (f) files.font = f;
      }
      const saved = await projects.saveProject({
        id: into?.id ?? null,
        name,
        doc: { aspect, language, lyrics, presetName, settings, fontId },
        files,
        keep,
      });
      setProject({ id: saved.id, name: saved.name, key: workKey, visual: visualFile, song: songFile, fontId });
      projects.rememberProject(saved.id);
      setStatus(`Saved “${saved.name}”.`);
      return "";
    } catch (err) {
      const msg = err instanceof Error ? err.message : "The project couldn't be saved.";
      setStatus(msg);
      return msg;
    } finally {
      setProjectBusy("");
    }
  }

  async function openProject(id: string): Promise<string> {
    const seq = ++openSeq.current;
    setProjectBusy("Opening…");
    try {
      const p = await projects.getProject(id);
      // Fetch everything before touching the page, so a failure leaves your current work alone.
      const [vFile, sFile, fFile] = await Promise.all([
        projects.getMedia(p, "visual"),
        projects.getMedia(p, "song"),
        projects.getMedia(p, "font"),
      ]);
      const fontId = p.doc.fontId && isUserFont(p.doc.fontId) ? p.doc.fontId : undefined;
      if (fFile && fontId) {
        try {
          const f = await restoreUserFont(fontId, fFile);
          setUserFonts((list) => [...list.filter((x) => x.id !== f.id), f]);
        } catch {
          // The captions fall back to a standard font.
        }
      }
      if (seq !== openSeq.current) return ""; // you picked something else meanwhile
      const next: Work = {
        aspect: p.doc.aspect in DIMS ? (p.doc.aspect as Aspect) : "1:1",
        language: LANGS.some(([v]) => v === p.doc.language) ? p.doc.language : "en",
        lyrics: typeof p.doc.lyrics === "string" ? p.doc.lyrics : "",
        presetName: typeof p.doc.presetName === "string" ? p.doc.presetName.slice(0, 60) : "Default",
        settings: normalizeSettings(p.doc.settings),
      };
      const shown = vFile ? await loadVisual(vFile) : (visualSeq.current++, clearVisual(), true);
      if (!shown) clearVisual();
      replaceSong(sFile, next.lyrics);
      setAspect(next.aspect);
      setLanguage(next.language);
      setPresetName(next.presetName);
      setSettings(next.settings);
      setPresetMsg("");
      setProject({ id: p.id, name: p.name, key: docKey(next), visual: vFile, song: sFile, fontId });
      projects.rememberProject(p.id);
      setStatus(shown ? `Opened “${p.name}”.` : `Opened “${p.name}”, but its image or video couldn't be shown.`);
      return "";
    } catch (err) {
      if (err instanceof projects.ProjectError && err.status === 404 && projects.lastProjectId() === id) projects.rememberProject(null);
      const msg = err instanceof Error ? err.message : "The project couldn't be opened.";
      setStatus(msg);
      return msg;
    } finally {
      setProjectBusy("");
    }
  }

  async function removeProject(id: string): Promise<string> {
    try {
      await projects.deleteProject(id);
    } catch (err) {
      return err instanceof Error ? err.message : "The project couldn't be deleted.";
    }
    // Still open on the page, but no longer saved anywhere.
    if (project?.id === id) setProject(null);
    if (projects.lastProjectId() === id) projects.rememberProject(null);
    return "";
  }

  /** Clears the media and lyrics. The look stays, so a new song can start from it. */
  function newProject() {
    openSeq.current++;
    visualSeq.current++;
    clearVisual();
    replaceSong(null, "");
    setProject(null);
    projects.rememberProject(null);
    setStatus("New project. Add an image or video and a song.");
  }

  // Pick up where you left off.
  const reopened = useRef(false);
  useEffect(() => {
    if (reopened.current) return;
    reopened.current = true;
    const id = projects.lastProjectId();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads saved work once, from the server
    if (id) void openProject(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  // Command-S saves; the first time, it asks for a name.
  const saveShortcut = useRef(() => {});
  useEffect(() => {
    saveShortcut.current = () => {
      if (projectBusy || exp.phase === "recording" || exp.phase === "converting") return;
      if (project) void storeProject(project.name, false);
      else setProjectsOpen(true);
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "s" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) saveShortcut.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ask before closing the page on unsaved work.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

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

  // ---- workspace layout (panel sizes, which panels are open), remembered between visits ----
  const [ui, setUi] = useState<UiPrefs>(loadUi);
  const patchUi = useCallback((p: Partial<UiPrefs>) => setUi((u) => ({ ...u, ...p })), []);
  useEffect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch {
      // Layout just won't be remembered.
    }
  }, [ui]);
  const setLevel = useCallback((v: number) => visRef.current?.setMonitorLevel(v), []);

  // Space plays and pauses, unless you're typing or pressing a button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest("input, textarea, select, button, [contenteditable=true], [role=switch], a")) return;
      const a = audioRef.current;
      if (!a || !a.src) return;
      e.preventDefault();
      if (a.paused) void a.play().catch(() => {});
      else a.pause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const fxRows = (ids: EffectId[]) =>
    ids.map((id) => {
      const fx = settings.effects[id];
      return (
        <div key={id} className="grid min-h-[26px] grid-cols-[minmax(0,1fr)_64px] items-center gap-1.5">
          <Param
            label={EFFECT_LABEL[id]}
            tip={EFFECT_TIP[id]}
            value={fx.amount}
            min={0}
            max={100}
            def={DEFAULTS.effects[id].amount}
            format={(v) => (v ? String(v) : "Off")}
            onChange={(v) => setFx(id, { amount: v })}
          />
          <select
            aria-label={`${EFFECT_LABEL[id]} reacts to`}
            data-tip="What triggers it"
            data-tip-align="end"
            value={fx.source}
            onChange={(e) => setFx(id, { source: e.target.value as Source })}
            className="bp-field h-[22px] w-full px-1.5 text-[11.5px]"
          >
            {SOURCES.map((src) => (
              <option key={src} value={src}>
                {SOURCE_LABEL[src]}
              </option>
            ))}
          </select>
        </div>
      );
    });

  const ls = parseLrc(lyrics);
  const next = ls.find((l) => l.t == null && l.text);
  const nextLine = !lyrics.trim() ? "Paste lyrics first" : next ? next.text : "All lines timed";
  const [cw, ch] = DIMS[aspect];
  const recording = exp.phase === "recording";
  const converting = exp.phase === "converting";
  const timedCount = ls.filter((l) => l.t != null && l.text).length;

  const settingParam = (k: NumSettingKey, label: string, min: number, max: number, step = 1, unit = "", tip?: string, format?: (v: number) => string) => (
    <Param key={k} label={label} value={settings[k]} min={min} max={max} step={step} unit={unit} tip={tip} format={format} def={DEFAULTS[k]} onChange={(v) => set(k, v)} />
  );
  const offIfZero = (v: number) => (v ? String(v) : "Off");

  const recordButton = (wide?: boolean) =>
    recording ? (
      <button type="button" onClick={stopRecording} className={`bp-btn ${wide ? "h-8 w-full" : ""}`} data-tip="Stop and make the MP4" data-tip-align="end">
        <Icon name="stop" size={11} className="text-[var(--bp-rec)]" />
        Stop
      </button>
    ) : (
      <button
        type="button"
        onClick={startRecording}
        disabled={converting || !song}
        className={`bp-btn bp-btn-rec ${wide ? "h-8 w-full" : ""}`}
        data-tip={!song ? "Add a song first" : "Plays the song from the start and records it"}
        data-tip-align="end"
      >
        <Icon name="record" size={11} />
        {converting ? "Making MP4…" : "Record"}
      </button>
    );

  const visualPicker = (cls: string, text: React.ReactNode) => (
    <label className={cls} data-tip={imageName ? `Image or video: ${imageName}` : "Add an image or video (JPG, PNG, MP4, MOV)"}>
      <Icon name="image" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
      {text}
      <input type="file" accept="image/*,video/*" onChange={onVisual} className="absolute size-px opacity-0" />
    </label>
  );
  const songPicker = (cls: string, text: React.ReactNode) => (
    <label className={cls} data-tip={song ? `Song: ${song.name}` : "Add a song (MP3, WAV, M4A, or a video's sound)"}>
      <Icon name="music" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
      {text}
      <input type="file" accept="audio/*,video/*" onChange={onSong} className="absolute size-px opacity-0" />
    </label>
  );

  // ---- inspector tabs ----

  const looksTab = (
    <>
      <div className="flex h-8 items-center justify-between gap-2 border-b border-[var(--bp-border)] px-3">
        <span className="text-[var(--bp-text-3)]">Current look</span>
        <span className="min-w-0 truncate font-medium">
          {presetName}
          {edited && <span className="ml-1.5 text-[var(--bp-warn)]">edited</span>}
        </span>
      </div>
      <Section id="looks-builtin" title="Built-in looks">
        <ul className="m-0 flex list-none flex-col gap-px p-0" role="list">
          {BUILT_INS.map((p) => {
            const on = p.name === presetName && !edited;
            return (
              <li key={p.name}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => applyPreset(p)}
                  className={`flex h-[30px] w-full cursor-pointer items-center gap-2 rounded-[var(--bp-r)] border-0 px-2 text-left transition-colors ${
                    on ? "bg-[var(--bp-accent-soft)] text-white" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
                  }`}
                >
                  <span className="w-3 shrink-0 text-[var(--bp-accent)]">{on && <Icon name="check" size={12} />}</span>
                  <span className="shrink-0 font-medium">{p.name}</span>
                  <span className="min-w-0 truncate text-[11px] text-[var(--bp-text-3)]">{p.description}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section id="looks-user" title={`Your looks${userPresets.length ? ` (${userPresets.length})` : ""}`}>
        {userPresets.length === 0 && <Hint>Looks you save or import appear here. They&apos;re backed up in Movies › Beat Pulse Library.</Hint>}
        <ul className="m-0 flex list-none flex-col gap-px p-0" role="list">
          {userPresets.map((p) => {
            const on = p.name === presetName && !edited;
            return (
              <li key={p.name} className="group flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => applyPreset(p)}
                  className={`flex h-[30px] min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-[var(--bp-r)] border-0 px-2 text-left transition-colors ${
                    on ? "bg-[var(--bp-accent-soft)] text-white" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
                  }`}
                >
                  <span className="w-3 shrink-0 text-[var(--bp-accent)]">{on && <Icon name="check" size={12} />}</span>
                  <span className="truncate font-medium">{p.name}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  data-tip="Delete"
                  data-tip-align="end"
                  onClick={() => deletePreset(p.name)}
                  className="bp-btn bp-btn-ghost bp-icon-btn opacity-60 group-hover:opacity-100"
                >
                  <Icon name="trash" size={13} />
                </button>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section id="looks-save" title="Save and share">
        <form
          className="flex gap-1.5"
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
            className="bp-field h-7 flex-1"
          />
          <button type="submit" className="bp-btn bp-btn-primary" data-tip="Save the current settings as a look" data-tip-align="end">
            Save
          </button>
        </form>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={duplicateLook} className="bp-btn" data-tip="Save a copy of the current look">
            <Icon name="copy" size={13} />
            Duplicate
          </button>
          <button type="button" onClick={revertLook} disabled={!current || !edited} className="bp-btn" data-tip="Go back to the look as it was saved">
            <Icon name="undo" size={13} />
            Undo edits
          </button>
          <button type="button" onClick={exportPreset} className="bp-btn" data-tip="Download this look as a .json file">
            <Icon name="download" size={13} />
            Export
          </button>
          <label className="bp-btn relative" data-tip="Load a look from a .json file">
            <Icon name="upload" size={13} />
            Import
            <input type="file" accept=".json,application/json" onChange={importPreset} className="absolute size-px opacity-0" />
          </label>
        </div>
        {presetMsg && (
          <p className="m-0 text-[11.5px] text-[var(--bp-text-2)]" aria-live="polite">
            {presetMsg}
          </p>
        )}
      </Section>
    </>
  );

  const sceneTab = (
    <>
      <Section id="scene-media" title="Media">
        {visualPicker(
          "bp-btn relative h-8 justify-start",
          <span className="min-w-0 truncate">{imageName || "Add image or video…"}</span>,
        )}
        {songPicker("bp-btn relative h-8 justify-start", <span className="min-w-0 truncate">{song?.name || "Add song…"}</span>)}
        <Hint>Adding a song finds its lyrics automatically.</Hint>
      </Section>
      <Section id="scene-layout" title="Layout">
        <Row label="Layout">
          <Segmented
            label="Layout"
            value={settings.layout}
            options={[
              ["card", "Card on blur", "Your image floats over a blurred copy of itself"],
              ["fill", "Full frame", "Your image fills the whole frame"],
            ] as const}
            onChange={(v: Layout) => set("layout", v)}
          />
        </Row>
        {settings.layout === "card" && (
          <>
            <Row label="Card shape">
              <Segmented
                label="Card shape"
                value={settings.cardShape}
                options={[
                  ["frame", `Match ${aspect}`, "Same shape as the video; the picture is cropped to fill it"],
                  ["square", "Square"],
                  ["image", "Image", "Keeps the picture's own shape, uncropped"],
                ] as const}
                onChange={(v: CardShape) => set("cardShape", v)}
              />
            </Row>
            {settingParam("cardSize", "Card size", 30, 95, 1, "%")}
            {settingParam("cardRadius", "Rounding", 0, 50, 1, "", "Corner rounding of the card")}
          </>
        )}
      </Section>
      <Section id="scene-bg" title="Background">
        <Row label="Colour" tip="Shown behind everything, and around a full-frame image">
          <ColorField label="Background colour" value={settings.bg} onChange={(v) => set("bg", v)} />
        </Row>
        {settings.layout === "card" ? (
          <>
            {settingParam("bgBlur", "Blur", 0, 100, 1, "", "How blurred the copy behind the card is")}
            {settingParam("bgDim", "Darkness", 0, 90, 1, "", "Darkens the background so the card stands out")}
            {settingParam("bgDrift", "Drift", 0, 100, 1, "", "Slow movement of the background")}
          </>
        ) : (
          <Hint>Blur, darkness and drift apply to the Card on blur layout.</Hint>
        )}
      </Section>
      <Section
        id="scene-md"
        title="MilkDrop"
        actions={<Switch checked={settings.md} onChange={(v) => set("md", v)} label="MilkDrop background" />}
      >
        <Hint tone={settings.md && mdStatus.state === "error" ? "error" : undefined}>
          {!settings.md && "Classic trippy visuals that react to the song, behind your image (or over it in Full frame)."}
          {settings.md && mdStatus.state !== "ready" && mdStatus.state !== "error" && "Loading MilkDrop…"}
          {settings.md && mdStatus.state === "error" && mdStatus.message}
          {settings.md && mdStatus.state === "ready" && `${mdStatus.names.length} presets. They react most once the song is playing.`}
        </Hint>
        {settings.md && mdStatus.state === "ready" && (
          <>
            <Row label="Preset" htmlFor="md-preset">
              <div className="flex gap-1">
                <select
                  id="md-preset"
                  value={mdStatus.names.includes(settings.mdPreset) ? settings.mdPreset : mdStatus.names[0]}
                  onChange={(e) => set("mdPreset", e.target.value)}
                  className="bp-field h-[26px] w-full"
                >
                  {mdStatus.names.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </Row>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["Previous", -1, "prev"],
                  ["Random", 0, "shuffle"],
                  ["Next", 1, "next"],
                ] as const
              ).map(([label, step, icon]) => (
                <button
                  key={label}
                  type="button"
                  className="bp-btn"
                  onClick={() => {
                    const names = mdStatus.names;
                    const i = Math.max(0, names.indexOf(settings.mdPreset));
                    const next =
                      step === 0 ? names[Math.floor(Math.random() * names.length)] : names[(i + step + names.length) % names.length];
                    set("mdPreset", next);
                  }}
                >
                  <Icon name={icon} size={12} />
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {settings.md && (
          <>
            {settingParam("mdOpacity", "Strength", 0, 100, 1)}
            {settingParam("mdCycle", "Change every", 0, 120, 5, " s", "Switch to a random preset this often", (v) => (v === 0 ? "Never" : `${v} s`))}
            {settingParam("mdBlend", "Cross-fade", 0, 10, 0.5, " s", "How long the switch between presets takes")}
          </>
        )}
      </Section>
    </>
  );

  const motionTab = (
    <>
      <Section id="motion-pulse" title="Pulse">
        {settingParam("master", "Master", 0, 150, 1, "%", "Scales every effect at once")}
        {settingParam("sensitivity", "Hit sensitivity", 0, 100, 1, "", "Higher catches softer drum hits")}
      </Section>
      <Section id="motion-feel" title="Feel">
        {settingParam("snap", "Snap", 0, 100, 1, "", "How fast effects hit their peak")}
        {settingParam("release", "Release", 60, 1000, 10, " ms", "How long a hit takes to fade")}
        {settingParam("bounce", "Bounce", 0, 100, 1, "", "How much effects overshoot and wobble")}
      </Section>
      <Section id="motion-fx" title="Motion effects">
        <div className="grid grid-cols-[minmax(0,1fr)_64px] gap-1.5 text-[10.5px] text-[var(--bp-text-3)]">
          <span>Amount</span>
          <span>Reacts to</span>
        </div>
        {fxRows(MOTION_FX)}
      </Section>
    </>
  );

  const effectsTab = (
    <>
      <Section id="fx-look" title="Look effects">
        <div className="grid grid-cols-[minmax(0,1fr)_64px] gap-1.5 text-[10.5px] text-[var(--bp-text-3)]">
          <span>Amount</span>
          <span>Reacts to</span>
        </div>
        {fxRows(LOOK_FX)}
      </Section>
      <Section id="fx-finish" title="Finish">
        {settingParam("grain", "Film grain", 0, 100, 1, "", undefined, offIfZero)}
        {settingParam("vignette", "Vignette", 0, 100, 1, "", "Darkens the corners", offIfZero)}
        <Row label="Effect colour" tip="Colour of the flash and the particles">
          <ColorField label="Effect colour" value={settings.accent} onChange={(v) => set("accent", v)} />
        </Row>
      </Section>
    </>
  );

  const outputTab = (
    <>
      <Section id="out-record" title="Record">
        <Row label="Format">
          <Segmented
            label="Format"
            value={aspect}
            disabled={recording}
            options={[
              ["1:1", "1:1", "Square, 1080 × 1080"],
              ["9:16", "9:16", "Story, 1080 × 1920"],
              ["16:9", "16:9", "Wide, 1920 × 1080"],
            ] as const}
            onChange={(v: Aspect) => setAspect(v)}
          />
        </Row>
        {recording && <Hint>Format is locked while recording.</Hint>}
        {recordButton(true)}
        <Hint>Recording plays the song from the start in real time and stops when it ends. It is then turned into a standard MP4 on this Mac.</Hint>
      </Section>
      <Section id="out-file" title="Last export">
        {!exp.url && <Hint>{converting ? "Making the MP4…" : "Nothing recorded yet."}</Hint>}
        {exp.url && (exp.phase === "ready" || exp.phase === "error") && (
          <>
            <a href={exp.url} download={exp.name} className="bp-btn bp-btn-primary h-8 no-underline">
              <Icon name="download" size={13} />
              <span className="min-w-0 truncate">Download {exp.name}</span>
            </a>
            <Hint tone={exp.phase === "error" ? "error" : undefined}>{exp.msg}</Hint>
            <video src={exp.url} controls playsInline className="max-h-[220px] w-full rounded-[var(--bp-r)] bg-black" />
          </>
        )}
      </Section>
    </>
  );

  const TABS: [TabId, string, IconName, React.ReactNode][] = [
    ["looks", "Looks", "presets", looksTab],
    ["scene", "Scene", "layers", sceneTab],
    ["motion", "Motion", "motion", motionTab],
    ["effects", "Effects", "sparkle", effectsTab],
    ["spectrum", "Spectrum", "bars", <SpectrumPanel key="spec" spec={settings.spec} patch={patchSpec} frame={[cw, ch]} accent={settings.accent} />],
    [
      "text",
      "Text",
      "wand",
      <TextPanel
        key="text"
        style={settings.lyricStyle}
        patch={patchLyric}
        showLyrics={settings.showLyrics}
        onShowLyrics={(v) => set("showLyrics", v)}
        pos={settings.lyricPos}
        onPos={(v) => set("lyricPos", v)}
        size={settings.lyricSize}
        onSize={(v) => set("lyricSize", v)}
        sizeDefault={DEFAULTS.lyricSize}
        userFonts={userFonts}
        onUserFontAdded={(f) => setUserFonts((list) => [...list.filter((x) => x.id !== f.id), f])}
        onUserFontRemove={forgetUserFont}
        onPreview={() => visRef.current?.previewLyric()}
      />,
    ],
    ["output", "Output", "film", outputTab],
  ];

  // ---- splitter dragging ----
  function dragInspector(e: React.PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "true";
    const move = (ev: PointerEvent) => patchUi({ inspectorW: clampW(window.innerWidth - ev.clientX) });
    const up = () => {
      el.dataset.dragging = "false";
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  }
  function dragLyrics(e: React.PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "true";
    const startY = e.clientY;
    const startH = ui.lyricsH;
    const move = (ev: PointerEvent) => patchUi({ lyricsH: clampH(startH + (startY - ev.clientY)) });
    const up = () => {
      el.dataset.dragging = "false";
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  }

  return (
    <div className="bp-app flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      {/* ---- top bar ---- */}
      <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--bp-border)] bg-[var(--bp-panel)] px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          <Link href="/" className="bp-btn bp-btn-ghost bp-icon-btn" aria-label="Back to Mission Control" data-tip="Mission Control" data-tip-align="start">
            <Icon name="back" size={14} />
          </Link>
          <span className="flex items-center gap-2 pr-1 text-[13px] font-semibold tracking-[-0.01em]">
            <span aria-hidden="true" className="flex h-4 items-end gap-[2px]">
              {[8, 14, 10, 16].map((h, i) => (
                <span key={i} className="w-[3px] rounded-[1px] bg-[var(--bp-accent)]" style={{ height: h }} />
              ))}
            </span>
            Beat Pulse
          </span>
        </div>
        <ProjectMenu
          open={projectsOpen}
          onOpenChange={setProjectsOpen}
          current={project}
          suggestedName={song ? song.name.replace(/\.[^.]+$/, "").slice(0, 60) : ""}
          dirty={dirty}
          busy={projectBusy}
          locked={recording || converting ? "Wait until the recording and MP4 are finished." : ""}
          onSave={storeProject}
          onOpen={openProject}
          onDelete={removeProject}
          onNew={newProject}
        />
        <div className="hidden h-5 w-px bg-[var(--bp-border-strong)] sm:block" />
        <div className="flex min-w-0 items-center gap-1.5">
          {visualPicker("bp-btn relative max-w-[200px]", <span className="min-w-0 truncate">{imageName || "Image or video"}</span>)}
          {songPicker("bp-btn relative max-w-[200px]", <span className="min-w-0 truncate">{song?.name || "Song"}</span>)}
        </div>
        <div className="w-[168px]">
          <Segmented
            label="Format"
            value={aspect}
            disabled={recording}
            options={[
              ["1:1", "1:1", recording ? "Locked while recording" : "Square, 1080 × 1080"],
              ["9:16", "9:16", recording ? "Locked while recording" : "Story, 1080 × 1920"],
              ["16:9", "16:9", recording ? "Locked while recording" : "Wide, 1920 × 1080"],
            ] as const}
            onChange={(v: Aspect) => setAspect(v)}
          />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-2.5" aria-label="Drum hits">
            {SOURCES.map((src) => (
              <span key={src} className="flex items-center gap-1.5 text-[11px] text-[var(--bp-text-3)]" data-tip={`${SOURCE_LABEL[src]} ${src === "volume" ? "level" : "hits"}`}>
                <span
                  ref={(el) => {
                    meterRefs.current[src] = el;
                  }}
                  className="inline-block size-2 rounded-full bg-[var(--bp-ok)] opacity-20"
                />
                {SOURCE_SHORT[src]}
              </span>
            ))}
          </div>
          <div className="flex items-baseline gap-1 rounded-[var(--bp-r)] border border-[var(--bp-border)] bg-[var(--bp-field)] px-2 py-0.5" data-tip="Tempo, found from the kick drum">
            <span className="bp-num min-w-[26px] text-right text-[13px] font-semibold">{bpm || "—"}</span>
            <span className="text-[10px] font-semibold text-[var(--bp-text-3)]">BPM</span>
          </div>
          <div className="hidden h-5 w-px bg-[var(--bp-border-strong)] sm:block" />
          <button
            type="button"
            className="bp-btn bp-btn-ghost bp-icon-btn max-lg:hidden"
            aria-pressed={ui.lyricsOpen}
            aria-label="Lyrics panel"
            data-tip={ui.lyricsOpen ? "Hide lyrics panel" : "Show lyrics panel"}
            onClick={() => patchUi({ lyricsOpen: !ui.lyricsOpen })}
          >
            <Icon name="panelBottom" size={15} />
          </button>
          <button
            type="button"
            className="bp-btn bp-btn-ghost bp-icon-btn max-lg:hidden"
            aria-pressed={ui.inspectorOpen}
            aria-label="Inspector panel"
            data-tip={ui.inspectorOpen ? "Hide inspector" : "Show inspector"}
            data-tip-align="end"
            onClick={() => patchUi({ inspectorOpen: !ui.inspectorOpen })}
          >
            <Icon name="panelRight" size={15} />
          </button>
          {recordButton()}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* ---- work area: viewport, transport, lyrics ---- */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="bp-viewport relative flex min-h-[300px] flex-1 items-center justify-center overflow-hidden p-5 max-lg:h-[56vh] max-lg:flex-none">
            <canvas
              ref={canvasRef}
              width={cw}
              height={ch}
              role="img"
              aria-label="Visualizer preview"
              className="block max-h-full max-w-full shadow-[0_0_0_1px_var(--bp-border-strong),0_24px_64px_rgba(0,0,0,0.55)]"
            />
            <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
              <span className="bp-num rounded-[3px] bg-black/55 px-1.5 py-0.5 text-[10.5px] text-[var(--bp-text-2)]">
                {cw} × {ch} · {aspect}
              </span>
            </div>
            {(recording || converting) && (
              <div className="pointer-events-none absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-[3px] bg-black/65 px-2 py-1 text-[10.5px] font-semibold tracking-[0.06em]">
                {recording ? (
                  <>
                    <span className="bp-blink size-1.5 rounded-full bg-[var(--bp-rec)]" />
                    REC
                  </>
                ) : (
                  <>
                    <span className="size-1.5 animate-pulse rounded-full bg-[var(--bp-warn)]" />
                    MAKING MP4
                  </>
                )}
              </div>
            )}
            {!song && !imageName && (
              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-[var(--bp-r-lg)] border border-[var(--bp-border-strong)] bg-[var(--bp-panel)]/95 p-1.5 shadow-lg">
                {visualPicker("bp-btn relative", "Add image or video")}
                {songPicker("bp-btn relative", "Add song")}
              </div>
            )}
          </div>

          <audio
            ref={audioRef}
            src={song?.url}
            className="hidden"
            onPlay={() => visRef.current?.ensureAudio()}
            onEnded={stopRecording}
            onPause={() => {
              if (recRef.current) stopRecording();
            }}
          />
          <Transport audioRef={audioRef} hasSong={!!song} recording={recording} onLevel={setLevel} />

          {/* ---- lyrics dock ---- */}
          {ui.lyricsOpen && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize lyrics panel"
              tabIndex={0}
              className="bp-splitter h-px cursor-row-resize max-lg:hidden"
              onPointerDown={dragLyrics}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") patchUi({ lyricsH: clampH(ui.lyricsH + 16) });
                if (e.key === "ArrowDown") patchUi({ lyricsH: clampH(ui.lyricsH - 16) });
              }}
            />
          )}
          <section
            className={`flex shrink-0 flex-col bg-[var(--bp-panel)] ${ui.lyricsOpen ? "" : "border-t border-[var(--bp-border)]"}`}
            aria-label="Lyrics"
          >
            <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1">
              <button
                type="button"
                aria-expanded={ui.lyricsOpen}
                onClick={() => patchUi({ lyricsOpen: !ui.lyricsOpen })}
                className="flex h-6 cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1 text-[11.5px] font-semibold text-[var(--bp-text)]"
              >
                <Icon name="chevron" size={11} className="bp-chevron text-[var(--bp-text-3)]" />
                Lyrics
                <span className="font-normal text-[var(--bp-text-3)]">{ls.length ? `${timedCount}/${ls.filter((l) => l.text).length} timed` : ""}</span>
              </button>
              <span className={`flex min-w-0 flex-1 items-center gap-1.5 text-[11.5px] ${job.phase === "error" ? "text-[#ff8a80]" : "text-[var(--bp-text-2)]"}`} aria-live="polite">
                {job.phase === "working" && <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-[var(--bp-accent)]" />}
                <span className="truncate">
                  {job.phase === "idle" && "Lyrics are found automatically when you add a song."}
                  {job.phase === "working" && `Listening for lyrics… ${elapsed}s (about a quarter of the song's length)`}
                  {(job.phase === "done" || job.phase === "error") && job.msg}
                </span>
              </span>
              <label className="sr-only" htmlFor="lyrics-lang">
                Language
              </label>
              <select id="lyrics-lang" value={language} onChange={(e) => setLanguage(e.target.value)} className="bp-field h-6 w-[92px] text-[11.5px]" data-tip="Language to listen for">
                {LANGS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              {song && job.phase !== "working" && (
                <button type="button" onClick={() => transcribe(song.file, language)} className="bp-btn h-6 text-[11.5px]" data-tip="Run Whisper on the song again">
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
                  className="bp-btn h-6 text-[11.5px]"
                >
                  Cancel
                </button>
              )}
              <span className="flex items-center gap-1.5 pl-1 text-[11.5px] text-[var(--bp-text-2)]">
                On video
                <Switch checked={settings.showLyrics} onChange={(v) => set("showLyrics", v)} label="Show lyrics on video" />
              </span>
            </div>
            {ui.lyricsOpen && (
              <div
                className="grid min-h-0 grid-cols-1 gap-2 px-2 pb-2 md:h-[var(--bp-lyr)] md:grid-cols-[minmax(0,1fr)_240px]"
                style={{ "--bp-lyr": `${ui.lyricsH}px` } as React.CSSProperties}
              >
                <label className="flex min-h-0 flex-col">
                  <span className="sr-only">Lyrics, one line each. Fix any misheard word here.</span>
                  <textarea
                    value={lyrics}
                    onChange={(e) => setLyricsState(e.target.value)}
                    placeholder={"Lyrics appear here after you add a song, or paste your own.\nOne line each. Fix any misheard word here."}
                    spellCheck={false}
                    className="bp-field bp-scroll h-[160px] min-h-[100px] w-full resize-none px-2.5 py-2 font-mono text-[12px] leading-[1.6] md:h-full"
                  />
                </label>
                <div className="bp-scroll flex min-h-0 flex-col gap-2 md:overflow-y-auto">
                  <button
                    type="button"
                    onClick={tapSync}
                    className="bp-btn h-auto min-h-[44px] flex-col items-start gap-0.5 px-2.5 py-1.5 text-left"
                    data-tip="Press as each line starts while the song plays"
                    data-tip-align="end"
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Icon name="tap" size={13} />
                      Tap: next line starts now
                    </span>
                    <span className="w-full truncate text-[11px] font-normal text-[var(--bp-text-3)]">{nextLine}</span>
                  </button>
                  <button type="button" onClick={resetSync} className="bp-btn" data-tip="Clear every line's time and go back to the start" data-tip-align="end">
                    <Icon name="reset" size={13} />
                    Reset timing and restart
                  </button>
                  <Segmented
                    label="Lyric position"
                    value={settings.lyricPos}
                    options={[
                      ["top", "Top"],
                      ["middle", "Middle"],
                      ["bottom", "Bottom"],
                    ] as const}
                    onChange={(v: LyricPos) => set("lyricPos", v)}
                  />
                  <Param label="Text size" value={settings.lyricSize} min={3} max={10} step={0.5} def={DEFAULTS.lyricSize} onChange={(v) => set("lyricSize", v)} />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* ---- inspector ---- */}
        {ui.inspectorOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector"
            aria-valuenow={ui.inspectorW}
            aria-valuemin={MIN_W}
            aria-valuemax={MAX_W}
            tabIndex={0}
            className="bp-splitter w-px cursor-col-resize max-lg:hidden"
            onPointerDown={dragInspector}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") patchUi({ inspectorW: clampW(ui.inspectorW + 16) });
              if (e.key === "ArrowRight") patchUi({ inspectorW: clampW(ui.inspectorW - 16) });
            }}
          />
        )}
        <aside
          className={`flex min-h-0 flex-col bg-[var(--bp-panel)] max-lg:border-t max-lg:border-[var(--bp-border)] lg:w-[var(--bp-insp)] lg:shrink-0 ${
            ui.inspectorOpen ? "" : "lg:hidden"
          }`}
          style={{ "--bp-insp": `${ui.inspectorW}px` } as React.CSSProperties}
          aria-label="Inspector"
        >
          <div className="flex h-9 shrink-0 items-stretch border-b border-[var(--bp-border)]" role="tablist" aria-label="Inspector sections">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={ui.tab === id}
                aria-controls="inspector-body"
                onClick={() => patchUi({ tab: id })}
                className={`relative flex min-w-0 flex-auto cursor-pointer items-center justify-center border-0 bg-transparent px-[3px] text-[11px] font-medium transition-colors ${
                  ui.tab === id ? "text-white" : "text-[var(--bp-text-3)] hover:text-[var(--bp-text)]"
                }`}
              >
                <span className="truncate">{label}</span>
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-2 bottom-0 h-[2px] rounded-t-sm bg-[var(--bp-accent)] transition-opacity ${ui.tab === id ? "opacity-100" : "opacity-0"}`}
                />
              </button>
            ))}
          </div>
          <div id="inspector-body" role="tabpanel" aria-labelledby={`tab-${ui.tab}`} className="bp-scroll relative min-h-0 flex-1 overflow-y-auto lg:overscroll-contain">
            {TABS.map(([id, , , body]) => (
              <div key={id} hidden={ui.tab !== id}>
                {body}
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* ---- status bar ---- */}
      <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-[var(--bp-border)] bg-[var(--bp-bg)] px-2.5 text-[11px] text-[var(--bp-text-3)]">
        <span className="min-w-0 flex-1 truncate" aria-live="polite">
          {status}
        </span>
        {settings.md && (
          <span className="hidden sm:inline">
            MilkDrop {mdStatus.state === "ready" ? "on" : mdStatus.state === "error" ? "failed" : "loading"}
          </span>
        )}
        <span className="hidden sm:inline">Spectrum {settings.spec.on ? "on" : "off"}</span>
        <span className="hidden sm:inline">Space: play / pause</span>
      </footer>
    </div>
  );
}

// ---- workspace preferences ----

type TabId = "looks" | "scene" | "motion" | "effects" | "spectrum" | "text" | "output";
type UiPrefs = { inspectorW: number; lyricsH: number; inspectorOpen: boolean; lyricsOpen: boolean; tab: TabId };
const UI_KEY = "beatPulse.ui.v1";
const MIN_W = 320;
const MAX_W = 560;
const clampW = (w: number) => Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
const clampH = (h: number) => Math.round(Math.min(480, Math.max(110, h)));
const UI_DEFAULTS: UiPrefs = { inspectorW: 360, lyricsH: 180, inspectorOpen: true, lyricsOpen: true, tab: "looks" };

function loadUi(): UiPrefs {
  try {
    const r = JSON.parse(localStorage.getItem(UI_KEY) || "{}") as Partial<UiPrefs>;
    const tabs: TabId[] = ["looks", "scene", "motion", "effects", "spectrum", "text", "output"];
    return {
      inspectorW: clampW(Number(r.inspectorW) || UI_DEFAULTS.inspectorW),
      lyricsH: clampH(Number(r.lyricsH) || UI_DEFAULTS.lyricsH),
      inspectorOpen: typeof r.inspectorOpen === "boolean" ? r.inspectorOpen : true,
      lyricsOpen: typeof r.lyricsOpen === "boolean" ? r.lyricsOpen : true,
      tab: tabs.includes(r.tab as TabId) ? (r.tab as TabId) : "looks",
    };
  } catch {
    return UI_DEFAULTS;
  }
}

// ---- captions ----

/** A look's settings with the caption settings taken from the current ones. */
function keepCaptions(look: Settings, cur: Settings): Settings {
  return { ...look, showLyrics: cur.showLyrics, lyricPos: cur.lyricPos, lyricSize: cur.lyricSize, lyricStyle: cur.lyricStyle };
}

const familyCache = new Map<string, string>();
/** CSS font-family list for a caption font id, for drawing on the canvas. */
function fontFamilyFor(id: string): string {
  if (isUserFont(id)) return `"${userFontFamily(id)}", system-ui, sans-serif`;
  const cached = familyCache.get(id);
  if (cached) return cached;
  const f = LYRIC_FONTS.find((x) => x.id === id) ?? LYRIC_FONTS[0];
  let fam = f.family ?? "";
  if (!fam && f.cssVar) {
    const root = document.getElementById("beat-pulse-root") ?? document.documentElement;
    const v = getComputedStyle(root).getPropertyValue(f.cssVar).trim();
    fam = v ? `${v}, system-ui, sans-serif` : "";
  }
  if (!fam) return "system-ui, sans-serif"; // not ready yet; try again next frame
  familyCache.set(id, fam);
  return fam;
}
