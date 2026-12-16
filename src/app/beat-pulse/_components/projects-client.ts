// Talks to the projects API on this Mac (see lib/beat-pulse/project-store.ts).
import type { MediaKind, Project, ProjectDoc, ProjectSummary } from "@/lib/beat-pulse/project-types";

const BASE = "/api/beat-pulse/projects";
const LAST_KEY = "beatPulse.lastProject.v1";

export class ProjectError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call(url: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new ProjectError("Beat Pulse's server isn't running. Open the Beat Pulse app and try again.", 0);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ProjectError(body?.error?.message || "Something went wrong.", res.status);
  }
  return res;
}

export const listProjects = async (): Promise<ProjectSummary[]> => (await (await call(BASE)).json()).projects;
export const getProject = async (id: string): Promise<Project> => (await (await call(`${BASE}/${id}`)).json()).project;
export const deleteProject = (id: string) => call(`${BASE}/${id}`, { method: "DELETE" });

/** A saved file, with its original name and type back. Null if the project doesn't have one. */
export async function getMedia(p: Project, kind: MediaKind): Promise<File | null> {
  const info = p.media[kind];
  if (!info) return null;
  const blob = await (await call(`${BASE}/${p.id}/media/${kind}`)).blob();
  return new File([blob], info.name, { type: info.type });
}

/** Files in `files` are sent; kinds in `keep` are left as already saved, so big videos aren't copied every time. */
export async function saveProject(input: {
  id: string | null;
  name: string;
  doc: ProjectDoc;
  files: Partial<Record<MediaKind, File>>;
  keep: MediaKind[];
}): Promise<Project> {
  const body = new FormData();
  body.append("meta", JSON.stringify({ id: input.id, name: input.name, doc: input.doc, keep: input.keep }));
  for (const [kind, file] of Object.entries(input.files)) if (file) body.append(kind, file, file.name);
  return (await (await call(BASE, { method: "POST", body })).json()).project;
}

// The project to reopen next time.
export function lastProjectId(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}
export function rememberProject(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_KEY, id);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    // It just won't reopen by itself.
  }
}
