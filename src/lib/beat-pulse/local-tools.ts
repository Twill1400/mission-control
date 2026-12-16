// Server-only helpers for Beat Pulse: run the local ffmpeg and whisper.cpp
// binaries installed with Homebrew. Nothing here leaves this Mac.
import { execFile } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const BIN = process.env.BEAT_PULSE_BIN_DIR || "/opt/homebrew/bin";
export const FFMPEG = process.env.FFMPEG_PATH || path.join(BIN, "ffmpeg");
export const FFPROBE = process.env.FFPROBE_PATH || path.join(BIN, "ffprobe");
export const WHISPER = process.env.WHISPER_CLI_PATH || path.join(BIN, "whisper-cli");
export const WHISPER_MODEL =
  process.env.WHISPER_MODEL || path.join(homedir(), ".whisper-models", "ggml-large-v3-turbo.bin");

export function run(cmd: string, args: string[], signal?: AbortSignal): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, signal }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stderr: String(stderr).slice(-2000) }));
      else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export async function exists(p: string) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export async function toolStatus() {
  const [ffmpeg, whisper, model] = await Promise.all([exists(FFMPEG), exists(WHISPER), exists(WHISPER_MODEL)]);
  return { ffmpeg, whisper, model };
}

/** Runs fn with a fresh temp folder that is always removed afterwards. */
export async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "beat-pulse-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Keeps a short, safe file extension from an uploaded file's name. */
export function safeExt(name: string, fallback: string) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name || "");
  return m ? m[1].toLowerCase() : fallback;
}

export function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}
