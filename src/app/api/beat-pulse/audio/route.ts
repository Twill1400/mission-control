// POST any song or video ("file") and get its sound as a WAV. Used when the
// browser can't read a file's audio by itself.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FFMPEG, errorResponse, exists, run, safeExt, withTempDir } from "@/lib/beat-pulse/local-tools";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  if (!(await exists(FFMPEG))) return errorResponse(503, "tools_missing", "ffmpeg is not installed on this Mac.");
  try {
    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !file.size) return errorResponse(400, "bad_request", "No file was sent.");
    if (file.size > 1024 * 1024 * 1024) return errorResponse(413, "too_large", "That file is over 1 GB.");
    const wav = await withTempDir(async (dir) => {
      const input = path.join(dir, `in.${safeExt(file.name, "audio")}`);
      const out = path.join(dir, "out.wav");
      await writeFile(input, Buffer.from(await file.arrayBuffer()));
      await run(FFMPEG, ["-nostdin", "-loglevel", "error", "-y", "-i", input, "-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", out], request.signal);
      return readFile(out);
    });
    return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav" } });
  } catch (err) {
    console.error("beat-pulse audio failed", err);
    return errorResponse(500, "audio_failed", "The sound in that file couldn't be read.");
  }
}
