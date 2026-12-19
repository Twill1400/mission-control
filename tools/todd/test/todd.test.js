import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { oggCrc } from '../src/ogg.js';
import { Track, opusPacketSamples, SILENCE_FRAME } from '../src/track.js';
import { mixFolder } from '../src/mix.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'todd-test-'));

/** Read an Ogg file back: check every CRC and return pages + packets. */
function readOgg(file) {
  const buf = fs.readFileSync(file);
  const pages = [];
  const packets = [];
  let off = 0;
  let partial = [];
  while (off < buf.length) {
    assert.equal(buf.toString('ascii', off, off + 4), 'OggS');
    const nseg = buf[off + 26];
    const lacing = buf.subarray(off + 27, off + 27 + nseg);
    const bodyLen = lacing.reduce((a, b) => a + b, 0);
    const page = Buffer.from(buf.subarray(off, off + 27 + nseg + bodyLen));
    const crc = page.readUInt32LE(22);
    page.writeUInt32LE(0, 22);
    assert.equal(oggCrc(page), crc, 'page CRC');
    pages.push({ flags: buf[off + 5], granule: buf.readBigInt64LE(off + 6) });
    let p = off + 27 + nseg;
    for (const l of lacing) {
      partial.push(buf.subarray(p, p + l));
      p += l;
      if (l < 255) {
        packets.push(Buffer.concat(partial));
        partial = [];
      }
    }
    off += 27 + nseg + bodyLen;
  }
  return { pages, packets };
}

