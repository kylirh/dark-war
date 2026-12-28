/** Minimal Ogg container for one Opus stream (RFC 3533 and RFC 7845). */

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index << 24;
  for (let bit = 0; bit < 8; bit++)
    value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0;
  for (const byte of buffer)
    crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
  return crc;
}

function page({ packets, granule, sequence, first, last }) {
  const lacing = [];
  for (const packet of packets) {
    let left = packet.length;
    for (; left >= 255; left -= 255) lacing.push(255);
    lacing.push(left);
  }
  const header = Buffer.alloc(27);
  header.write("OggS", 0);
  header[5] = (first ? 2 : 0) | (last ? 4 : 0);
  header.writeBigUInt64LE(BigInt(granule), 6);
  header.writeUInt32LE(0x44574152, 14); // One fixed stream id keeps output stable.
  header.writeUInt32LE(sequence, 18);
  header[26] = lacing.length;
  const bytes = Buffer.concat([header, Buffer.from(lacing), ...packets]);
  bytes.writeUInt32LE(crc32(bytes), 22);
  return bytes;
}

function commentHeader() {
  const vendor = Buffer.from("dark-war");
  const bytes = Buffer.alloc(8 + 4 + vendor.length + 4);
  bytes.write("OpusTags", 0);
  bytes.writeUInt32LE(vendor.length, 8);
  vendor.copy(bytes, 12);
  return bytes;
}

/**
 * `packets` are 20 ms Opus packets at 48 kHz. `sampleCount` is the length of
 * the audio before encoding, so players trim the encoder's padding exactly.
 */
function muxOggOpus({ head, packets, sampleCount }) {
  const PACKET_SAMPLES = 960;
  const PACKETS_PER_PAGE = 50;
  const preSkip = head.readUInt16LE(10);
  const pages = [
    page({ packets: [head], granule: 0, sequence: 0, first: true }),
    page({ packets: [commentHeader()], granule: 0, sequence: 1 }),
  ];
  let pending = [];
  let lacingCount = 0;
  let decoded = 0;
  packets.forEach((packet, index) => {
    pending.push(packet);
    lacingCount += Math.floor(packet.length / 255) + 1;
    decoded += PACKET_SAMPLES;
    const last = index === packets.length - 1;
    const full = pending.length >= PACKETS_PER_PAGE || lacingCount > 240;
    if (!full && !last) return;
    pages.push(
      page({
        packets: pending,
        granule: last ? Math.min(decoded, preSkip + sampleCount) : decoded,
        sequence: pages.length,
        last,
      }),
    );
    pending = [];
    lacingCount = 0;
  });
  return Buffer.concat(pages);
}

module.exports = { muxOggOpus };
