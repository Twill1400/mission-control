"use client";
import Image from "next/image";
import Link from "next/link";
import t3Logo from "../logo.png";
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
import type { ParticleSettings } from "@/lib/beat-pulse/particles";
import ParticlesPanel from "./ParticlesPanel";
import SpectrumPanel from "./SpectrumPanel";
import TextPanel from "./TextPanel";
import { LOCAL_FONTS, loadUserFonts, readUserFont, removeUserFont, restoreUserFont, type UserFont } from "./user-fonts";
import ProjectMenu from "./ProjectMenu";
import ThemeMenu from "./ThemeMenu";
import { loadTheme, saveTheme, themeStyle, type ThemeChoice } from "./theme";
import ClipsPanel from "./ClipsPanel";
import ExportPanel, { DEFAULT_PREFS, exportLabel, normalizePrefs, normalizeRange, type Aspect, type Export, type ExportPrefs, type Finished } from "./ExportPanel";
import Timeline, { type Range } from "./Timeline";
import TitlesPanel from "./TitlesPanel";
import { closeVisual, decodeSong, forExport, isVideoFile, newClipId, openVisual, prepareLoop, type StudioClip } from "./media";
import { canExportFast, exportVideo } from "@/lib/beat-pulse/export-video";
import { analyseSong, findHook, indexAt, type SongAnalysis, type SongSection } from "@/lib/beat-pulse/song-analysis";
import {
  DEFAULT_PLAN,
  DEFAULT_TITLES,
  normalizeClips,
  normalizePlan,
  normalizeSections,
  normalizeTitles,
  type ClipInfo,
  type ClipPlan,
  type LoopMode,
  type Titles,
} from "@/lib/beat-pulse/scene";
import * as projects from "./projects-client";
import { LIBRARY_EVENT, syncLibrary } from "@/lib/beat-pulse/library-sync";
import type { MediaKind } from "@/lib/beat-pulse/project-types";
import Transport, { clock } from "./Transport";
import LayerTracks, { type Track } from "./LayerTracks";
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

const DIMS: Record<Aspect, [number, number]> = { "1:1": [1080, 1080], "9:16": [1080, 1920], "16:9": [1920, 1080] };
const LANGS = [
  ["en", "English"],
  ["es", "Spanish"],
  ["auto", "Detect"],
] as const;

/** The parts of the page a project saves, apart from its files. */
type Work = {
  aspect: Aspect;
  language: string;
  lyrics: string;
  presetName: string;
  settings: Settings;
  clips: ClipInfo[];
  plan: ClipPlan;
  titles: Titles;
  sections: SongSection[] | null; // null: as detected
  range: Range;
  prefs: ExportPrefs;
};
/** The open project, and what it held when last saved, to tell when there are changes. */
type OpenProject = { id: string; name: string; key: string; files: Record<MediaKind, File>; fontId?: string; titleFontId?: string };
const sameFiles = (a: Record<string, File>, b: Record<string, File>) => {
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((x) => a[x] === b[x]);
};

/** MilkDrop changes its own preset while cycling; that isn't an edit. */
function docKey({ settings, ...rest }: Work) {
  return JSON.stringify({ ...rest, settings: settings.mdCycle > 0 ? { ...settings, mdPreset: "" } : settings });
}

let syncOnce: Promise<void> | null = null; // once per page load

