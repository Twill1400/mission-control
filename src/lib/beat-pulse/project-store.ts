// Server-only: saved projects, one folder each in ~/Movies/Beat Pulse Projects.
// A folder holds project.json plus copies of the clips, the song, the logo
// and any uploaded fonts, so moving or deleting the originals can't break it.
import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { safeExt } from "./local-tools";
import { isMediaKind, type MediaInfo, type MediaKind, type Project, type ProjectDoc, type ProjectSummary } from "./project-types";

const ROOT = process.env.BEAT_PULSE_PROJECTS_DIR || path.join(homedir(), "Movies", "Beat Pulse Projects");
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

type StoredMedia = MediaInfo & { file: string };
type Stored = { version: 1; name: string; savedAt: number; doc: ProjectDoc; media: Partial<Record<MediaKind, StoredMedia>> };

export const validId = (id: string) => ID.test(id);
const dirOf = (id: string) => {
  if (!validId(id)) throw new Error("Bad project id");
  return path.join(ROOT, id);
};

async function readStored(id: string): Promise<Stored | null> {
  try {
    const s = JSON.parse(await readFile(path.join(dirOf(id), "project.json"), "utf8")) as Stored;
    return s && typeof s.name === "string" && s.doc ? { ...s, media: s.media ?? {} } : null;
  } catch {
    return null;
  }
}

function toProject(id: string, s: Stored): Project {
  const media: Project["media"] = {};
  for (const [k, m] of Object.entries(s.media)) {
    if (m && isMediaKind(k)) media[k] = { name: m.name, type: m.type, size: m.size };
  }
  return { id, name: s.name, savedAt: s.savedAt, doc: s.doc, media };
}

/** Newest first. Folders that aren't projects are skipped. */
export async function listProjects(): Promise<ProjectSummary[]> {
  const names = await readdir(ROOT).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return [] as string[];
    throw err;
  });
  const all = await Promise.all(
    names.filter(validId).map(async (id) => {
      const s = await readStored(id);
      return s && { id, name: s.name, savedAt: s.savedAt, song: s.media.song?.name ?? null };
    }),
  );
  return all.filter((p) => p !== null).sort((a, b) => b.savedAt - a.savedAt);
}

export async function getProject(id: string): Promise<Project | null> {
  const s = await readStored(id);
  return s && toProject(id, s);
}

export async function getMedia(id: string, kind: MediaKind): Promise<{ path: string; info: MediaInfo } | null> {
  const m = (await readStored(id))?.media[kind];
  // basename: the stored name can only ever point inside this project's folder.
  return m ? { path: path.join(dirOf(id), path.basename(m.file)), info: m } : null;
}

/**
 * Creates a project, or replaces one when `id` is given. Media kinds listed in
 * `keep` stay as they are, new files are written, and anything else is dropped.
 * The old version stays intact until the new one is completely written.
 */
export async function saveProject(input: {
  id: string | null;
  name: string;
  doc: ProjectDoc;
  files: Partial<Record<MediaKind, File>>;
  keep: MediaKind[];
}): Promise<Project | null> {
  const old = input.id ? await readStored(input.id) : null;
  if (input.id && !old) return null;
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "project";
  const id = input.id ?? `${slug}-${randomBytes(3).toString("hex")}`;
  const dir = dirOf(id);
  await mkdir(dir, { recursive: true });

  const media: Stored["media"] = {};
  const written: string[] = [];
  try {
    for (const k of new Set([...Object.keys(input.files), ...input.keep])) {
      const f = input.files[k];
      if (f) {
        const file = `${k}-${randomBytes(3).toString("hex")}.${safeExt(f.name, "bin")}`;
        written.push(file);
        await pipeline(Readable.fromWeb(f.stream() as unknown as NodeReadableStream), createWriteStream(path.join(dir, file)));
        media[k] = { name: f.name.slice(0, 200), type: f.type, size: f.size, file };
      } else {
        // The one picture of an older project is "visual" there and its first clip here.
        const was = old?.media[k] ?? (k === "clip-first" ? old?.media.visual : undefined);
        if (!was) throw new Error(`Nothing saved for ${k}`);
        media[k] = was;
      }
    }
    const stored: Stored = { version: 1, name: input.name, savedAt: Date.now(), doc: input.doc, media };
    const tmp = path.join(dir, "project.json.tmp");
    await writeFile(tmp, JSON.stringify(stored, null, 2));
    await rename(tmp, path.join(dir, "project.json"));
    // Only now is the previous media safe to remove.
    const used = new Set(Object.values(media).map((m) => m?.file));
    for (const m of Object.values(old?.media ?? {})) {
      const was = m?.file;
      if (was && !used.has(was)) await rm(path.join(dir, path.basename(was)), { force: true });
    }
    return toProject(id, stored);
  } catch (err) {
    if (old) await Promise.all(written.map((f) => rm(path.join(dir, f), { force: true })));
    else await rm(dir, { recursive: true, force: true });
    throw err;
  }
}

export async function deleteProject(id: string): Promise<boolean> {
  if (!(await readStored(id))) return false;
  await rm(dirOf(id), { recursive: true, force: true });
  return true;
}

/** True when another website is making this request through the browser. */
export const crossSite = (request: Request) => request.headers.get("sec-fetch-site") === "cross-site";
