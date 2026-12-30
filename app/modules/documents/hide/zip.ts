/** Reading and writing .zip (an .xlsx is one), with no library: every part kept as bytes. */
export type Parts = Map<string, Uint8Array<ArrayBuffer>>;
const pump = async (b: Uint8Array<ArrayBuffer>, t: GenericTransformStream): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>)).arrayBuffer());
const MOST = 400 * 1024 * 1024;   // a small file that unpacks to more isn't a workbook

export async function unzip(buf: Uint8Array<ArrayBuffer>): Promise<Parts> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), out: Parts = new Map(); let e = -1, all = 0;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("This isn't an Excel file the app can open.");
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("This file is damaged.");
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (name.endsWith("/")) continue;
    if ((all += size) > MOST) throw new Error("This file is too big to open here.");
    const at = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = buf.slice(at, at + csize);
    if (method !== 0 && method !== 8) throw new Error("This file is packed in a way the app can't open.");
    out.set(name, method === 0 ? data : await pump(data, new DecompressionStream("deflate-raw")));
  }
  return out;
}
const CRC = ((): Uint32Array => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u: Uint8Array): number => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export async function zip(parts: Parts): Promise<Blob> {
  const body: BlobPart[] = [], cd: BlobPart[] = []; let off = 0, cds = 0;
  for (const [n, raw] of parts) {
    const name = new TextEncoder().encode(n), crc = crc32(raw), packed = await pump(raw, new CompressionStream("deflate-raw"));
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 8, true); h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, packed.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, name.length, true);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 8, true); c.setUint16(14, 33, true); c.setUint32(16, crc, true); c.setUint32(20, packed.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    body.push(h.buffer, name, packed); cd.push(c.buffer, name); off += 30 + name.length + packed.length; cds += 46 + name.length;
  }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, parts.size, true); e.setUint16(10, parts.size, true); e.setUint32(12, cds, true); e.setUint32(16, off, true);
  return new Blob([...body, ...cd, e.buffer]);
}
