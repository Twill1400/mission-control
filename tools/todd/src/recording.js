// One recording session in one voice channel.
import fs from 'node:fs';
import path from 'node:path';
import {
  joinVoiceChannel,
  entersState,
  EndBehaviorType,
  VoiceConnectionStatus,
} from '@discordjs/voice';
import { Track } from './track.js';
import { mixFolder } from './mix.js';
import { Soundboard } from './soundboard.js';

export function safeName(s) {
  return (
    String(s)
      .normalize('NFKD')
      .replace(/[^\w\- ]+/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 40) || 'unknown'
  );
}

function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
}

export class Recording {
  /**
   * @param {import('discord.js').VoiceBasedChannel} channel
   * @param {import('discord.js').GuildMember} startedBy
   * @param {{ dir: string, mixdown: boolean, mixFormat: string, log?: (msg: string) => void }} opts
   */
  constructor(channel, startedBy, opts) {
    this.channel = channel;
    this.guild = channel.guild;
    this.startedBy = startedBy;
    this.opts = opts;
    this.log = opts.log ?? console.log;
    this.startedAt = new Date();
    this.startMs = this.startedAt.getTime();
    this.folder = path.join(opts.dir, `${stamp(this.startedAt)}_${safeName(channel.name)}`);
    /** @type {Map<string, { track: Track, stream: import('stream').Readable, name: string }>} */
    this.tracks = new Map();
    this.muted = new Set(); // people paused with /shh
    this.soundboard = new Soundboard(this.folder);
    this.stopped = false;
  }

  async start() {
    fs.mkdirSync(this.folder, { recursive: true });
    this.connection = joinVoiceChannel({
      channelId: this.channel.id,
      guildId: this.guild.id,
      adapterCreator: this.guild.voiceAdapterCreator,
      selfDeaf: false, // has to hear to record
      selfMute: true,
    });
    await entersState(this.connection, VoiceConnectionStatus.Ready, 20_000);

    // Restarting the clock once connected keeps track starts honest.
    this.startMs = Date.now();
    this.connection.receiver.speaking.on('start', (userId) => this.#subscribe(userId));
    this.watchChannel();

    // If the connection drops, give Discord a few seconds to move us, otherwise stop and save.
    this.connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(this.connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(this.connection, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        this.log('Voice connection lost; saving what was recorded.');
        this.stop().catch((e) => this.log(`Stop after disconnect failed: ${e.message}`));
      }
    });
  }

  async #subscribe(userId) {
    if (this.stopped || this.tracks.has(userId)) return;
    if (userId === this.guild.client.user.id) return;
    // Start listening right away and hold packets while we look up their name,
    // so their first words aren't lost.
    const entry = { track: null, stream: null, name: userId, held: [] };
    this.tracks.set(userId, entry);
    entry.stream = this.connection.receiver.subscribe(userId, { end: { behavior: EndBehaviorType.Manual } });
    entry.stream.on('data', (packet) => {
      // Muted with /shh: drop the audio. The track fills the gap with silence when they're back.
      if (this.muted.has(userId)) return;
      if (entry.track) entry.track.push(packet, Date.now());
      else entry.held.push([packet, Date.now()]);
    });
    entry.stream.on('error', (e) => this.log(`Audio error for ${entry.name}: ${e.message}`));

    const member = this.guild.members.cache.get(userId) ?? (await this.guild.members.fetch(userId).catch(() => null));
    if (member?.user.bot) {
      // Don't record other bots (music bots etc.).
      entry.stream.destroy();
      this.tracks.delete(userId);
      return;
    }
    if (this.stopped) return;
    entry.name = member?.displayName ?? userId;
    const file = path.join(this.folder, `${safeName(entry.name)}-${userId}.ogg`);
    entry.track = new Track(file, this.startMs, { title: entry.name });
    for (const [packet, at] of entry.held) entry.track.push(packet, at);
    entry.held = [];
    this.log(`Recording ${entry.name}`);
  }

  /** Start listening to everyone in the channel, and to anyone who joins later. */
  watchChannel() {
    for (const id of this.channel.members.keys()) this.#subscribe(id);
  }

  onJoin(userId) {
    this.#subscribe(userId);
  }

  /** Someone pressed a soundboard sound (or sent a voice emoji, which we ignore). */
  onEffect(effect) {
    if (this.stopped || effect.channelId !== this.channel.id || effect.soundId == null) return;
    if (this.muted.has(effect.userId)) return; // their soundboard presses pause too
    this.soundboard.add({
      atMs: Date.now() - this.startMs,
      soundId: effect.soundId,
      volume: effect.soundVolume,
      userId: effect.userId,
      name: effect.soundboardSound?.name ?? null,
    });
  }

  /** Pause or resume recording one person. Returns true if they're now muted. */
  toggleMute(userId) {
    if (this.muted.delete(userId)) return false;
    this.muted.add(userId);
    return true;
  }

  /** Stop, line every track up to the same end, write info.json and the mix. */
  async stop() {
    if (this.stopped) return this.summary;
    this.stopped = true;
    const endMs = Date.now();
    for (const { stream } of this.tracks.values()) stream?.destroy();
    this.connection?.destroy();

    const people = [];
    for (const [userId, { track, name }] of this.tracks) {
      if (!track) continue;
      track.finish(endMs);
      people.push({
        userId,
        name,
        file: path.basename(track.filePath),
        spokeSeconds: Math.round(track.spokenSamples / 48000),
      });
    }

    // One shared Soundboard track, built before the mix so the mix includes it.
    let soundboardFile = null;
    try {
      soundboardFile = await this.soundboard.build((endMs - this.startMs) / 1000);
    } catch (e) {
      this.log(`Soundboard track failed: ${e.message}`);
    }
    const names = new Map([...this.tracks].map(([id, t]) => [id, t.name]));
    const soundboard = this.soundboard.presses.map((p) => ({
      atSeconds: +(p.atMs / 1000).toFixed(2),
      by: names.get(p.userId) ?? p.userId,
      sound: p.name ?? p.soundId,
    }));

    let mix = null;
    let mixError = null;
    if (this.opts.mixdown && (people.length || soundboardFile)) {
      try {
        mix = await mixFolder(this.folder, this.opts.mixFormat);
      } catch (e) {
        mixError = e.message;
        this.log(`Mixdown failed: ${e.message}`);
      }
    }

    this.summary = {
      guild: this.guild.name,
      channel: this.channel.name,
      startedBy: this.startedBy.displayName,
      startedAt: new Date(this.startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      seconds: Math.round((endMs - this.startMs) / 1000),
      tracks: people,
      soundboardTrack: soundboardFile ? path.basename(soundboardFile) : null,
      soundboard,
      mix: mix ? path.basename(mix) : null,
      mixError,
      folder: this.folder,
    };
    fs.writeFileSync(path.join(this.folder, 'info.json'), JSON.stringify(this.summary, null, 2));
    if (!people.length) this.log('Nothing was said; folder kept with info.json only.');
    return this.summary;
  }
}
