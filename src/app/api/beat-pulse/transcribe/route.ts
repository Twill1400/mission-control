// POST a song (multipart field "audio", optional "language") and get back
// timed lyric lines transcribed on this Mac with whisper.cpp.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseLrc } from "@/lib/beat-pulse/lyrics";
import {
  FFMPEG,
  WHISPER,
  WHISPER_MODEL,
  errorResponse,
  run,
  safeExt,
  toolStatus,
  withTempDir,
} from "@/lib/beat-pulse/local-tools";

export const runtime = "nodejs";
export const maxDuration = 600;

const MAX_BYTES = 1024 * 1024 * 1024; // music videos can be large; this only runs on this Mac
const LANG = /^(auto|[a-z]{2,3})$/;
// Whisper's usual filler on instrumental parts.
const JUNK = /^(♪+|\(music\)|\[music\]|thank you for watching\.?|thanks for watching!?|subtitles by.*)$/i;

export async function GET() {
  return Response.json(await toolStatus());
}

export async function POST(request: Request) {
  const tools = await toolStatus();
  if (!tools.ffmpeg || !tools.whisper || !tools.model) {
    return errorResponse(503, "tools_missing", "Whisper or ffmpeg is not installed on this Mac.");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorResponse(400, "bad_request", "Send the song as multipart form data.");
  }
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return errorResponse(400, "bad_request", "No song file was sent.");
  }
  if (audio.size > MAX_BYTES) return errorResponse(413, "too_large", "That file is over 1 GB.");
  const language = String(form.get("language") || "en").toLowerCase();
  if (!LANG.test(language)) return errorResponse(400, "bad_request", "Unknown language code.");

  try {
    const lines = await withTempDir(async (dir) => {
      const input = path.join(dir, `song.${safeExt(audio.name, "audio")}`);
      const wav = path.join(dir, "vocals.wav");
      await writeFile(input, Buffer.from(await audio.arrayBuffer()));
      // 16 kHz mono for whisper.cpp; thin out kick drum and cymbals so the voice stands out.
      await run(
        FFMPEG,
        ["-nostdin", "-loglevel", "error", "-y", "-i", input,
         "-af", "highpass=f=120,lowpass=f=7000,dynaudnorm",
         "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav],
        request.signal,
      );
      await run(
        WHISPER,
        ["-m", WHISPER_MODEL, "-f", wav, "-l", language, "--suppress-nst",
         "--max-len", "48", "--split-on-word", "--output-lrc",
         "--output-file", path.join(dir, "raw"), "--no-prints"],
        request.signal,
      );
      const lrc = await readFile(path.join(dir, "raw.lrc"), "utf8");
      return parseLrc(lrc).filter((l) => l.t != null && l.text && !JUNK.test(l.text));
    });
    return Response.json({ lines });
  } catch (err) {
    if (request.signal.aborted) return errorResponse(499, "aborted", "Transcription was cancelled.");
    console.error("beat-pulse transcribe failed", err);
    return errorResponse(500, "transcribe_failed", "Whisper could not read this file.");
  }
}
