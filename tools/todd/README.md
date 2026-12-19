# Todd

A small Discord bot that records everyone in a voice channel, **each person on their own track**, straight to the NAS. It works like Craig, without Craig's extras: there's no dashboard, no website and no database, and nothing leaves your network.

## What it does

| Command | Who can use it | What happens |
|---|---|---|
| `/record` | You (`OWNER_ID`) or anyone with the **Recorder** role | Todd joins your voice channel and posts "🔴 Recording" |
| `/stop` | Anyone in the recorded channel, plus you and the Recorder role | Saves everything and posts a summary |
| `/shh` | Only you (hidden from everyone else) | Pauses recording you; `/shh` again resumes. Paused parts become silence |

Todd also stops by itself when everyone has left for 2 minutes, after 6 hours, and when the container restarts. In every case it saves first.

## What you get

Each recording gets its own folder in the NAS share:

```
2026-12-18_21-30_General/
  Terron-123456789.ogg      ← one file per person, all exactly the same length
  Friend-987654321.ogg
  Soundboard.ogg            ← every soundboard sound, at the moment it was pressed
  _mix.mp3                  ← everyone (and the soundboard) mixed into one file
  info.json                 ← who was there, how long each person spoke
```

- **The per-person `.ogg` files** are the exact audio Discord sent (Opus), with nothing re-encoded. Silence fills the gaps, so every track starts at the same moment and runs to the same end. Drop them all into an editor at 0:00 and they line up.
- **`_mix.mp3`** is one file with everyone mixed together, made when the recording stops. Turn it off with `MIXDOWN=off`, or change the format with `MIX_FORMAT=wav|flac|ogg`.
- **Re-making the mix later** (for example in a different format) from any recording folder:
  ```bash
  docker exec todd node src/mix.js "/recordings/2026-12-18_21-30_General" wav
  ```

Size: about 30 MB per person per hour for the tracks, plus about 85 MB per hour for an MP3 mix.

## Setup

### 1. Create the bot in Discord (about 10 minutes)

1. Go to <https://discord.com/developers/applications>, then **New Application**, and name it **Todd**.
2. On the **Bot** page, click **Reset Token** and copy the token. Keep it private: anyone with it can control Todd.
3. On the **OAuth2** page, use the URL generator: tick the scopes **bot** and **applications.commands**, then the bot permissions **View Channels**, **Send Messages**, **Connect**. Open the generated link and add Todd to your server. This needs the Manage Server permission on that server.
4. `OWNER_ID` and `GUILD_ID` are optional. Todd treats the app's owner as the owner and adds its commands to every server it's in.
5. Optional: make a role called **Recorder** for friends who may start recordings.

### 2. Run it on the NAS

1. Create a shared folder for the recordings, for example **Todd** (`/volume1/Todd`).
2. Copy this `tools/todd` folder (without `node_modules`) to `docker/todd` on the NAS.
3. In UGOS: **Docker > Project > Create**, point it at `docker/todd`, and paste `compose.yaml`. Fill in `DISCORD_TOKEN` in the pasted copy only. Never commit the token to git.
4. Deploy. The logs should say `Logged in as Todd#…` and `Slash commands registered`.

After changing the code: **⋯ > Restart** the Project.

### Running it on the Mac instead (for testing)

```bash
cd tools/todd && npm install
# put DISCORD_TOKEN=… in tools/todd/.env (git-ignored), then:
npm start
```

## Recording etiquette

Todd always posts "🔴 Recording" when it starts. Only the owner can `/shh` (pause); anyone else who doesn't want to be recorded can leave the voice channel. Some places require everyone's consent before a call is recorded, so make sure the people in the call are OK with it.

## How it works

- `src/index.js` handles the slash commands, permissions and auto-stop.
- `src/recording.js` runs one session: it joins the channel, listens to each person, and saves on stop.
- `src/track.js` keeps tracks in sync. Discord only sends audio while someone is talking, so each track tracks a shared clock and inserts 20 ms Opus silence frames whenever it falls more than 100 ms behind.
- `src/ogg.js` is a tiny Ogg writer that wraps Discord's Opus packets in a standard `.ogg` file.
- `src/mix.js` uses ffmpeg to mix all tracks into one file.

Discord's voice encryption (DAVE, required since March 2026) is handled by `@discordjs/voice` through `@snazzah/davey`.
