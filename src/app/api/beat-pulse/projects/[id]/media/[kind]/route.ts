// GET a saved project's image or video, song, or caption font.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { errorResponse } from "@/lib/beat-pulse/local-tools";
import { getMedia, validId } from "@/lib/beat-pulse/project-store";
import { MEDIA_KINDS, type MediaKind } from "@/lib/beat-pulse/project-types";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params;
  const media = validId(id) && MEDIA_KINDS.includes(kind as MediaKind) ? await getMedia(id, kind as MediaKind) : null;
  const size = media && (await stat(media.path).catch(() => null))?.size;
  if (!media || size == null) return errorResponse(404, "not_found", "That file is missing from the project.");
  return new Response(Readable.toWeb(createReadStream(media.path)) as unknown as ReadableStream, {
    headers: {
      // Always plain bytes: the page gives the file its real type back.
      "Content-Type": "application/octet-stream",
      "Content-Length": String(size),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
