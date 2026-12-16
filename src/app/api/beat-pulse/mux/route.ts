// POST encoded frames ("video", raw H.264) and sound ("audio", WAV) from the
// fast export, and get back one standard MP4. The picture isn't re-encoded.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FFMPEG, errorResponse, exists, run, withTempDir } from "@/lib/beat-pulse/local-tools";

export const runtime = "nodejs";
export const maxDuration = 900;

const MAX_BYTES = 4 * 1024 * 1024 * 1024;

export async function POST(request: Request) {
  if (!(await exists(FFMPEG))) return errorResponse(503, "tools_missing", "ffmpeg is not installed on this Mac.");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, "bad_request", "Send the video as multipart form data.");
  }
  const video = form.get("video");
  const audio = form.get("audio");
  if (!(video instanceof File) || !video.size || !(audio instanceof File) || !audio.size) return errorResponse(400, "bad_request", "The picture or sound is missing.");
  if (video.size + audio.size > MAX_BYTES) return errorResponse(413, "too_large", "That export is too big.");
  const fps = form.get("fps") === "60" ? "60" : "30";
  // Frames that arrive out of order need real timestamps, which only a re-encode can give them.
  const codec = form.get("reordered") ? ["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p"] : ["-c:v", "copy", "-bsf:v", `setts=pts=N/(${fps}*TB):dts=N/(${fps}*TB):duration=1/(${fps}*TB)`, "-video_track_timescale", "15360"]; // raw H.264 carries no times of its own
  try {
    const mp4 = await withTempDir(async (dir) => {
      const v = path.join(dir, "v.h264");
      const a = path.join(dir, "a.wav");
      const out = path.join(dir, "out.mp4");
      await writeFile(v, Buffer.from(await video.arrayBuffer()));
      await writeFile(a, Buffer.from(await audio.arrayBuffer()));
      await run(
        FFMPEG,
        ["-nostdin", "-loglevel", "error", "-y", "-framerate", fps, "-f", "h264", "-i", v, "-i", a,
         "-map", "0:v", "-map", "1:a", ...codec, "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out],
        request.signal,
      );
      return readFile(out);
    });
    return new Response(new Uint8Array(mp4), { headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4.byteLength) } });
  } catch (err) {
    if (request.signal.aborted) return errorResponse(499, "aborted", "Export was cancelled.");
    console.error("beat-pulse mux failed", err);
    return errorResponse(500, "mux_failed", "ffmpeg could not put the MP4 together.");
  }
}