/** Real Opus packets: a 440 Hz tone encoded by ffmpeg, 20 ms frames. */
function tonePackets(seconds, freq = 440) {
  const f = path.join(tmp, `tone-${freq}.ogg`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${seconds}`,
    '-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-frame_duration', '20', f]);
  return readOgg(f).packets.slice(2); // drop OpusHead + OpusTags
}

function probeSeconds(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString());
}

function decodeOk(file) {
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-']);
}

test('reads Opus packet durations', () => {
  assert.equal(opusPacketSamples(SILENCE_FRAME), 960);
  assert.equal(opusPacketSamples(tonePackets(1)[5]), 960);
});

test('a track with gaps stays on the shared clock', () => {
  const tone = tonePackets(2);
  const file = path.join(tmp, 'gappy.ogg');
  const start = 1_000_000;
  const t = new Track(file, start, { title: 'Gappy' });
  // talks 0-1 s (packets arrive in jittery bursts), silent 1-3 s, talks 3-4 s, recording ends at 5 s
  let k = 0;
  for (let i = 0; i < 50; i++) t.push(tone[k++], start + i * 20 + (i % 3) * 15);
  for (let i = 0; i < 50; i++) t.push(tone[k++], start + 3000 + i * 20 + (i % 5) * 10);
  t.finish(start + 5000);

  const secs = probeSeconds(file);
  assert.ok(Math.abs(secs - 5) < 0.05, `duration ${secs}`);
  decodeOk(file);
  const { pages } = readOgg(file);
  assert.equal(pages[0].flags & 0x02, 0x02, 'first page is BOS');
  assert.equal(pages.at(-1).flags & 0x04, 0x04, 'last page is EOS');
  // granule positions only go up
  for (let i = 1; i < pages.length; i++) assert.ok(pages[i].granule >= pages[i - 1].granule);
  assert.equal(t.spokenSamples, 100 * 960);
});

test('someone who joins late still lines up with everyone else', () => {
  const dir = path.join(tmp, 'session');
  fs.mkdirSync(dir);
  const start = 5_000;
  const a = new Track(path.join(dir, 'A-1.ogg'), start);
  const b = new Track(path.join(dir, 'B-2.ogg'), start);
  const toneA = tonePackets(3, 440);
  const toneB = tonePackets(3, 660);
  toneA.forEach((p, i) => a.push(p, start + i * 20)); // A talks from 0 s
  toneB.slice(0, 50).forEach((p, i) => b.push(p, start + 7000 + i * 20)); // B first speaks at 7 s
  a.finish(start + 10_000);
  b.finish(start + 10_000);
  for (const f of ['A-1.ogg', 'B-2.ogg']) {
    const s = probeSeconds(path.join(dir, f));
    assert.ok(Math.abs(s - 10) < 0.05, `${f} is ${s}s`);
  }
  // B's tone should start right around 7 s: check the loudness of 6.5-7.0 s vs 7.0-7.5 s
  const vol = (ss) => spawnSync('ffmpeg', ['-v', 'info', '-ss', ss, '-t', '0.4', '-i', path.join(dir, 'B-2.ogg'), '-af', 'volumedetect', '-f', 'null', '-']).stderr.toString();
  const meanDb = (out) => Number((/mean_volume: (-?[\d.]+|-inf)/.exec(out)?.[1] ?? '-91').replace('-inf', '-91'));
  assert.ok(meanDb(vol('6.5')) < -60, 'silent before 7 s');
  assert.ok(meanDb(vol('7.05')) > -30, 'tone after 7 s');
});

test('packets still encrypted while DAVE connects become silence', () => {
  const tone = tonePackets(1);
  const file = path.join(tmp, 'dave.ogg');
  const t = new Track(file, 0);
  // like the real War Room test: the first 5 packets still carry DAVE's 0xFAFA marker
  for (let i = 0; i < 5; i++) t.push(Buffer.concat([Buffer.from([0x0e, 0xde, 0x1e, 0x78]), Buffer.alloc(60, 7), Buffer.from([0x06, 0x0d, 0xfa, 0xfa])]), i * 20);
  tone.slice(0, 45).forEach((p, i) => t.push(p, 100 + i * 20));
  t.finish(1000);
  decodeOk(file);
  assert.ok(Math.abs(probeSeconds(file) - 1) < 0.03);
  assert.equal(t.spokenSamples, 45 * 960, 'encrypted packets are not counted as speech');
});

test('mixes all tracks into one file', async () => {
  const dir = path.join(tmp, 'session');
  const mp3 = await mixFolder(dir, 'mp3');
  assert.ok(fs.existsSync(mp3));
  assert.ok(Math.abs(probeSeconds(mp3) - 10) < 0.1);
  const wav = await mixFolder(dir, 'wav');
  assert.ok(Math.abs(probeSeconds(wav) - 10) < 0.05);
  // the mix file itself is never mixed back in
  await mixFolder(dir, 'ogg');
  assert.ok(Math.abs(probeSeconds(path.join(dir, '_mix.ogg')) - 10) < 0.05);
});

test('soundboard presses land on one shared track at the right moments', async () => {
  const { Soundboard } = await import('../src/soundboard.js');
  const dir = path.join(tmp, 'sb');
  fs.mkdirSync(dir);
  const sb = new Soundboard(dir);
  // Discord's default sound #1: A presses at 2 s, B at 6 s (half volume)
  sb.add({ atMs: 2000, soundId: '1', volume: 1, userId: 'A' });
  sb.add({ atMs: 6000, soundId: '1', volume: 0.5, userId: 'B' });
  const out = await sb.build(10);
  assert.equal(path.basename(out), 'Soundboard.ogg');
  assert.ok(Math.abs(probeSeconds(out) - 10) < 0.05, 'same length as the recording');
  assert.ok(!fs.existsSync(path.join(dir, '.sounds')), 'downloads cleaned up');
  const meanDb = (ss) => {
    const o = spawnSync('ffmpeg', ['-v', 'info', '-ss', ss, '-t', '0.3', '-i', out, '-af', 'volumedetect', '-f', 'null', '-']).stderr.toString();
    return Number((/mean_volume: (-?[\d.]+|-inf)/.exec(o)?.[1] ?? '-91').replace('-inf', '-91'));
  };
  assert.ok(meanDb('1.5') < -60, 'silent before the first press');
  assert.ok(meanDb('2.0') > -45, 'sound at 2 s');
  assert.ok(meanDb('4.0') < -60, 'silent between presses');
  assert.ok(meanDb('6.0') > -50, 'sound at 6 s');
});