type Job = { phase: "idle" | "working" | "done" | "error"; msg: string };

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
  particles: "How strong the particles are; 0 turns them off",
  glow: "Bright parts bleed light",
  rgb: "Splits red, green and blue apart",
  glitch: "Digital tears across the frame",
  blur: "Zoom blur toward the centre",
};
type NumSettingKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
const MOTION_FX = EFFECTS.slice(0, 5); // particles have a panel of their own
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
  const songBuf = useRef<AudioBuffer | null>(null);
  const expAbort = useRef<AbortController | null>(null);
  const openSeq = useRef(0); // newest project or file asked for
  const clipSeq = useRef(0); // newest set of clips asked for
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
  const [clips, setClips] = useState<StudioClip[]>([]);
  const [clipMsg, setClipMsg] = useState("");
  const [plan, setPlan] = useState<ClipPlan>(DEFAULT_PLAN);
  const [titles, setTitles] = useState<Titles>(DEFAULT_TITLES);
  const [logo, setLogo] = useState<{ file: File; el: HTMLImageElement } | null>(null);
  const [partImage, setPartImage] = useState<{ file: File; el: HTMLImageElement } | null>(null);
  const [analysis, setAnalysis] = useState<SongAnalysis | null>(null);
  const [sectionEdits, setSectionEdits] = useState<SongSection[] | null>(null);
  const [range, setRange] = useState<Range>({ on: false, from: 0, to: 30 });
  const [prefs, setPrefs] = useState<ExportPrefs>(DEFAULT_PREFS);
  const [files, setFiles] = useState<Finished[]>([]);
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
  const patchParts = useCallback(
    (p: Partial<ParticleSettings>) => setSettings((s) => ({ ...s, parts: { ...s.parts, ...p } })),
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
  const sections = sectionEdits ?? analysis?.sections ?? NO_SECTIONS;
  useEffect(() => {
    const v = visRef.current;
    if (!v) return;
    v.clips = clips.map(({ id, starts, loop, speed, el }) => ({ id, starts, loop, speed, el }));
    v.plan = plan;
    v.titles = titles;
    v.logo = logo?.el ?? null;
    v.partImage = partImage?.el ?? null;
    v.beats = analysis?.beats ?? [];
    v.sections = sections;
    v.span = range.on ? [range.from, range.to] : [0, analysis?.duration ?? Infinity];
  }, [clips, plan, titles, logo, partImage, analysis, sections, range]);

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
  const titleText = `${titles.title} ${titles.artist}`;
  useEffect(() => {
    for (const w of [500, 700]) void document.fonts.load(`${w} 48px ${fontFamilyFor(titles.font)}`, titleText).catch(() => {});
  }, [titles.font, titleText, userFonts]);

  // Listen to the whole song once, for the timeline, clip changes and exports.
  const songFile = song?.file ?? null;
  useEffect(() => {
    songBuf.current = null;
    if (!songFile) return;
    let live = true;
    decodeSong(songFile)
      .then((buf) => {
        if (!live) return;
        songBuf.current = buf;
        setAnalysis(analyseSong(buf));
      })
      .catch((err) => {
        console.error("beat-pulse decode", err);
        if (live) setStatus("The song plays, but its beat couldn't be read, so the timeline and fast export are off.");
      });
    return () => {
      live = false;
    };
  }, [songFile]);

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

  // ---- clips ----

  const patchClip = (file: File, p: Partial<StudioClip>) => setClips((list) => list.map((c) => (c.file === file ? { ...c, ...p } : c)));
  // The loop style last asked for, per clip, so a slow one can't land after you've changed your mind.
  const wanted = useRef(new Map<File, LoopMode>());
  function dropClip(c: StudioClip) {
    wanted.current.delete(c.file);
    closeVisual(c.el);
  }

  /** Opens files as clips. Ones that can't be shown are left out and named. */
  async function openClips(list: { file: File; info: ClipInfo }[]): Promise<{ ok: StudioClip[]; bad: string[] }> {
    const bad: string[] = [];
    const ok: StudioClip[] = [];
    await Promise.all(
      list.map(async ({ file, info }, i) => {
        const video = isVideoFile(file);
        const el = await openVisual(file, video);
        if (el instanceof HTMLVideoElement) el.loop = info.loop !== "once";
        if (el) ok[i] = { ...info, file, play: file, video, el };
        else bad.push(file.name);
      }),
    );
    return { ok: ok.filter(Boolean), bad };
  }

  /** Adds clips after the ones there, or in place of them. New ones are spread over the rest of the song. */
  async function addClips(list: File[], replace: boolean) {
    openSeq.current++;
    const seq = replace ? ++clipSeq.current : clipSeq.current;
    setClipMsg("");
    const old = replace ? [] : clips;
    const last = Math.max(0, ...old.flatMap((c) => c.starts));
    const n = list.length + (old.length ? 1 : 0);
    const gap = analysis ? (analysis.duration - last) / n : 10;
    const { ok, bad } = await openClips(
      list.map((file, i) => ({ file, info: { id: newClipId(), starts: [Math.round((last + gap * (old.length ? i + 1 : i)) * 10) / 10], loop: "loop", speed: 1 } })),
    );
    if (bad.length) {
      const msg = `Couldn't open ${bad.map((b) => `“${b}”`).join(", ")}. Try a JPG, PNG, MP4 or MOV.`;
      setClipMsg(msg);
      setStatus(msg);
    }
    if (seq !== clipSeq.current) return ok.forEach((c) => closeVisual(c.el)); // something newer was picked meanwhile
    if (!ok.length) return;
    if (replace) clips.forEach(dropClip);
    setClips((list) => (replace ? ok : [...list, ...ok]));
  }

  function removeClip(id: string) {
    const c = clips.find((x) => x.id === id);
    if (c) dropClip(c);
    setClips((list) => list.filter((x) => x.id !== id));
  }
  function moveClip(id: string, by: -1 | 1) {
    setClips((list) => {
      const i = list.findIndex((c) => c.id === id);
      if (i < 0 || !list[i + by]) return list;
      const out = [...list];
      [out[i], out[i + by]] = [out[i + by], out[i]];
      return out;
    });
  }

  function changeClip(id: string, p: { starts?: number[]; loop?: LoopMode; speed?: number }) {
    const c = clips.find((x) => x.id === id);
    if (!c) return;
    patchClip(c.file, p);
    if (p.loop && p.loop !== c.loop) void makeLoop(c, p.loop);
  }

  /** Swaps in a version of the clip that repeats the way you chose. */
  async function makeLoop(c: StudioClip, loop: LoopMode) {
    setClipMsg("");
    let play = c.file;
    wanted.current.set(c.file, loop);
    const still = () => wanted.current.get(c.file) === loop;
    try {
      if (loop === "smooth" || loop === "bounce") {
        patchClip(c.file, { preparing: true });
        play = await prepareLoop(c.file, loop);
      }
      const el = play === c.play ? c.el : await openVisual(play, true);
      if (!el) throw new Error("The prepared clip couldn't be shown.");
      if (!still()) return el !== c.el ? closeVisual(el) : undefined;
      if (el instanceof HTMLVideoElement) el.loop = loop !== "once";
      patchClip(c.file, { play, el, preparing: false });
      if (el !== c.el) closeVisual(c.el);
    } catch (err) {
      if (!still()) return;
      patchClip(c.file, { loop: "loop", preparing: false });
      setClipMsg(`${err instanceof Error ? err.message : "That clip couldn't be prepared."} It's back to a straight loop.`);
    }
  }

  async function changeLogo(f: File | null) {
    if (f) {
      const el = await openVisual(f, false);
      if (!(el instanceof HTMLImageElement)) return setStatus(`Couldn't open “${f.name}”. Try a PNG or JPG.`);
      setLogo({ file: f, el });
      setTitles((t) => ({ ...t, logoOn: true }));
    } else setLogo(null);
    if (logo) closeVisual(logo.el);
  }

  /** Your own picture as a particle. */
  async function changePartImage(f: File | null) {
    if (f) {
      const el = await openVisual(f, false);
      if (!(el instanceof HTMLImageElement)) return setStatus(`Couldn't open “${f.name}”. Try a PNG or JPG.`);
      setPartImage({ file: f, el });
      setSettings((s) => ({ ...s, parts: { ...s.parts, shapes: ["image"] } }));
    } else {
      setPartImage(null);
      setSettings((s) => {
        const shapes = s.parts.shapes.filter((x) => x !== "image");
        return { ...s, parts: { ...s.parts, shapes: shapes.length ? shapes : ["glow"] } };
      });
    }
    if (partImage) closeVisual(partImage.el);
  }

  /** Swaps the song (or removes it), along with its lyrics. */
  function replaceSong(f: File | null, text: string) {
    jobAbort.current?.abort();
    setJob({ phase: "idle", msg: "" });
    audioRef.current?.pause();
    if (song) URL.revokeObjectURL(song.url);
    setSong(f && { url: URL.createObjectURL(f), name: f.name, file: f });
    setLyricsState(text);
    setAnalysis(null);
    setSectionEdits(null);
    visRef.current?.resetSong();
  }

  function onVisual(e: React.ChangeEvent<HTMLInputElement>) {
    const list = [...(e.target.files ?? [])];
    e.target.value = ""; // so picking the same file again still counts
    if (list.length) void addClips(list, clips.length < 2);
  }

  function onSong(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (recRef.current) stopRecording();
    openSeq.current++;
    replaceSong(f, "");
    setRange({ on: false, from: 0, to: 30 });
    setStatus("Song loaded. Press play while the lyrics are being found.");
    void transcribe(f, language);
  }

  // An <audio> that loses its src keeps the old song until it's told to reload.
  useEffect(() => {
    if (!song) audioRef.current?.load();
  }, [song]);

  // ---- projects: everything on the page, saved to a folder on this Mac ----

  const work: Work = {
    aspect,
    language,
    lyrics,
    presetName,
    settings,
    clips: clips.map(({ id, starts, loop, speed }) => ({ id, starts, loop, speed })),
    plan,
    titles,
    sections: sectionEdits,
    range,
    prefs,
  };
  const workKey = docKey(work);
  const workFiles: Record<MediaKind, File> = Object.fromEntries(clips.map((c) => [`clip-${c.id}`, c.file]));
  if (songFile) workFiles.song = songFile;
  if (logo) workFiles.logo = logo.file;
  if (partImage) workFiles.particle = partImage.file;
  const dirty = project ? workKey !== project.key || !sameFiles(workFiles, project.files) : !!(clips.length || song || lyrics.trim() || logo || partImage);

  /** Returns an error message, or empty when it worked. */
  async function storeProject(name: string, asNew: boolean): Promise<string> {
    const into = asNew ? null : project;
    setProjectBusy("Saving…");
    try {
      const send: Record<MediaKind, File> = {};
      const keep: MediaKind[] = [];
      for (const [kind, f] of Object.entries(workFiles)) {
        if (into?.files[kind] === f) keep.push(kind);
        else send[kind] = f;
      }
      const addFont = async (kind: "font" | "titlefont", id: string, had: string | undefined) => {
        if (!isUserFont(id)) return undefined;
        if (had === id) keep.push(kind);
        else {
          const f = await readUserFont(id);
          if (f) send[kind] = f;
        }
        return id;
      };
      const fontId = await addFont("font", settings.lyricStyle.font, into?.fontId);
      const titleFontId = await addFont("titlefont", titles.font, into?.titleFontId);
      const saved = await projects.saveProject({
        id: into?.id ?? null,
        name,
        doc: { ...work, fontId, titleFontId },
        files: send,
        keep,
      });
      setProject({ id: saved.id, name: saved.name, key: workKey, files: workFiles, fontId, titleFontId });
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
      const doc = p.doc;
      let infos = normalizeClips(doc.clips);
      const old = !infos.length && p.media.visual; // a project from before there could be several clips
      if (old) infos = [{ id: "first", starts: [0], loop: "loop", speed: 1 }];
      const [sFile, lFile, fFile, tFile, pFile, ...cFiles] = await Promise.all([
        ...["song", "logo", "font", "titlefont", "particle"].map((k) => projects.getMedia(p, k)),
        ...infos.map((c) => projects.getMedia(p, old ? "visual" : `clip-${c.id}`)),
      ]);
      const restore = async (id: unknown, f: File | null) => {
        if (!f || typeof id !== "string" || !isUserFont(id)) return undefined;
        try {
          const font = await restoreUserFont(id, f);
          setUserFonts((list) => [...list.filter((x) => x.id !== font.id), font]);
        } catch {
          // The text falls back to a standard font.
        }
        return id;
      };
      const fontId = await restore(doc.fontId, fFile);
      const titleFontId = await restore(doc.titleFontId, tFile);
      const list = infos.flatMap((info, i) => (cFiles[i] ? [{ file: cFiles[i], info }] : []));
      const { ok, bad } = await openClips(list);
      const logoEl = lFile && (await openVisual(lFile, false));
      const partEl = pFile && (await openVisual(pFile, false));
      if (seq !== openSeq.current) {
        ok.forEach((c) => closeVisual(c.el)); // you picked something else meanwhile
        return "";
      }
      clipSeq.current++;
      const edits = normalizeSections(doc.sections);
      const next: Work = {
        aspect: (doc.aspect as Aspect) in DIMS ? (doc.aspect as Aspect) : "1:1",
        language: LANGS.some(([v]) => v === doc.language) ? doc.language : "en",
        lyrics: typeof doc.lyrics === "string" ? doc.lyrics : "",
        presetName: typeof doc.presetName === "string" ? doc.presetName.slice(0, 60) : "Default",
        settings: normalizeSettings(doc.settings),
        clips: infos,
        plan: normalizePlan(doc.plan),
        titles: normalizeTitles(doc.titles),
        sections: edits.length ? edits : null,
        range: normalizeRange(doc.range),
        prefs: normalizePrefs(doc.prefs),
      };
      clips.forEach(dropClip);
      if (logo) closeVisual(logo.el);
      if (partImage) closeVisual(partImage.el);
      setPartImage(pFile && partEl instanceof HTMLImageElement ? { file: pFile, el: partEl } : null);
      setClips(ok);
      setClipMsg("");
      setLogo(lFile && logoEl instanceof HTMLImageElement ? { file: lFile, el: logoEl } : null);
      replaceSong(sFile, next.lyrics);
      setAspect(next.aspect);
      setLanguage(next.language);
      setPresetName(next.presetName);
      setSettings(next.settings);
      setPlan(next.plan);
      setTitles(next.titles);
      setSectionEdits(next.sections);
      setRange(next.range);
      setPrefs(next.prefs);
      setPresetMsg("");
      const held: Record<MediaKind, File> = Object.fromEntries(list.map((c) => [`clip-${c.info.id}`, c.file]));
      if (sFile) held.song = sFile;
      if (lFile) held.logo = lFile;
      if (pFile) held.particle = pFile;
      setProject({ id: p.id, name: p.name, key: docKey(next), files: held, fontId, titleFontId });
      // The smooth versions aren't stored; make them again.
      ok.filter((c) => c.loop === "smooth" || c.loop === "bounce").forEach((c) => void makeLoop(c, c.loop));
      projects.rememberProject(p.id);
      setStatus(bad.length ? `Opened “${p.name}”, but couldn't show ${bad.join(", ")}.` : `Opened “${p.name}”.`);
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
    clipSeq.current++;
    clips.forEach(dropClip);
    setClips([]);
    setClipMsg("");
    if (logo) closeVisual(logo.el);
    setLogo(null);
    if (partImage) closeVisual(partImage.el);
    setPartImage(null);
    setTitles((t) => ({ ...t, title: "" })); // the artist usually stays the same
    setRange({ on: false, from: 0, to: 30 });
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
      if (projectBusy || exp.phase !== "idle") return;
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
    if (!dirty && exp.phase === "idle") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, exp.phase]);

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

  function addFile(blob: Blob, name: string, detail = "") {
    const size = `${(blob.size / 1048576).toFixed(1)} MB`;
    setFiles((list) => [...list, { url: URL.createObjectURL(blob), name, detail: detail ? `${size}. ${detail}` : size }]);
  }
  function clearFiles() {
    files.forEach((f) => URL.revokeObjectURL(f.url));
    setFiles([]);
  }
  const fileName = (a: Aspect) => `${baseName(song?.name ?? "")}${range.on ? "-clip" : ""}-${a.replace(":", "x")}`;

  /** Makes the MP4s without playing the song. */
  async function startExport() {
    const buf = songBuf.current;
    const vis = visRef.current;
    if (!buf || !vis || !analysis) return setStatus("Still reading the song. Try again in a moment.");
    if (clips.some((c) => c.preparing)) return setStatus("A clip is still being prepared. Try again in a moment.");
    const ctl = new AbortController();
    expAbort.current = ctl;
    audioRef.current?.pause();
    clearFiles();
    const list = [aspect, ...prefs.also.filter((a) => a !== aspect)];
    const started = performance.now();
    setExp({ phase: "exporting", done: 0, total: 1, label: "Getting ready" });
    vis.hold = true; // the preview gives the graphics chip to the export
    try {
      await document.fonts.ready;
      const ready = await Promise.all(clips.map((c) => forExport(c, ctl.signal)));
      ctl.signal.throwIfAborted();
      for (const [i, a] of list.entries()) {
        let last = 0;
        const blob = await exportVideo({
          song: buf,
          from: range.on ? range.from : 0,
          to: range.on ? range.to : buf.duration,
          width: DIMS[a][0],
          height: DIMS[a][1],
          fps: prefs.fps,
          fadeOut: prefs.fadeOut,
          settings,
          lines: parseLrc(lyrics),
          clips: clips.map((c, j) => ({ info: { id: c.id, starts: c.starts, loop: c.loop, speed: c.speed }, file: ready[j], video: c.video })),
          plan,
          beats: analysis.beats,
          sections,
          titles,
          logo: logo?.el ?? null,
          partImage: partImage?.el ?? null,
          fontFor: fontFamilyFor,
          name: fileName(a),
          signal: ctl.signal,
          onProgress: (done, total) => {
            const now = performance.now();
            if (now - last < 200 && done < total) return;
            last = now;
            const all = i * total + done;
            const left = now - started > 2000 ? ((now - started) / 1000 / all) * (list.length * total - all) : undefined;
            setExp({ phase: "exporting", label: list.length > 1 ? `Exporting ${a}` : "Exporting", done: all, total: list.length * total, left });
          },
        });
        addFile(blob, `${fileName(a)}.mp4`);
      }
      const msg = `${list.length > 1 ? `Your ${list.length} videos are` : "Your video is"} ready. It took ${Math.max(1, Math.round((performance.now() - started) / 1000))}s.`;
      setExp({ phase: "idle", msg });
      setStatus(msg);
      patchUi({ layer: "export", inspectorOpen: true });
    } catch (err) {
      const msg = ctl.signal.aborted ? "Export cancelled." : `The export stopped. ${err instanceof Error ? err.message : ""}`.trim();
      if (!ctl.signal.aborted) console.error("beat-pulse export", err);
      setExp({ phase: "idle", msg, error: !ctl.signal.aborted });
      setStatus(msg);
    } finally {
      vis.hold = false;
      expAbort.current = null;
    }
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
    clearFiles();
    setExp({ phase: "recording" });
    setStatus(`Recording. It stops when the ${range.on ? "section" : "song"} ends, or press Stop.`);
    audio.currentTime = range.on ? range.from : 0;
    try {
      await audio.play();
    } catch {
      session.stop();
      setStatus("The song couldn't start playing, so recording stopped.");
    }
    const end = range.on ? setInterval(() => audio.currentTime >= range.to && stopRecording(), 20) : undefined;
    const raw = await session.done;
    clearInterval(end);
    recRef.current = null;
    setExp({ phase: "converting" });
    setStatus("Making the MP4…");
    const name = fileName(aspect);
    try {
      const body = new FormData();
      body.append("video", raw, raw.type.includes("mp4") ? "in.mp4" : "in.webm");
      body.append("name", name);
      const res = await fetch("/api/beat-pulse/convert", { method: "POST", body });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || "Conversion failed.");
      addFile(await res.blob(), `${name}.mp4`);
      setExp({ phase: "idle", msg: "Your MP4 is ready." });
      setStatus("Your MP4 is ready.");
    } catch (err) {
      // Fall back to the browser's own recording so nothing is lost.
      const ext = raw.type.includes("mp4") ? "mp4" : "webm";
      const msg = err instanceof Error ? err.message : "Conversion failed.";
      addFile(raw, `${name}.${ext}`, `The original ${ext.toUpperCase()} recording.`);
      setExp({ phase: "idle", error: true, msg: `${msg} You can still download the original ${ext.toUpperCase()}.` });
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

  // ---- the app's colours, remembered on this computer ----
  const [theme, setTheme] = useState<ThemeChoice>(loadTheme);
  useEffect(() => saveTheme(theme), [theme]);

  // "Play this section" stops at the section's end.
  const stopAt = useRef<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const a = audioRef.current;
      if (!a || stopAt.current === null) return;
      if (a.currentTime >= stopAt.current) a.pause();
      if (a.paused || a.currentTime >= stopAt.current) stopAt.current = null;
    }, 30);
    return () => clearInterval(id);
  }, []);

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
  const busy = exp.phase !== "idle";
  const fast = canExportFast();
  const now = () => audioRef.current?.currentTime ?? 0;
  const songBase = song ? song.name.replace(/\.[^.]+$/, "") : "";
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
    ) : exp.phase === "exporting" ? (
      <button type="button" onClick={() => expAbort.current?.abort()} className={`bp-btn ${wide ? "h-8 w-full" : ""}`} data-tip="Stop the export" data-tip-align="end">
        <Icon name="stop" size={11} className="text-[var(--bp-rec)]" />
        Cancel <span className="bp-num">{Math.floor((100 * (exp.done ?? 0)) / (exp.total || 1))}%</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={fast ? startExport : startRecording}
        disabled={busy || !song || (fast && !analysis)}
        className={`bp-btn bp-btn-rec ${wide ? "h-8 w-full" : ""}`}
        data-tip={!song ? "Add a song first" : fast ? `Makes an MP4 of ${range.on ? "the chosen section" : "the whole song"}` : "Plays the song from the start and records it"}
        data-tip-align="end"
      >
        <Icon name={fast ? "film" : "record"} size={fast ? 13 : 11} />
        {converting ? "Making MP4…" : fast ? "Export" : "Record"}
      </button>
    );

  const visualPicker = (cls: string, text: React.ReactNode) => (
    <label className={cls} data-tip={clips.length > 1 ? "Add more. Arrange them in the Scene tab" : clips.length ? `Change ${clips[0].file.name}` : "Add images or videos (JPG, PNG, MP4, MOV)"}>
      <Icon name="image" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
      {text}
      <input type="file" multiple disabled={busy} accept="image/*,video/*" onChange={onVisual} className="absolute size-px opacity-0" />
    </label>
  );
  const songPicker = (cls: string, text: React.ReactNode) => (
    <label className={cls} data-tip={song ? `Song: ${song.name}` : "Add a song (MP3, WAV, M4A, or a video's sound)"}>
      <Icon name="music" size={13} className="shrink-0 text-[var(--bp-text-2)]" />
      {text}
      <input type="file" disabled={busy} accept="audio/*,video/*" onChange={onSong} className="absolute size-px opacity-0" />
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
                    on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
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
        {userPresets.length === 0 && <Hint>Looks you save or import appear here. They&apos;re backed up in Movies › T3 Library.</Hint>}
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
                    on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "bg-transparent text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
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

  const clipsBody = (
    <>
      <Section id="scene-media" title="Clips">
        <ClipsPanel
          clips={clips}
          onChange={changeClip}
          onMove={moveClip}
          onRemove={removeClip}
          onAdd={(list) => void addClips(list, false)}
          plan={plan}
          onPlan={(p) => setPlan((s) => ({ ...s, ...p }))}
          duration={analysis?.duration ?? 0}
          now={now}
          message={clipMsg}
          disabled={busy}
        />
        {songPicker("bp-btn relative h-8 justify-start", <span className="min-w-0 truncate">{song?.name || "Add song…"}</span>)}
        <Hint>Adding a song finds its lyrics automatically.</Hint>
      </Section>
    </>
  );

  const titlesBody = (
      <TitlesPanel
        titles={titles}
        patch={(p) => setTitles((s) => ({ ...s, ...p }))}
        userFonts={userFonts}
        logoName={logo?.file.name ?? ""}
        onLogo={(f) => void changeLogo(f)}
        songName={songBase}
      />
  );

  const layoutBody = (
    <>
      <Section id="scene-layout" title="Layout">
        <Row label="Picture">
          <Segmented
            label="Picture"
            value={settings.whole ? "whole" : "crop"}
            options={[
              ["whole", "Whole image", "Never cuts anything off"],
              ["crop", "Crop to fill", "Trims the edges so the picture fills its space"],
            ] as const}
            onChange={(v) => setSettings((s) => ({ ...s, whole: v === "whole", cardShape: s.cardShape === "image" ? "frame" : s.cardShape }))}
          />
        </Row>
        <Row label="Layout">
          <Segmented
            label="Layout"
            value={settings.layout}
            options={[
              ["card", "Card on blur", "Your image floats over a blurred copy of itself"],
              ["fill", "Full frame", "Your image as big as it goes"],
            ] as const}
            onChange={(v: Layout) => set("layout", v)}
          />
        </Row>
        {settings.layout === "card" && (
          <>
            {!settings.whole && <Row label="Card shape">
              <Segmented
                label="Card shape"
                value={settings.cardShape}
                options={[
                  ["frame", `Match ${aspect}`, "Same shape as the video; the picture is cropped to fill it"],
                  ["square", "Square"],
                ] as const}
                onChange={(v: CardShape) => set("cardShape", v)}
              />
            </Row>}
            {settingParam("cardSize", "Card size", 30, 100, 1, "%")}
            {settingParam("cardRadius", "Rounding", 0, 50, 1, "", "Corner rounding of the card")}
          </>
        )}
      </Section>
      <Section id="scene-bg" title="Background">
        <Row label="Colour" tip="Shown behind everything, and around a full-frame image">
          <ColorField label="Background colour" value={settings.bg} onChange={(v) => set("bg", v)} />
        </Row>
        {settings.layout === "card" || settings.whole ? (
          <>
            {settingParam("bgBlur", "Blur", 0, 100, 1, "", "How blurred the copy behind the card is")}
            {settingParam("bgDim", "Darkness", 0, 90, 1, "", "Darkens the background so the card stands out")}
            {settingParam("bgDrift", "Drift", 0, 100, 1, "", "Slow movement of the background")}
          </>
        ) : (
          <Hint>Blur, darkness and drift show when the picture doesn&apos;t fill the frame.</Hint>
        )}
      </Section>
    </>
  );

  const milkdropBody = (
    <>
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

  const pulseBody = (
    <>
      <Section id="motion-pulse" title="Pulse">
        {settingParam("master", "Master", 0, 150, 1, "%", "Scales every effect at once")}
        {settingParam("sensitivity", "Hit sensitivity", 0, 100, 1, "", "Higher catches softer drum hits")}
      </Section>
      <Section id="motion-song" title="Follow the song">
        {settingParam("follow", "Amount", 0, 100, 1, "", "Calms the effects in quiet parts and builds them up in the peaks", offIfZero)}
        <Hint>
          {!analysis
            ? "Calms the effects in quiet parts and builds them up in the peaks. Add a song to find its parts."
            : `${sections.length === 1 ? "This song sounds even all the way through" : `Found ${sections.length} parts`}. Click a coloured label under the waveform to change it between quiet, steady and peak.`}
        </Hint>
        {analysis && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              className="bp-btn"
              data-tip="Starts a new part where the song is now"
              onClick={() => {
                const t = Math.round(now() * 100) / 100;
                if (sections.some((x) => Math.abs(x.t - t) < 0.5)) return;
                const i = indexAt(sections.map((x) => x.t), t);
                setSectionEdits([...sections.slice(0, i + 1), { t, level: sections[i]?.level ?? "steady" }, ...sections.slice(i + 1)]);
              }}
            >
              <Icon name="plus" size={13} />
              Split here
            </button>
            <button type="button" className="bp-btn" disabled={!sectionEdits} onClick={() => setSectionEdits(null)} data-tip="Goes back to the parts found automatically">
              <Icon name="reset" size={13} />
              Undo changes
            </button>
          </div>
        )}
      </Section>
      <Section id="motion-feel" title="Feel">
        {settingParam("snap", "Snap", 0, 100, 1, "", "How fast effects hit their peak")}
        {settingParam("release", "Release", 60, 1000, 10, " ms", "How long a hit takes to fade")}
        {settingParam("bounce", "Bounce", 0, 100, 1, "", "How much effects overshoot and wobble")}
      </Section>
    </>
  );

  const motionFxBody = (
    <>
      <Section id="motion-fx" title="Motion effects">
        <div className="grid grid-cols-[minmax(0,1fr)_64px] gap-1.5 text-[10.5px] text-[var(--bp-text-3)]">
          <span>Amount</span>
          <span>Reacts to</span>
        </div>
        {fxRows(MOTION_FX)}
      </Section>
    </>
  );

  const particlesBody = (
      <ParticlesPanel
        parts={settings.parts}
        patch={patchParts}
        on={settings.effects.particles.amount > 0}
        amountRow={fxRows(["particles"])}
        imageName={partImage?.file.name ?? ""}
        onImage={(f) => void changePartImage(f)}
      />
  );

  const lookFxBody = (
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

  const exportBody = (
    <ExportPanel
      aspect={aspect}
      onAspect={setAspect}
      prefs={prefs}
      onPrefs={(p) => setPrefs((s) => ({ ...s, ...p }))}
      range={range}
      onRange={setRange}
      analysis={analysis}
      now={now}
      onHook={(len) => {
        if (!analysis) return;
        const from = Math.round(findHook(analysis, sections, len) * 100) / 100;
        setRange({ on: true, from, to: Math.min(analysis.duration, from + len) });
        if (audioRef.current) audioRef.current.currentTime = from;
      }}
      onListen={() => {
        const a = audioRef.current;
        if (!a) return;
        a.currentTime = range.from;
        stopAt.current = range.to;
        void a.play().catch(() => {});
      }}
      exp={exp}
      files={files}
      fast={fast}
      button={recordButton(true)}
      onRecord={startRecording}
      canRecord={!!song}
    />
  );

  const lyricsBody = (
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
    />
  );

  const spectrumOn = settings.spec.on;
  const partsOn = settings.effects.particles.amount > 0;
  const LAYERS: Layer[] = [
    { id: "look", group: "", name: "Look", icon: "presets", meta: presetName + (edited ? " · edited" : ""), body: looksTab },
    { id: "clips", group: "Background", name: "Clips", icon: "film", meta: clips.length ? `${clips.length}` : "none", body: clipsBody },
    { id: "layout", group: "Background", name: "Layout and backdrop", icon: "image", meta: settings.layout === "card" ? "card" : "full", body: layoutBody },
    { id: "milkdrop", group: "Background", name: "MilkDrop", icon: "sparkle", on: settings.md, onToggle: (v) => set("md", v), body: milkdropBody },
    { id: "spectrum", group: "Visualizers", name: "Spectrum", icon: "bars", on: spectrumOn, onToggle: (v) => patchSpec({ on: v }), body: <SpectrumPanel key="spec" spec={settings.spec} patch={patchSpec} frame={[cw, ch]} accent={settings.accent} /> },
    { id: "particles", group: "Visualizers", name: "Particles", icon: "sparkle", meta: partsOn ? settings.parts.style : "off", body: particlesBody },
    { id: "lyrics", group: "Text", name: "Lyrics", icon: "wand", on: settings.showLyrics, onToggle: (v) => set("showLyrics", v), body: lyricsBody },
    { id: "titles", group: "Text", name: "Title and logo", icon: "wand", on: titles.on, onToggle: (v) => setTitles((t) => ({ ...t, on: v })), body: titlesBody },
    { id: "pulse", group: "Motion", name: "Pulse and feel", icon: "motion", meta: `${settings.master}%`, body: pulseBody },
    { id: "motionfx", group: "Motion", name: "Motion effects", icon: "motion", body: motionFxBody },
    { id: "lookfx", group: "Motion", name: "Look effects", icon: "sparkle", body: lookFxBody },
    { id: "export", group: "", name: "Export", icon: "film", body: exportBody },
  ];
  const layer = LAYERS.find((l) => l.id === ui.layer) ?? LAYERS[0];

  // ---- what's on screen when, for the rows under the waveform ----
  const songLen = analysis?.duration ?? 0;
  const tracks: Track[] = (() => {
    const out: Track[] = [];
    const timed = plan.mode === "times" || clips.length === 1;
    const turns = clips.flatMap((c) => c.starts.map((t) => ({ t, label: c.file.name }))).sort((a, b) => a.t - b.t);
    out.push({
      id: "clips",
      name: "Clips",
      on: clips.length > 0,
      blocks: timed
        ? turns.map((x, i) => ({ from: x.t, to: turns[i + 1]?.t ?? songLen, label: x.label }))
        : [{ from: 0, to: songLen, label: plan.mode === "beats" ? `Take turns every ${plan.every} beats` : "Change with each part of the song" }],
    });
    if (settings.md) out.push({ id: "milkdrop", name: "MilkDrop", on: true, blocks: [] });
    out.push({ id: "spectrum", name: "Spectrum", on: spectrumOn, blocks: [] });
    out.push({ id: "particles", name: "Particles", on: partsOn, blocks: [] });
    const lines = ls.filter((l): l is { t: number; text: string } => l.t != null && !!l.text);
    out.push({
      id: "lyrics",
      name: "Lyrics",
      on: settings.showLyrics && lines.length > 0,
      blocks: lines.map((l, i) => ({ from: l.t, to: Math.min(lines[i + 1]?.t ?? songLen, l.t + 8), label: l.text })),
    });
    const s = Math.min(titles.seconds, songLen);
    out.push({
      id: "titles",
      name: "Title",
      on: titles.on && !!(titles.title || titles.artist),
      blocks:
        titles.show === "all" ? [] : titles.show === "ends" ? [{ from: 0, to: s, label: titles.title || titles.artist }, { from: songLen - s, to: songLen, label: titles.title || titles.artist }] : [{ from: 0, to: s, label: titles.title || titles.artist }],
    });
    return out;
  })();

  // ---- splitter dragging ----
  function dragInspector(e: React.PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.dataset.dragging = "true";
    const move = (ev: PointerEvent) => patchUi({ inspectorW: clampW(window.innerWidth - 8 - ev.clientX) });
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
    <div className="bp-app flex min-h-dvh flex-col gap-2 px-2 pb-2 lg:h-dvh lg:overflow-hidden" style={themeStyle(theme)}>
      {/* ---- top bar ---- */}
      <header className="-mx-2 flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5">
        <div className="flex items-center gap-1">
          <Link href="/" className="bp-btn bp-btn-ghost bp-icon-btn" aria-label="Back to Mission Control" data-tip="Mission Control" data-tip-align="start">
            <Icon name="back" size={14} />
          </Link>
          <span className="flex items-center gap-2 pr-1 text-[13px] font-semibold tracking-[-0.01em]">
            <Image src={t3Logo} alt="" width={22} height={22} loading="eager" />
            T3
          </span>
        </div>
        <ProjectMenu
          open={projectsOpen}
          onOpenChange={setProjectsOpen}
          current={project}
          suggestedName={songBase.slice(0, 60)}
          dirty={dirty}
          busy={projectBusy}
          locked={busy ? "Wait until the video is finished." : ""}
          onSave={storeProject}
          onOpen={openProject}
          onDelete={removeProject}
          onNew={newProject}
        />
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
            <span className="bp-num min-w-[26px] text-right text-[13px] font-semibold">{analysis?.bpm || bpm || "—"}</span>
            <span className="text-[10px] font-semibold text-[var(--bp-text-3)]">BPM</span>
          </div>
          <div className="hidden h-5 w-px bg-[var(--bp-border-strong)] sm:block" />
          <ThemeMenu value={theme} onChange={setTheme} />
          <button
            type="button"
            className="bp-btn bp-btn-ghost bp-icon-btn max-lg:hidden"
            aria-pressed={ui.layersOpen}
            aria-label="Layers panel"
            data-tip={ui.layersOpen ? "Hide layers" : "Show layers"}
            onClick={() => patchUi({ layersOpen: !ui.layersOpen })}
          >
            <Icon name="panelLeft" size={15} />
          </button>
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
            aria-label="Settings panel"
            data-tip={ui.inspectorOpen ? "Hide settings" : "Show settings"}
            data-tip-align="end"
            onClick={() => patchUi({ inspectorOpen: !ui.inspectorOpen })}
          >
            <Icon name="panelRight" size={15} />
          </button>
          {recordButton()}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-2 lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-rows-[minmax(0,1fr)_auto]">
        {/* ---- layers ---- */}
        <nav className={`bp-box flex min-h-0 flex-col max-lg:order-3 lg:col-start-1 lg:row-start-1 lg:w-[236px] ${ui.layersOpen ? "" : "lg:hidden"}`} aria-label="Layers">
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[var(--bp-border)] pl-3 pr-1.5">
            <span className="flex-1 font-semibold">Layers</span>
            {visualPicker("bp-btn bp-btn-ghost relative h-7 px-2 text-[11.5px]", <><Icon name="plus" size={12} />Add clip</>)}
          </div>
          <ul className="bp-scroll m-0 flex list-none gap-px overflow-auto p-1.5 max-lg:flex-row lg:flex-col" role="list">
            {LAYERS.map((l, i) => {
              const first = l.group && LAYERS[i - 1]?.group !== l.group;
              const folded = !!l.group && ui.folded.includes(l.group);
              const on = l.id === layer.id;
              return (
                <li key={l.id} className="contents">
                  {first && (
                    <button
                      type="button"
                      aria-expanded={!folded}
                      onClick={() => patchUi({ folded: folded ? ui.folded.filter((g) => g !== l.group) : [...ui.folded, l.group] })}
                      className="mt-1.5 flex h-6 shrink-0 cursor-pointer items-center gap-1 border-0 bg-transparent px-1.5 text-left text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--bp-text-3)] hover:text-[var(--bp-text)] max-lg:hidden"
                    >
                      <Icon name="chevronDown" size={11} className={folded ? "-rotate-90" : ""} />
                      {l.group}
                    </button>
                  )}
                  {(
                    <div
                      className={`flex h-8 shrink-0 items-center gap-2 rounded-[var(--bp-r)] pr-1.5 ${l.group ? "lg:pl-5" : ""} pl-2 ${
                        on ? "bg-[var(--bp-accent-soft)] text-[var(--bp-strong)]" : "text-[var(--bp-text)] hover:bg-[var(--bp-hover)]"
                      } ${folded ? "lg:hidden" : ""}`}
                    >
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => patchUi({ layer: l.id, inspectorOpen: true })}
                        className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-inherit"
                      >
                        <Icon name={l.icon} size={13} className={on ? "text-[var(--bp-accent)]" : "text-[var(--bp-text-3)]"} />
                        <span className="truncate whitespace-nowrap font-medium">{l.name}</span>
                        {l.meta && <span className="ml-auto truncate pl-1 text-[10.5px] text-[var(--bp-text-3)] max-lg:hidden">{l.meta}</span>}
                      </button>
                      {l.onToggle && <span className="max-lg:hidden"><Switch checked={!!l.on} onChange={l.onToggle} label={`${l.name} on video`} /></span>}
                    </div>
                  )}
                  {l.id === "clips" && !folded &&
                    clips.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => patchUi({ layer: "clips", inspectorOpen: true })}
                        className="flex h-7 shrink-0 cursor-pointer items-center gap-2 rounded-[var(--bp-r)] border-0 bg-transparent pl-10 pr-1.5 text-left text-[11.5px] text-[var(--bp-text-2)] hover:bg-[var(--bp-hover)] max-lg:hidden"
                      >
                        <Icon name={c.video ? "film" : "image"} size={11} className="shrink-0 text-[var(--bp-text-3)]" />
                        <span className="min-w-0 flex-1 truncate">{c.file.name}</span>
                        <span className="bp-num shrink-0 text-[10.5px] text-[var(--bp-text-3)]">{c.starts.map((t) => clock(t).replace(/\.\d$/, "")).join(" · ")}</span>
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* ---- preview and lyrics ---- */}
        <div className="flex min-h-0 min-w-0 flex-col lg:col-start-2 lg:row-start-1">
          <section className="bp-box flex min-h-0 flex-1 flex-col gap-2 p-2" aria-label="Preview">
            <div className="bp-viewport relative flex min-h-[300px] flex-1 items-center justify-center overflow-hidden rounded-[var(--bp-r-lg)] p-5 max-lg:h-[52vh] max-lg:flex-none">
            <canvas
              ref={canvasRef}
              width={cw}
              height={ch}
              role="img"
              aria-label="Visualizer preview"
              className="block max-h-full max-w-full shadow-[0_0_0_1px_var(--bp-border-strong),0_24px_64px_rgba(0,0,0,0.55)]"
            />
            {exp.phase === "exporting" && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white">
                <span className="bp-num text-[13px] font-semibold">{exportLabel(exp)}</span>
                <span className="h-1.5 w-[220px] overflow-hidden rounded-full bg-[var(--bp-track)]">
                  <span className="block h-full bg-[var(--bp-accent)]" style={{ width: `${(100 * (exp.done ?? 0)) / (exp.total || 1)}%` }} />
                </span>
              </div>
            )}
            {(recording || converting) && (
              <div className="pointer-events-none absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-[3px] bg-black/65 px-2 py-1 text-[10.5px] font-semibold tracking-[0.06em] text-white">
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
            {!song && !clips.length && (
              <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-[var(--bp-r-lg)] border border-[var(--bp-border-strong)] bg-[var(--bp-panel)]/95 p-1.5 shadow-lg">
                {visualPicker("bp-btn relative", "Add image or video")}
                {songPicker("bp-btn relative", "Add song")}
              </div>
            )}
          </div>
            <div className="flex min-h-7 flex-wrap items-center gap-2 px-1">
              <div className="w-[168px]">
                <Segmented
                  label="Format"
                  value={aspect}
                  disabled={busy}
                  options={[
                    ["1:1", "1:1", busy ? "Locked while exporting" : "Square, 1080 × 1080"],
                    ["9:16", "9:16", busy ? "Locked while exporting" : "Story, 1080 × 1920"],
                    ["16:9", "16:9", busy ? "Locked while exporting" : "Wide, 1920 × 1080"],
                  ] as const}
                  onChange={(v: Aspect) => setAspect(v)}
                />
              </div>
              <span className="bp-num text-[11px] text-[var(--bp-text-3)]">
                {cw} × {ch}
              </span>
              <span className="ml-auto">{visualPicker("bp-btn relative max-w-[220px]", <span className="min-w-0 truncate">{clips.length > 1 ? `${clips.length} clips` : (clips[0]?.file.name ?? "Add image or video")}</span>)}</span>
            </div>
          </section>

          {/* ---- lyrics dock ---- */}
          {ui.lyricsOpen && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize lyrics panel"
              tabIndex={0}
              className="bp-grip h-2 cursor-row-resize max-lg:hidden"
              onPointerDown={dragLyrics}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp") patchUi({ lyricsH: clampH(ui.lyricsH + 16) });
                if (e.key === "ArrowDown") patchUi({ lyricsH: clampH(ui.lyricsH - 16) });
              }}
            />
          )}
          <section
            className={`bp-box flex shrink-0 flex-col ${ui.lyricsOpen ? "" : "mt-2"}`}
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
              <span className={`flex min-w-0 flex-1 items-center gap-1.5 text-[11.5px] ${job.phase === "error" ? "text-[var(--bp-error)]" : "text-[var(--bp-text-2)]"}`} aria-live="polite">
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

        {/* ---- settings ---- */}
        <aside
          className={`bp-box relative flex min-h-0 flex-col max-lg:order-4 lg:col-start-3 lg:row-start-1 lg:w-[var(--bp-insp)] ${ui.inspectorOpen ? "" : "lg:hidden"}`}
          style={{ "--bp-insp": `${ui.inspectorW}px` } as React.CSSProperties}
          aria-label="Inspector"
        >
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize inspector"
            aria-valuenow={ui.inspectorW}
            aria-valuemin={MIN_W}
            aria-valuemax={MAX_W}
            tabIndex={0}
            className="bp-grip absolute inset-y-3 -left-[7px] z-10 w-1.5 cursor-col-resize rounded-full max-lg:hidden"
            onPointerDown={dragInspector}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") patchUi({ inspectorW: clampW(ui.inspectorW + 16) });
              if (e.key === "ArrowRight") patchUi({ inspectorW: clampW(ui.inspectorW - 16) });
            }}
          />
          <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-[var(--bp-border)] px-3">
            <span className="text-[var(--bp-text-3)]">{layer.group || "Project"}</span>
            <span className="text-[var(--bp-text-3)]">/</span>
            <h2 className="m-0 min-w-0 flex-1 truncate text-[12px] font-semibold">{layer.name}</h2>
            {layer.onToggle && (
              <span className="flex items-center gap-1.5 text-[11px] text-[var(--bp-text-2)]">
                On video
                <Switch checked={!!layer.on} onChange={layer.onToggle} label={`${layer.name} on video`} />
              </span>
            )}
          </div>
          <div id="inspector-body" className="bp-scroll relative min-h-0 flex-1 overflow-y-auto lg:overscroll-contain">
            {LAYERS.map((l) => (
              <div key={l.id} hidden={l.id !== layer.id}>
                {l.body}
              </div>
            ))}
          </div>
        </aside>

        {/* ---- song: play controls and timeline ---- */}
        <section className="bp-box flex shrink-0 flex-col max-lg:order-2 lg:col-span-3 lg:row-start-2" aria-label="Song">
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
          <Transport audioRef={audioRef} hasSong={!!song} recording={busy} onLevel={setLevel} extra={
              <>
                <button
                  type="button"
                  className="bp-btn bp-btn-ghost h-7 px-2 text-[11.5px]"
                  aria-pressed={ui.tracksOpen}
                  disabled={!song}
                  onClick={() => patchUi({ tracksOpen: !ui.tracksOpen })}
                  data-tip={ui.tracksOpen ? "Hide the layer rows" : "Show when each layer is on screen"}
                  data-tip-pos="top"
                >
                  <Icon name="layers" size={13} />
                  Rows
                </button>
                {songPicker("bp-btn relative h-7 max-w-[220px]", <span className="min-w-0 truncate">{song?.name || "Choose song"}</span>)}
              </>
            }
          />
          {song && (
            <Timeline
              audioRef={audioRef}
              analysis={analysis}
              sections={sections}
              onSections={setSectionEdits}
              marks={plan.mode === "times" || clips.length === 1 ? clips.flatMap((c) => c.starts.map((t) => ({ t, label: c.file.name }))).sort((a, b) => a.t - b.t) : []}
              range={range}
              onRange={setRange}
              disabled={busy}
            />
          )}
          {song && ui.tracksOpen && (
            <LayerTracks audioRef={audioRef} duration={songLen} tracks={tracks} selected={layer.id} onSelect={(id) => patchUi({ layer: id as LayerId, inspectorOpen: true })} disabled={busy} />
          )}
        </section>
      </div>

      {/* ---- status bar ---- */}
      <footer className="-mb-1 -mt-1 flex h-5 shrink-0 items-center gap-3 px-1 text-[11px] text-[var(--bp-text-3)]">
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

type LayerId = "look" | "clips" | "layout" | "milkdrop" | "spectrum" | "particles" | "lyrics" | "titles" | "pulse" | "motionfx" | "lookfx" | "export";
const LAYER_IDS: LayerId[] = ["look", "clips", "layout", "milkdrop", "spectrum", "particles", "lyrics", "titles", "pulse", "motionfx", "lookfx", "export"];
// Where each of the old tabs went, for layouts saved before the layer list.
const FROM_TAB: Record<string, LayerId> = { looks: "look", scene: "clips", motion: "pulse", effects: "lookfx", spectrum: "spectrum", text: "lyrics", output: "export" };
type Layer = { id: LayerId; group: string; name: string; icon: IconName; meta?: string; on?: boolean; onToggle?: (v: boolean) => void; body: React.ReactNode };
type UiPrefs = { inspectorW: number; lyricsH: number; inspectorOpen: boolean; lyricsOpen: boolean; layersOpen: boolean; tracksOpen: boolean; layer: LayerId; folded: string[] };
const UI_KEY = "beatPulse.ui.v1";
const MIN_W = 320;
const MAX_W = 560;
const clampW = (w: number) => Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));
const clampH = (h: number) => Math.round(Math.min(480, Math.max(110, h)));
const UI_DEFAULTS: UiPrefs = { inspectorW: 360, lyricsH: 180, inspectorOpen: true, lyricsOpen: true, layersOpen: true, tracksOpen: true, layer: "look", folded: [] };

