// Mixes every per-person track in a recording folder into one file.
// Todd runs this automatically when a recording stops (MIXDOWN=on). You can
// also run it by hand on any recording folder:
//   node src/mix.js /recordings/2026-12-18_21-30_General [mp3|wav|flac|ogg]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODECS = {
  mp3: ['-c:a', 'libmp3lame', '-b:a', '192k'],
  wav: ['-c:a', 'pcm_s16le'],
  flac: ['-c:a', 'flac'],
  ogg: ['-c:a', 'libopus', '-b:a', '128k'],
};

/**
 * @param {string} folder recording folder holding the .ogg tracks
 * @param {string} [format] mp3 (default), wav, flac or ogg
 * @returns {Promise<string|null>} path of the mixed file, or null if there were no tracks
 */
export async function mixFolder(folder, format = 'mp3') {
  const codec = CODECS[format];
  if (!codec) throw new Error(`Unknown mix format "${format}". Use: ${Object.keys(CODECS).join(', ')}`);
  const tracks = fs
    .readdirSync(folder)
    .filter((f) => f.endsWith('.ogg') && !f.startsWith('_mix'))
    .sort();
  if (!tracks.length) return null;

  const out = path.join(folder, `_mix.${format}`);
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const t of tracks) args.push('-i', path.join(folder, t));
  if (tracks.length > 1) {
    // normalize=0 keeps everyone at their real volume instead of dividing by the number of tracks
    args.push('-filter_complex', `amix=inputs=${tracks.length}:duration=longest:normalize=0`);
  }
  args.push(...codec, out);

  await new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => (err += d));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.trim()}`))));
  });
  return out;
}

// Run directly: node src/mix.js <folder> [format]
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, format] = process.argv.slice(2);
  if (!folder) {
    console.error('Usage: node src/mix.js <recording folder> [mp3|wav|flac|ogg]');
    process.exit(1);
  }
  mixFolder(folder, format)
    .then((out) => console.log(out ? `Mixed: ${out}` : 'No tracks found in that folder.'))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
