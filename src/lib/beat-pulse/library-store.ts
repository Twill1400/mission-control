// Server-only: your looks, spectrum styles, text styles and fonts, kept in
// ~/Movies/Beat Pulse Library so clearing a browser's data can't erase them.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { LIBRARY_KINDS, type Library, type LibraryKind } from "./library-types";

const ROOT = process.env.BEAT_PULSE_LIBRARY_DIR || path.join(homedir(), "Movies", "Beat Pulse Library");
const INDEX = path.join(ROOT, "library.json");
const FONTS = path.join(ROOT, "Fonts");
const FONT_ID = /^user:[a-z0-9-]{3,40}$/;
const MAX_ITEMS = 500;

type Stored = Library & { version: 1; files: Record<string, string> };
const empty = (): Stored => ({ version: 1, looks: {}, spectrum: {}, text: {}, fonts: {}, files: {} });

export const validFontId = (id: string) => FONT_ID.test(id);

async function load(): Promise<Stored> {
  let text: string;
  try {
    text = await readFile(INDEX, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw err;
  }
  // A damaged file throws here rather than being silently replaced with an empty library.
  return { ...empty(), ...(JSON.parse(text) as Stored) };
}

async function store(lib: Stored) {
  await mkdir(ROOT, { recursive: true });
  const tmp = `${INDEX}.${randomBytes(3).toString("hex")}.tmp`;
  await writeFile(tmp, JSON.stringify(lib, null, 2));
  await rename(tmp, INDEX);
}

// One change at a time, so two tabs saving together can't lose each other's work.
let queue: Promise<unknown> = Promise.resolve();
function change<T>(fn: (lib: Stored) => Promise<T> | T): Promise<T> {
  const next = queue.then(async () => {
    const lib = await load();
    const out = await fn(lib);
    await store(lib);
    return out;
  });
  queue = next.catch(() => {});
  return next;
}

export async function readLibrary(): Promise<Library> {
  const { looks, spectrum, text, fonts } = await load();
  return { looks, spectrum, text, fonts };
}

export function putItem(kind: LibraryKind, name: string, value: unknown) {
  return change((lib) => {
    if (!Object.hasOwn(lib[kind], name) && Object.keys(lib[kind]).length >= MAX_ITEMS) throw new Error("Library is full");
    // defineProperty: a name like "__proto__" is stored as plain data.
    Object.defineProperty(lib[kind], name, { value, enumerable: true, configurable: true, writable: true });
  });
}
export function dropItem(kind: LibraryKind, name: string) {
  return change((lib) => void delete lib[kind][name]);
}
export const isKind = (k: unknown): k is LibraryKind => LIBRARY_KINDS.includes(k as LibraryKind);

export function putFont(id: string, name: string, data: Buffer) {
  return change(async (lib) => {
    const label = name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 40) || "Font";
    const file = lib.files[id] ?? `${label} ${id.slice(-5)}.font`;
    await mkdir(FONTS, { recursive: true });
    await writeFile(path.join(FONTS, path.basename(file)), data);
    lib.fonts[id] = name;
    lib.files[id] = file;
  });
}
export function dropFont(id: string) {
  return change(async (lib) => {
    const file = lib.files[id];
    if (file) await rm(path.join(FONTS, path.basename(file)), { force: true });
    delete lib.fonts[id];
    delete lib.files[id];
  });
}
export async function readFont(id: string): Promise<Buffer | null> {
  const file = (await load()).files[id];
  return file ? readFile(path.join(FONTS, path.basename(file))).catch(() => null) : null;
}
