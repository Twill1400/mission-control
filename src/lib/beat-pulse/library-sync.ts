// Keeps this browser's saved looks, styles and fonts in step with the copy on
// the Mac (library-store.ts). The browser's copy is what the page reads; every
// change is noted here first and crossed off once the Mac has it, so a change
// made while the server is down is sent the next time the page opens.
import type { Library, LibraryKind } from "./library-types";

const BASE = "/api/beat-pulse/library";
const PENDING = "beatPulse.library.pending.v1";
const SYNCED = "beatPulse.library.synced.v1";
export const LIBRARY_EVENT = "beatpulse:library";

type Kind = LibraryKind | "fonts";
type Pending = Record<string, "put" | "drop">; // "kind|name"
/** How the sync reads and replaces one kind of local item. */
export type LocalStore = { read: () => Record<string, unknown>; replace: (items: Record<string, unknown>) => void };
export type LocalFonts = {
  list: () => Promise<{ id: string; name: string }[]>;
  data: (id: string) => Promise<Blob | null>;
  add: (id: string, name: string, data: ArrayBuffer) => Promise<void>;
  drop: (id: string) => Promise<void>;
};
let stores: Record<LibraryKind, LocalStore> | null = null;
let fonts: LocalFonts | null = null;

function pending(): Pending {
  try {
    return JSON.parse(localStorage.getItem(PENDING) || "{}");
  } catch {
    return {};
  }
}
function setPending(p: Pending) {
  try {
    localStorage.setItem(PENDING, JSON.stringify(p));
  } catch {
    // Storage is full or blocked; the change is still sent now.
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Notes that something was saved or removed, and sends it shortly. */
export function noteChange(kind: Kind, name: string, op: "put" | "drop") {
  setPending({ ...pending(), [`${kind}|${name}`]: op });
  clearTimeout(timer);
  timer = setTimeout(() => void flush().catch(() => {}), 300);
}

/** Notes every difference between two lists of one kind. */
export function noteListChange(kind: LibraryKind, before: Record<string, unknown>, after: Record<string, unknown>) {
  for (const n of Object.keys(before)) if (!(n in after)) noteChange(kind, n, "drop");
  for (const [n, v] of Object.entries(after)) if (JSON.stringify(before[n]) !== JSON.stringify(v)) noteChange(kind, n, "put");
}

async function ok(res: Promise<Response>) {
  const r = await res;
  if (!r.ok) throw new Error(`Backup failed (${r.status})`);
  return r;
}

async function send(kind: Kind, name: string, op: "put" | "drop") {
  if (kind === "fonts") {
    const url = `${BASE}/fonts/${encodeURIComponent(name)}`;
    if (op === "drop") return void (await ok(fetch(url, { method: "DELETE" })));
    const data = await fonts?.data(name);
    const label = (await fonts?.list())?.find((f) => f.id === name)?.name ?? "Font";
    if (data) await ok(fetch(`${url}?name=${encodeURIComponent(label)}`, { method: "PUT", body: data }));
    return;
  }
  const value = op === "put" ? stores?.[kind].read()[name] : undefined;
  if (op === "put" && !value) return; // gone again already
  await ok(fetch(BASE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, kind, name, value }) }));
}

let sending: Promise<void> | null = null;
async function flush(): Promise<void> {
  if (sending) return sending.then(flush);
  sending = (async () => {
    for (const [key, op] of Object.entries(pending())) {
      const cut = key.indexOf("|");
      await send(key.slice(0, cut) as Kind, key.slice(cut + 1), op);
      const p = pending();
      if (p[key] === op) {
        delete p[key];
        setPending(p);
      }
    }
  })().finally(() => {
    sending = null;
  });
  return sending;
}

/** Brings both copies together. Runs once when the page opens. */
export async function syncLibrary(local: Record<LibraryKind, LocalStore>, localFonts: LocalFonts): Promise<void> {
  stores = local;
  fonts = localFonts;
  await flush(); // if this fails, stop: the Mac's copy would be out of date
  const remote = (await (await ok(fetch(BASE, { cache: "no-store" }))).json()) as Library;
  // The first time, what's only in this browser is new. Afterwards, it was deleted somewhere else.
  const first = !localStorage.getItem(SYNCED);
  for (const kind of Object.keys(local) as LibraryKind[]) {
    const mine = local[kind].read();
    const merged: Record<string, unknown> = { ...remote[kind] };
    if (first) {
      for (const [n, v] of Object.entries(mine)) {
        if (JSON.stringify(merged[n]) === JSON.stringify(v)) continue;
        let name = n;
        for (let i = 2; name in merged; i++) name = `${n.slice(0, 36)} ${i}`; // same name, different settings: keep both
        merged[name] = v;
      }
    }
    local[kind].replace(merged);
    if (first) for (const n of Object.keys(merged)) if (!(n in remote[kind])) noteChange(kind, n, "put");
  }
  for (const f of await localFonts.list()) {
    if (f.id in remote.fonts) continue;
    if (first) noteChange("fonts", f.id, "put");
    else await localFonts.drop(f.id);
  }
  const have = new Set((await localFonts.list()).map((f) => f.id));
  for (const [id, name] of Object.entries(remote.fonts)) {
    if (have.has(id)) continue;
    try {
      const data = await (await ok(fetch(`${BASE}/fonts/${encodeURIComponent(id)}`))).arrayBuffer();
      await localFonts.add(id, name, data);
    } catch {
      // One bad font file shouldn't stop the rest.
    }
  }
  await flush();
  localStorage.setItem(SYNCED, "1");
  window.dispatchEvent(new Event(LIBRARY_EVENT));
}
