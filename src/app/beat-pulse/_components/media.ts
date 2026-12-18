// Opening the files a project is made of: clips, logo and the song's samples.
import type { Visual } from "@/lib/beat-pulse/engine";
import type { LoopMode } from "@/lib/beat-pulse/scene";

export type StudioClip = {
  id: string;
  file: File; // as you added it
  play: File; // what's shown: the same file, or a version prepared to loop smoothly
  video: boolean;
  el: Visual;
  starts: number[];
  ends: (number | null)[];
  loop: LoopMode;
  speed: number;
  preparing?: boolean;
};

export const isVideoFile = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
export const newClipId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");

export function openVisual(f: File, video: boolean): Promise<Visual | null> {
  const url = URL.createObjectURL(f);
  return new Promise((resolve) => {
    const fail = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    if (video) {
      // Muted: the song is the sound. The engine plays it in time with the song.
      const v = document.createElement("video");
      v.muted = true;
      v.loop = true;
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

export function closeVisual(el: Visual) {
  el.onerror = null;
  if (el instanceof HTMLVideoElement) el.pause();
  URL.revokeObjectURL(el.src);
}

async function post(url: string, body: FormData, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { method: "POST", body, signal });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message || "Something went wrong.");
  return res.blob();
}

/** Makes a version of a video that repeats without a jump, or ("plain") one that's just quick to export. */
export async function prepareLoop(file: File, mode: "smooth" | "bounce" | "plain", signal?: AbortSignal): Promise<File> {
  const body = new FormData();
  body.append("video", file, file.name);
  body.append("mode", mode);
  return new File([await post("/api/beat-pulse/loop", body, signal)], file.name, { type: "video/mp4" });
}

/** The song's samples, for analysis and export. */
export async function decodeSong(file: File): Promise<AudioBuffer> {
  const ac = new OfflineAudioContext(2, 1, 48000);
  try {
    return await ac.decodeAudioData(await file.arrayBuffer());
  } catch {
    const body = new FormData();
    body.append("file", file, file.name);
    return ac.decodeAudioData(await (await post("/api/beat-pulse/audio", body)).arrayBuffer());
  }
}

const quick = new WeakMap<File, File>();
/** The clip in a form the fast export gets through quickly. Remembered, so exporting again doesn't redo it. */
export async function forExport(c: StudioClip, signal: AbortSignal): Promise<File> {
  if (!c.video || c.play !== c.file) return c.play; // prepared loops already are
  let f = quick.get(c.file);
  if (!f) {
    try {
      f = await prepareLoop(c.file, "plain", signal);
      quick.set(c.file, f);
    } catch {
      return c.file; // slower, but it works
    }
  }
  return f;
}
