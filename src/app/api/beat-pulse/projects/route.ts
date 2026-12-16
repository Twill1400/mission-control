// GET lists saved projects. POST saves one: multipart fields "meta" (JSON:
// id?, name, doc, keep) plus optional "visual", "song" and "font" files.
import { errorResponse } from "@/lib/beat-pulse/local-tools";
import { crossSite, listProjects, saveProject, validId } from "@/lib/beat-pulse/project-store";
import { MEDIA_KINDS, type MediaKind, type ProjectDoc } from "@/lib/beat-pulse/project-types";

export const runtime = "nodejs";

const MAX_BYTES = 1024 * 1024 * 1024;
const MAX_DOC = 1024 * 1024;

export async function GET() {
  try {
    return Response.json({ projects: await listProjects() });
  } catch (err) {
    console.error("beat-pulse list projects failed", err);
    return errorResponse(500, "list_failed", "Couldn't read your saved projects.");
  }
}

export async function POST(request: Request) {
  if (crossSite(request)) return errorResponse(403, "forbidden", "Not allowed.");
  let form: FormData;
  let meta: { id?: unknown; name?: unknown; doc?: unknown; keep?: unknown };
  try {
    form = await request.formData();
    const raw = String(form.get("meta") || "");
    if (raw.length > MAX_DOC) return errorResponse(413, "too_large", "Those lyrics are too long to save.");
    meta = JSON.parse(raw);
  } catch {
    return errorResponse(400, "bad_request", "That project couldn't be read.");
  }
  const name = typeof meta?.name === "string" ? meta.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  if (!name) return errorResponse(400, "bad_request", "Give the project a name.");
  if (!meta.doc || typeof meta.doc !== "object") return errorResponse(400, "bad_request", "That project couldn't be read.");
  const id = meta.id == null ? null : String(meta.id);
  if (id !== null && !validId(id)) return errorResponse(400, "bad_request", "Unknown project.");
  const keep = MEDIA_KINDS.filter((k) => Array.isArray(meta.keep) && meta.keep.includes(k));
  const files: Partial<Record<MediaKind, File>> = {};
  for (const k of MEDIA_KINDS) {
    const f = form.get(k);
    if (!(f instanceof File)) continue;
    if (f.size > MAX_BYTES) return errorResponse(413, "too_large", `“${f.name}” is over 1 GB.`);
    files[k] = f;
  }
  try {
    const project = await saveProject({ id, name, doc: meta.doc as ProjectDoc, files, keep });
    if (!project) return errorResponse(404, "not_found", "That project was deleted. Use “Save as new”.");
    return Response.json({ project });
  } catch (err) {
    console.error("beat-pulse save project failed", err);
    const full = (err as NodeJS.ErrnoException)?.code === "ENOSPC";
    return errorResponse(500, "save_failed", full ? "This Mac is out of disk space." : "The project couldn't be saved.");
  }
}
