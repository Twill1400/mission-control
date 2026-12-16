// One backed-up font file: GET it, PUT it (raw bytes, name in ?name=), or DELETE it.
import { errorResponse } from "@/lib/beat-pulse/local-tools";
import { dropFont, putFont, readFont, validFontId } from "@/lib/beat-pulse/library-store";
import { crossSite } from "@/lib/beat-pulse/project-store";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };
const MAX_BYTES = 15 * 1024 * 1024;
const bad = () => errorResponse(400, "bad_request", "Unknown font.");

export async function GET(_request: Request, { params }: Ctx) {
  const id = decodeURIComponent((await params).id);
  const data = validFontId(id) ? await readFont(id) : null;
  if (!data) return errorResponse(404, "not_found", "That font isn't backed up.");
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
}

export async function PUT(request: Request, { params }: Ctx) {
  if (crossSite(request)) return errorResponse(403, "forbidden", "Not allowed.");
  const id = decodeURIComponent((await params).id);
  if (!validFontId(id)) return bad();
  const name = (new URL(request.url).searchParams.get("name") || "Font").slice(0, 60);
  const data = Buffer.from(await request.arrayBuffer());
  if (!data.length || data.length > MAX_BYTES) return errorResponse(413, "too_large", "That font is over 15 MB.");
  try {
    await putFont(id, name, data);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("beat-pulse font backup failed", err);
    return errorResponse(500, "library_failed", "Couldn't back that font up.");
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  if (crossSite(request)) return errorResponse(403, "forbidden", "Not allowed.");
  const id = decodeURIComponent((await params).id);
  if (!validFontId(id)) return bad();
  try {
    await dropFont(id);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("beat-pulse font removal failed", err);
    return errorResponse(500, "library_failed", "Couldn't remove that font.");
  }
}
