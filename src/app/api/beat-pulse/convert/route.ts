// POST a recorded video (multipart field "video", optional "name") and get
// back a standard MP4 (H.264 + AAC) that plays anywhere.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FFMPEG, errorResponse, exists, run, safeExt, withTempDir } from "@/lib/beat-pulse/local-tools";

export const runtime = "nodejs";
export const maxDuration = 900;

const MAX_BYTES = 2 * 1024 * 1024 * 1024;

export async function POST(request: Request) {
  if (!(await exists(FFMPEG))) return errorResponse(503, "tools_missing", "ffmpeg is not installed on this Mac.");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, "bad_request", "Send the video as multipart form data.");
  }
  const video = form.get("video");
  if (!(video instanceof File) || video.size === 0) return errorResponse(400, "bad_request", "No video was sent.");
  if (video.size > MAX_BYTES) return errorResponse(413, "too_large", "That recording is over 2 GB.");
  const name = (String(form.get("name") || "beat-pulse").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 80) || "beat-pulse") + ".mp4";

  try {
    const mp4 = await withTempDir(async (dir) => {
      const input = path.join(dir, `in.${safeExt(video.name, "webm")}`);
      const output = path.join(dir, "out.mp4");
      await writeFile(input, Buffer.from(await video.arrayBuffer()));
      await run(
        FFMPEG,
        ["-nostdin", "-loglevel", "error", "-y", "-i", input,
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
         "-vf", "scale=in_range=auto:out_range=tv", "-color_range", "tv", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output],
        request.signal,
      );
      return readFile(output);
    });
    return new Response(new Uint8Array(mp4), {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Content-Length": String(mp4.byteLength),
      },
    });
  } catch (err) {
    if (request.signal.aborted) return errorResponse(499, "aborted", "Conversion was cancelled.");
    console.error("beat-pulse convert failed", err);
    return errorResponse(500, "convert_failed", "ffmpeg could not convert the recording.");
  }
}
