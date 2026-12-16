// GET one saved project's details; DELETE removes it and its copied files.
import { errorResponse } from "@/lib/beat-pulse/local-tools";
import { crossSite, deleteProject, getProject, validId } from "@/lib/beat-pulse/project-store";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };
const missing = () => errorResponse(404, "not_found", "That project no longer exists.");

export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const project = validId(id) ? await getProject(id) : null;
  return project ? Response.json({ project }) : missing();
}

export async function DELETE(request: Request, { params }: Ctx) {
  if (crossSite(request)) return errorResponse(403, "forbidden", "Not allowed.");
  const { id } = await params;
  try {
    return validId(id) && (await deleteProject(id)) ? Response.json({ ok: true }) : missing();
  } catch (err) {
    console.error("beat-pulse delete project failed", err);
    return errorResponse(500, "delete_failed", "The project couldn't be deleted.");
  }
}
