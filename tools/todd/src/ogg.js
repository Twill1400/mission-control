// Minimal Ogg Opus writer. Discord already sends Opus, so Todd saves the
// packets as-is (no re-encoding, no quality loss) inside an .ogg container
// that any player or editor can open.
import fs from 'node:fs';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();

export function oggCrc(buf) {
  let crc = 0;
  for (let i = 0; i < buf.length; i++) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ buf[i]) & 0xff]) >>> 0;
  return crc >>> 0;
}

const FLAG_BOS = 0x02;
const FLAG_EOS = 0x04;
const MAX_PACKETS_PER_PAGE = 50; // 50 x 20 ms = about 1 second per page

export class OggOpusWriter {
  /**
   * @param {string} filePath
   * @param {{ title?: string, serial?: number }} [opts]
   */
  constructor(filePath, opts = {}) {
    this.filePath = filePath;
    this.fd = fs.openSync(filePath, 'w');
    this.serial = opts.serial ?? Math.floor(Math.random() * 0xffffffff);
    this.seq = 0;
    this.granule = 0n; // total samples (48 kHz) written so far
    this.pending = []; // packets waiting for the next page
    this.closed = false;

    // Header page 1: OpusHead (stereo, 48 kHz, no pre-skip so every track lines up exactly)
    const head = Buffer.alloc(19);
    head.write('OpusHead', 0, 'ascii');
    head[8] = 1; // version
    head[9] = 2; // channels
    head.writeUInt16LE(0, 10); // pre-skip
    head.writeUInt32LE(48000, 12); // original sample rate
    head.writeInt16LE(0, 16); // output gain
    head[18] = 0; // channel mapping family
    this.#writePage([head], 0n, FLAG_BOS);

    // Header page 2: OpusTags
    const vendor = Buffer.from('Todd', 'utf8');
    const comments = opts.title ? [Buffer.from(`TITLE=${opts.title}`, 'utf8')] : [];
    const parts = [Buffer.from('OpusTags', 'ascii'), u32(vendor.length), vendor, u32(comments.length)];
    for (const c of comments) parts.push(u32(c.length), c);
    this.#writePage([Buffer.concat(parts)], 0n, 0);
  }

  /** Add one Opus packet that lasts `samples` samples at 48 kHz. */
  write(packet, samples) {
    if (this.closed) return;
    this.pending.push(packet);
    this.granule += BigInt(samples);
    if (this.pending.length >= MAX_PACKETS_PER_PAGE) this.flush();
  }

  flush(flags = 0) {
    if (!this.pending.length && !(flags & FLAG_EOS)) return;
    this.#writePage(this.pending, this.granule, flags);
    this.pending = [];
  }

  close() {
    if (this.closed) return;
    this.flush(FLAG_EOS);
    fs.closeSync(this.fd);
    this.closed = true;
  }

  #writePage(packets, granule, flags) {
    const lacing = [];
    for (const p of packets) {
      let len = p.length;
      while (len >= 255) {
        lacing.push(255);
        len -= 255;
      }
      lacing.push(len);
    }
    const header = Buffer.alloc(27 + lacing.length);
    header.write('OggS', 0, 'ascii');
    header[4] = 0;
    header[5] = flags;
    header.writeBigInt64LE(granule, 6);
    header.writeUInt32LE(this.serial >>> 0, 14);
    header.writeUInt32LE(this.seq++, 18);
    header.writeUInt32LE(0, 22); // CRC placeholder
    header[26] = lacing.length;
    Buffer.from(lacing).copy(header, 27);
    const page = Buffer.concat([header, ...packets]);
    page.writeUInt32LE(oggCrc(page), 22);
    fs.writeSync(this.fd, page);
  }
}

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n, 0);
  return b;
}
