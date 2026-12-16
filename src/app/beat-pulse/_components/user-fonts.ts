// Font files you add yourself. They're kept in this browser (IndexedDB) and
// backed up on this Mac, never uploaded anywhere, and registered with the page
// so the captions can use them.
import { noteChange, type LocalFonts } from "@/lib/beat-pulse/library-sync";
import { USER_FONT_PREFIX, userFontFamily } from "@/lib/beat-pulse/lyric-style";

export type UserFont = { id: string; name: string };
type Stored = UserFont & { data: ArrayBuffer; added: number };

const DB = "beatPulse.fonts";
const STORE = "fonts";
const MAX_BYTES = 15 * 1024 * 1024;
export const FONT_ACCEPT = ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        t.onerror = t.onabort = () => {
          db.close();
          reject(t.error ?? req.error);
        };
      }),
  );
}

const registered = new Set<string>();

/** Adds the font to the page (once) and waits until it's usable. Throws if the file isn't a font. */
async function register(id: string, data: ArrayBuffer) {
  if (registered.has(id)) return;
  const face = new FontFace(userFontFamily(id), data);
  await face.load();
  document.fonts.add(face);
  registered.add(id);
}

/** Every saved font, registered and ready to draw with. Fonts that fail to load are skipped. */
export async function loadUserFonts(): Promise<UserFont[]> {
  let all: Stored[] = [];
  try {
    all = await tx<Stored[]>("readonly", (s) => s.getAll() as IDBRequest<Stored[]>);
  } catch {
    return [];
  }
  const ok: UserFont[] = [];
  for (const f of all.sort((a, b) => a.added - b.added)) {
    try {
      await register(f.id, f.data);
      ok.push({ id: f.id, name: f.name });
    } catch {
      // A damaged file: leave it out of the list.
    }
  }
  return ok;
}

export async function addUserFont(file: File): Promise<UserFont> {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error("Pick a .ttf, .otf, .woff or .woff2 font file.");
  if (file.size > MAX_BYTES) throw new Error("That font file is over 15 MB.");
  const data = await file.arrayBuffer();
  const id = `${USER_FONT_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    await register(id, data);
  } catch {
    throw new Error("That file couldn't be read as a font.");
  }
  const name = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim().slice(0, 40) || "My font";
  await tx("readwrite", (s) => s.put({ id, name, data, added: Date.now() } satisfies Stored));
  noteChange("fonts", id, "put");
  return { id, name };
}

/** The saved file for one font, so a project can carry it along. */
export async function readUserFont(id: string): Promise<File | null> {
  const f = await tx<Stored | undefined>("readonly", (s) => s.get(id) as IDBRequest<Stored | undefined>);
  return f ? new File([f.data], f.name) : null;
}

/** Adds a font that came with a project, keeping its id so the captions still find it. */
export async function restoreUserFont(id: string, file: File): Promise<UserFont> {
  await putFont(id, file.name, await file.arrayBuffer());
  noteChange("fonts", id, "put");
  return { id, name: file.name };
}

export async function removeUserFont(id: string) {
  await tx("readwrite", (s) => s.delete(id));
  noteChange("fonts", id, "drop");
}

async function putFont(id: string, name: string, data: ArrayBuffer) {
  await register(id, data);
  await tx("readwrite", (s) => s.put({ id, name, data, added: Date.now() } satisfies Stored));
}

/** Direct access for the backup. */
export const LOCAL_FONTS: LocalFonts = {
  list: async () => (await tx<Stored[]>("readonly", (s) => s.getAll() as IDBRequest<Stored[]>)).map(({ id, name }) => ({ id, name })),
  data: readUserFont,
  add: putFont,
  drop: async (id) => void (await tx("readwrite", (s) => s.delete(id))),
};
