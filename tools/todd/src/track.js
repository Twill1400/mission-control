// One person's track. Discord only sends audio while someone talks, so the
// track fills the quiet parts with Opus silence. That keeps every track the
// same length and lined up with everyone else's.
import { OggOpusWriter } from './ogg.js';

export const SAMPLES_PER_MS = 48; // 48 kHz
export const FRAME_SAMPLES = 960; // one 20 ms Opus frame
// The standard 20 ms Opus silence frame (the same one Discord sends).
export const SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe]);
// Fill a gap only when the track is this far behind the clock, so normal
// network jitter doesn't add tiny bits of silence mid-sentence.
const RESYNC_MS = 100;

/** How many 48 kHz samples an Opus packet holds (RFC 6716, section 3.1). */
export function opusPacketSamples(packet) {
  if (!packet?.length) return 0;
  const toc = packet[0];
  const config = toc >> 3;
  let frameMs;
  if (config < 12) frameMs = [10, 20, 40, 60][config % 4];
  else if (config < 16) frameMs = [10, 20][config % 2];
  else frameMs = [2.5, 5, 10, 20][config % 4];
  const code = toc & 0x03;
  let frames = 1;
  if (code === 1 || code === 2) frames = 2;
  else if (code === 3) frames = packet.length > 1 ? packet[1] & 0x3f : 0;
  return Math.round(frames * frameMs * SAMPLES_PER_MS);
}

/** True for a DAVE-encrypted frame (ends with the 0xFAFA magic marker). */
export function isStillEncrypted(packet) {
  return packet.length > 3 && packet[packet.length - 1] === 0xfa && packet[packet.length - 2] === 0xfa;
}

export class Track {
  /**
   * @param {string} filePath
   * @param {number} startMs  when the whole recording started (shared by every track)
   * @param {{ title?: string }} [opts]
   */
  constructor(filePath, startMs, opts = {}) {
    this.filePath = filePath;
    this.startMs = startMs;
    this.writer = new OggOpusWriter(filePath, opts);
    this.samples = 0; // samples written, silence included
    this.spokenSamples = 0; // samples of real audio received
  }

  /** Where the shared clock says this track should be by now. */
  #expected(nowMs) {
    return Math.floor((nowMs - this.startMs) * SAMPLES_PER_MS);
  }

  #padTo(targetSamples) {
    while (this.samples + FRAME_SAMPLES <= targetSamples) {
      this.writer.write(SILENCE_FRAME, FRAME_SAMPLES);
      this.samples += FRAME_SAMPLES;
    }
  }

  /** Add a packet that arrived at `nowMs`. */
  push(packet, nowMs) {
    // While Discord's end-to-end encryption (DAVE) is still connecting, the
    // voice library hands over packets it couldn't decrypt yet. They end with
    // DAVE's 0xFAFA marker and aren't playable, so write silence in their place
    // to keep the timing exact.
    const encrypted = isStillEncrypted(packet);
    if (encrypted) packet = SILENCE_FRAME;
    const n = opusPacketSamples(packet);
    if (!n) return;
    const expected = this.#expected(nowMs);
    if (expected - this.samples > RESYNC_MS * SAMPLES_PER_MS) this.#padTo(expected - n);
    this.writer.write(packet, n);
    this.samples += n;
    if (!encrypted) this.spokenSamples += n;
  }

  /** Pad to the end of the recording and close the file. */
  finish(endMs) {
    this.#padTo(this.#expected(endMs));
    this.writer.close();
  }

  close() {
    this.writer.close();
  }
}
