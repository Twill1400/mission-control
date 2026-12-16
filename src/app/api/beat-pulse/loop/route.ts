// POST a clip ("video", plus "mode") and get back a version that repeats
// without a jump: "smooth" dissolves the end into the start, "bounce" plays
// forwards then backwards. "plain" leaves the timing alone and only makes exact
// frames quick to find, which the fast export needs.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FFMPEG, FFPROBE, errorResponse, exists, run, safeExt, withTempDir } from "@/lib/beat-pulse/local-tools";

export const runtime = "nodejs";
export const maxDuration = 600;

const MAX_BYTES = 1024 * 1024 * 1024;
const MAX_SECONDS = { plain: 7200, smooth: 600, bounce: 30 }; // reversing holds every frame in memory

export async function POST(request: Request) {
  if (!(await exists(FFMPEG)) || !(await exists(FFPROBE))) return errorResponse(503, "tools_missing", "ffmpeg is not installed on this Mac.");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, "bad_request", "Send the clip as multipart form data.");
  }
  const video = form.get("video");
  const mode = form.get("mode");
  if (!(video instanceof File) || !video.size) return errorResponse(400, "bad_request", "No clip was sent.");
  if (video.size > MAX_BYTES) return errorResponse(413, "too_large", "That clip is over 1 GB.");
  if (mode !== "plain" && mode !== "smooth" && mode !== "bounce") return errorResponse(400, "bad_request", "Unknown loop style.");
  try {
    return await withTempDir(async (dir) => {
      const input = path.join(dir, `in.${safeExt(video.name, "mp4")}`);
      const output = path.join(dir, "out.mp4");
      await writeFile(input, Buffer.from(await video.arrayBuffer()));
      const probe = await run(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "format=duration", "-of", "csv=p=0", input], request.signal);
      const dur = parseFloat(probe.stdout);
      if (!(dur > (mode === "plain" ? 0 : 0.4))) return errorResponse(422, "too_short", "That clip is too short for this.");
      if (dur > MAX_SECONDS[mode]) return errorResponse(422, "too_long", mode === "bounce" ? "Back and forth works on clips up to 30 seconds." : "That clip is too long for this.");
      const fade = Math.min(1, dur / 3);
      const size = "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p";
      const prep = `fps=30,${size},settb=AVTB`;
      const graph =
        mode === "plain"
          ? `[0:v:0]${size}[v]`
          : mode === "smooth"
          ? `[0:v:0]${prep},split[a][b];[a]trim=end=${fade},setpts=PTS-STARTPTS[head];[b]trim=start=${fade},setpts=PTS-STARTPTS[body];[body][head]xfade=transition=fade:duration=${fade}:offset=${dur - 2 * fade}[v]`
          : `[0:v:0]${prep},split[a][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[a][r]concat=n=2:v=1:a=0[v]`;
      // A keyframe every few frames: the export jumps to exact frames, about ten times quicker this way.
      await run(
        FFMPEG,
        ["-nostdin", "-loglevel", "error", "-y", "-i", input, "-filter_complex", graph, "-map", "[v]", "-an",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-g", "5", "-bf", "0", "-movflags", "+faststart", output],
        request.signal,
      );
      const mp4 = await readFile(output);
      return new Response(new Uint8Array(mp4), { headers: { "Content-Type": "video/mp4", "Content-Length": String(mp4.byteLength) } });
    });
  } catch (err) {
    if (request.signal.aborted) return errorResponse(499, "aborted", "Cancelled.");
    console.error("beat-pulse loop failed", err);
    return errorResponse(500, "loop_failed", "ffmpeg couldn't prepare that clip.");
  }
}
