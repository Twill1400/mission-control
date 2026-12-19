// Soundboard sounds never travel through anyone's voice: Discord tells every
// app "play sound X now" and each app plays its own copy. Todd hears that same
// notice, downloads the sound, and at the end lays every press onto one shared
// "Soundboard" track at the exact moment it was pressed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CDN = 'https://cdn.discordapp.com/soundboard-sounds/';

export class Soundboard {
  /** @param {string} folder recording folder */
  constructor(folder) {
    this.folder = folder;
    this.cacheDir = path.join(folder, '.sounds');
    /** @type {{ atMs: number, soundId: string, volume: number, userId: string, name: string|null }[]} */
    this.presses = [];
    /** @type {Map<string, Promise<string|null>>} soundId -> downloaded file */
    this.downloads = new Map();
  }

  /** Note one press, `atMs` after the recording started. */
  add({ atMs, soundId, volume, userId, name }) {
    const id = String(soundId);
    this.presses.push({ atMs: Math.max(0, Math.round(atMs)), soundId: id, volume: volume ?? 1, userId, name: name ?? null });
    if (!this.downloads.has(id)) this.downloads.set(id, this.#download(id));
  }

  async #download(id) {
    try {
      fs.mkdirSync(this.cacheDir, { recursive: true });
      const res = await fetch(CDN + encodeURIComponent(id));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const file = path.join(this.cacheDir, `${id}.audio`);
      fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      return file;
    } catch (e) {
      console.log(`Could not download soundboard sound ${id}: ${e.message}`);
      return null;
    }
  }

  /**
   * Write Soundboard.ogg, exactly `seconds` long, then delete the downloads.
   * @returns {Promise<string|null>} the track's path, or null if nothing was pressed
   */
  async build(seconds) {
    try {
      const files = new Map();
      for (const [id, p] of this.downloads) files.set(id, await p);
      const usable = this.presses.filter((p) => files.get(p.soundId));
      if (!usable.length) return null;

      const out = path.join(this.folder, 'Soundboard.ogg');
      const args = ['-hide_banner', '-loglevel', 'error', '-y'];
      // Input 0: silence for the whole recording, so the track is exactly as long as everyone else's.
      args.push('-f', 'lavfi', '-t', seconds.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
      for (const p of usable) args.push('-i', files.get(p.soundId));
      const parts = usable.map(
        (p, i) => `[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${p.volume},adelay=${p.atMs}|${p.atMs}[s${i}]`,
      );
      const inputs = ['[0:a]', ...usable.map((_, i) => `[s${i}]`)].join('');
      parts.push(`${inputs}amix=inputs=${usable.length + 1}:duration=first:normalize=0[out]`);
      args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-c:a', 'libopus', '-b:a', '96k', out);
      await run(args);
      return out;
    } finally {
      fs.rmSync(this.cacheDir, { recursive: true, force: true });
    }
  }
}

function run(args) {
  return new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || 'ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => (err += d));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed (${code}): ${err.trim()}`))));
  });
}