function loadUi(): UiPrefs {
  try {
    const r = JSON.parse(localStorage.getItem(UI_KEY) || "{}") as Partial<UiPrefs> & { tab?: string };
    const layer = LAYER_IDS.includes(r.layer as LayerId) ? (r.layer as LayerId) : (FROM_TAB[r.tab ?? ""] ?? "look");
    return {
      inspectorW: clampW(Number(r.inspectorW) || UI_DEFAULTS.inspectorW),
      lyricsH: clampH(Number(r.lyricsH) || UI_DEFAULTS.lyricsH),
      inspectorOpen: typeof r.inspectorOpen === "boolean" ? r.inspectorOpen : true,
      lyricsOpen: typeof r.lyricsOpen === "boolean" ? r.lyricsOpen : true,
      layersOpen: typeof r.layersOpen === "boolean" ? r.layersOpen : true,
      tracksOpen: typeof r.tracksOpen === "boolean" ? r.tracksOpen : true,
      layer,
      folded: Array.isArray(r.folded) ? r.folded.filter((g): g is string => typeof g === "string").slice(0, 10) : [],
    };
  } catch {
    return UI_DEFAULTS;
  }
}

// ---- captions ----

/** A look's settings with the caption, song-section and cropping settings taken from the current ones. */
function keepCaptions(look: Settings, cur: Settings): Settings {
  return { ...look, follow: cur.follow, whole: cur.whole, showLyrics: cur.showLyrics, lyricPos: cur.lyricPos, lyricSize: cur.lyricSize, lyricStyle: cur.lyricStyle };
}

const NO_SECTIONS: SongSection[] = [];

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
