// GET the backed-up looks and styles. POST {op: "put"|"drop", kind, name, value} changes one.
import { errorResponse } from "@/lib/beat-pulse/local-tools";
import { dropItem, isKind, putItem, readLibrary } from "@/lib/beat-pulse/library-store";
import { crossSite } from "@/lib/beat-pulse/project-store";

export const runtime = "nodejs";

export async function GET() {
  try {
    return Response.json(await readLibrary());
  } catch (err) {
    console.error("beat-pulse library read failed", err);
    return errorResponse(500, "library_failed", "Couldn't read your backed-up looks.");
  }
}

export async function POST(request: Request) {
  if (crossSite(request)) return errorResponse(403, "forbidden", "Not allowed.");
  const body = await request.text();
  if (body.length > 200_000) return errorResponse(413, "too_large", "That's too big to save.");
  let r: { op?: unknown; kind?: unknown; name?: unknown; value?: unknown };
  try {
    r = JSON.parse(body);
  } catch {
    return errorResponse(400, "bad_request", "That couldn't be read.");
  }
  const { op, kind, name, value } = r ?? {};
  if (!isKind(kind) || typeof name !== "string" || !name || name.length > 60) return errorResponse(400, "bad_request", "That couldn't be read.");
  try {
    if (op === "drop") await dropItem(kind, name);
    else if (op === "put" && value && typeof value === "object") await putItem(kind, name, value);
    else return errorResponse(400, "bad_request", "That couldn't be read.");
    return Response.json({ ok: true });
  } catch (err) {
    console.error("beat-pulse library write failed", err);
    return errorResponse(500, "library_failed", "Couldn't back that up.");
  }
}
