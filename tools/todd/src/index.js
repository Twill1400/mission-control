// Todd: records each person in a Discord voice channel to their own track.
import { Client, Events, GatewayIntentBits, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { Recording } from './recording.js';

const env = (k, d) => (process.env[k] ?? '').trim() || d;
const config = {
  token: env('DISCORD_TOKEN'),
  ownerId: env('OWNER_ID'),
  guildId: env('GUILD_ID'),
  recorderRole: env('RECORDER_ROLE', 'Recorder'),
  dir: env('RECORDINGS_DIR', '/recordings'),
  mixdown: !/^(off|false|0|no)$/i.test(env('MIXDOWN', 'on')),
  mixFormat: env('MIX_FORMAT', 'mp3'),
  maxHours: Number(env('MAX_HOURS', '6')),
  emptyStopMinutes: Number(env('EMPTY_STOP_MINUTES', '2')),
};
if (!config.token) {
  console.error('DISCORD_TOKEN is not set. See README.md.');
  process.exit(1);
}

const log = (msg) => console.log(`[${new Date().toISOString()}] ${msg}`);

const commands = [
  new SlashCommandBuilder().setName('record').setDescription('Todd joins your voice channel and records everyone on their own track'),
  new SlashCommandBuilder().setName('stop').setDescription('Stop the recording and save it'),
  // Hidden from everyone but server admins (permissions 0), and Todd only accepts it from the owner.
  new SlashCommandBuilder()
    .setName('shh')
    .setDescription('Pause or resume recording your voice (paused parts become silence)')
    .setDefaultMemberPermissions(0),
].map((c) => c.toJSON());

/** guildId -> { rec, textChannel, maxTimer, emptyTimer } */
const sessions = new Map();

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });

async function registerIn(guild) {
  await guild.commands.set(commands);
  log(`Slash commands ready in ${guild.name}`);
}

client.once(Events.ClientReady, async (c) => {
  log(`Logged in as ${c.user.tag}`);
  // No OWNER_ID set? The owner is whoever owns the Todd app in the Developer Portal.
  if (!config.ownerId) {
    const app = await c.application.fetch();
    config.ownerId = app.owner?.ownerId ?? app.owner?.id ?? '';
    log(`Owner: ${app.owner?.username ?? app.owner?.name ?? config.ownerId}`);
  }
  // Commands go into each server directly, so they show up right away.
  const guilds = config.guildId ? [await c.guilds.fetch(config.guildId)] : [...c.guilds.cache.values()];
  if (!guilds.length) log('Todd is not in any server yet. Add it with the invite link.');
  for (const g of guilds) await registerIn(g).catch((e) => log(`Could not add commands in ${g.name}: ${e.message}`));
});

client.on(Events.GuildCreate, (g) => {
  if (!config.guildId || g.id === config.guildId) registerIn(g).catch((e) => log(`Could not add commands in ${g.name}: ${e.message}`));
});

const canStart = (member) => member.id === config.ownerId || member.roles.cache.some((r) => r.name === config.recorderRole);

async function stopSession(guildId, reason) {
  const s = sessions.get(guildId);
  if (!s) return null;
  sessions.delete(guildId);
  clearTimeout(s.maxTimer);
  clearTimeout(s.emptyTimer);
  const summary = await s.rec.stop();
  log(`Stopped (${reason}): ${summary.tracks.length} tracks, ${summary.seconds}s -> ${summary.folder}`);
  // The room only hears that recording stopped; where and how it's saved stays private.
  const text = `⏹️ Recording stopped.${reason === 'stop' ? '' : ` (${reason})`}`;
  await s.textChannel?.send(text).catch(() => {});
  return summary;
}

client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand() || !i.inGuild()) return;
  const member = i.member;
  const voice = member.voice?.channel;
  const session = sessions.get(i.guildId);

  try {
    if (i.commandName === 'record') {
      if (!canStart(member)) {
        return i.reply({ content: `Only the owner or people with the **${config.recorderRole}** role can start a recording.`, flags: MessageFlags.Ephemeral });
      }
      if (!voice) return i.reply({ content: 'Join a voice channel first.', flags: MessageFlags.Ephemeral });
      if (session) return i.reply({ content: `Already recording in **${session.rec.channel.name}**.`, flags: MessageFlags.Ephemeral });

      await i.deferReply();
      const rec = new Recording(voice, member, { dir: config.dir, mixdown: config.mixdown, mixFormat: config.mixFormat, log });
      const s = { rec, textChannel: i.channel };
      sessions.set(i.guildId, s);
      try {
        await rec.start();
      } catch (e) {
        sessions.delete(i.guildId);
        await rec.stop().catch(() => {});
        log(`Could not start: ${e.message}`);
        return i.editReply("❌ Couldn't join the voice channel. Check that Todd can see and connect to it.");
      }
      s.maxTimer = setTimeout(() => stopSession(i.guildId, `hit the ${config.maxHours}-hour limit`), config.maxHours * 3_600_000);
      log(`Recording started in ${voice.name} by ${member.displayName}`);
      return i.editReply('🔴 **Recording**');
    }

    if (i.commandName === 'stop') {
      if (!session) return i.reply({ content: 'Nothing is recording.', flags: MessageFlags.Ephemeral });
      if (!canStart(member) && voice?.id !== session.rec.channel.id) {
        return i.reply({ content: 'Only people in the recorded channel can stop it.', flags: MessageFlags.Ephemeral });
      }
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      await stopSession(i.guildId, 'stop');
      return i.editReply('Stopped.');
    }

    if (i.commandName === 'shh') {
      if (member.id !== config.ownerId) return i.reply({ content: "That command isn't available.", flags: MessageFlags.Ephemeral });
      if (!session) return i.reply({ content: 'Nothing is recording.', flags: MessageFlags.Ephemeral });
      const muted = session.rec.toggleMute(member.id);
      await i.reply({
        content: muted ? "🤫 Paused: Todd isn't recording you. `/shh` again to resume." : '🎙️ Recording you again.',
        flags: MessageFlags.Ephemeral,
      });
    }
  } catch (e) {
    log(`Command ${i.commandName} failed: ${e.stack ?? e.message}`);
    const msg = { content: 'Something went wrong. Check the Todd logs on the NAS.', flags: MessageFlags.Ephemeral };
    if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
    else await i.reply(msg).catch(() => {});
  }
});

// Pick up people who join mid-recording, and stop if everyone leaves.
client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  const s = sessions.get(newState.guild.id);
  if (!s) return;
  const chId = s.rec.channel.id;
  if (newState.channelId === chId && oldState.channelId !== chId) s.rec.onJoin(newState.id);

  const humans = s.rec.channel.members.filter((m) => !m.user.bot).size;
  if (humans === 0 && !s.emptyTimer) {
    s.emptyTimer = setTimeout(() => stopSession(newState.guild.id, 'everyone left'), config.emptyStopMinutes * 60_000);
  } else if (humans > 0 && s.emptyTimer) {
    clearTimeout(s.emptyTimer);
    s.emptyTimer = null;
  }
});

// Soundboard presses don't come through voice; Discord sends a separate notice.
client.on(Events.VoiceChannelEffectSend, (effect) => sessions.get(effect.guild.id)?.rec.onEffect(effect));

// Save everything cleanly when the container is stopped or restarted.
async function shutdown(sig) {
  log(`${sig}: saving ${sessions.size} recording(s) before exit`);
  await Promise.allSettled([...sessions.keys()].map((g) => stopSession(g, 'Todd was restarted')));
  client.destroy();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

client.login(config.token);
