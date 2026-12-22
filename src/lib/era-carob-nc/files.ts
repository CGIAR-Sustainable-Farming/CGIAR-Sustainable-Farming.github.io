// PNG ancillary chunks and ZIP members share the same CRC-32.
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let n = i;
  for (let j = 0; j < 8; j++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
function crc(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function attributedPng(png: Blob, metadata: unknown) {
  const payload = encoder.encode(
    "iTXtERA-Carob\0\0\0\0\0" + JSON.stringify(metadata),
  );
  const words = new DataView(new ArrayBuffer(8));
  words.setUint32(0, payload.length - 4);
  words.setUint32(4, crc(payload));
  return new Blob(
    [
      png.slice(0, -12),
      words.buffer.slice(0, 4),
      payload,
      words.buffer.slice(4),
      png.slice(-12),
    ],
    { type: "image/png" },
  );
}
// Only the known, small, ASCII-named Parquet and text files. ZIP store preserves original bytes.
export function archive(files: Record<string, ArrayBuffer | string>) {
  const body: BlobPart[] = [],
    directory: BlobPart[] = [];
  let offset = 0,
    size = 0;
  for (const [name, data] of Object.entries(files)) {
    const bytes =
      typeof data === "string" ? encoder.encode(data) : new Uint8Array(data);
    const filename = encoder.encode(name);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 33, true);
    header.setUint32(14, crc(bytes), true);
    header.setUint32(18, bytes.length, true);
    header.setUint32(22, bytes.length, true);
    header.setUint16(26, filename.length, true);
    body.push(header.buffer, filename, bytes);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
    entry.setUint32(42, offset, true);
    directory.push(entry.buffer, filename);
    offset += 30 + filename.length + bytes.length;
    size += 46 + filename.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  for (const pos of [8, 10])
    end.setUint16(pos, Object.keys(files).length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...body, ...directory, end.buffer], {
    type: "application/zip",
  });
}
