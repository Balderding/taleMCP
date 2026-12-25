// TaleSpire slab format v2. Spec: Bouncyrock/DumbSlabStats format.md.
// Two details come from third-party notes on slabs copied from the game: the
// .NET GUID byte order and the 2-byte zero trailer.
import { gzipSync, gunzipSync } from 'node:zlib';

export const MAX_BYTES = 30720;
const MAGIC = 0xd1ceface;

export function guidToBytes(id) {
  const h = Buffer.from(id.replace(/-/g, ''), 'hex');
  if (h.length !== 16) throw new Error(`Bad asset ID: ${id}`);
  return Buffer.concat([h.subarray(0, 4).reverse(), h.subarray(4, 6).reverse(), h.subarray(6, 8).reverse(), h.subarray(8)]);
}

export function bytesToGuid(b) {
  const p = (s, e, rev) => { const x = Buffer.from(b.subarray(s, e)); return (rev ? x.reverse() : x).toString('hex'); };
  return [p(0, 4, true), p(4, 6, true), p(6, 8, true), p(8, 10), p(10, 16)].join('-');
}

/** items: [{ id, x, y, z, rot }], positions = stored origin, rot = 0..23 (15 degree steps) */
export function encodeSlab(items) {
  if (!items.length) throw new Error('A slab needs at least one item');
  const min = (k) => Math.min(...items.map((i) => i[k]));
  const [mx, my, mz] = [min('x'), min('y'), min('z')];
  const groups = new Map();
  for (const i of items) {
    if (!groups.has(i.id)) groups.set(i.id, []);
    groups.get(i.id).push(i);
  }
  const head = Buffer.alloc(10);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt16LE(2, 4);
  head.writeUInt16LE(groups.size, 6);
  const parts = [head];
  for (const [id, list] of groups) {
    if (list.length > 65535) throw new Error('Too many copies of one asset');
    const n = Buffer.alloc(4);
    n.writeUInt16LE(list.length, 0);
    parts.push(guidToBytes(id), n);
  }
  const q = (v, lo) => {
    const s = Math.round((v - lo) * 100);
    if (!(s >= 0 && s < 1 << 18)) throw new Error('Slab is too large: positions must span less than 2621 units');
    return BigInt(s);
  };
  for (const list of groups.values()) {
    for (const i of list) {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE((BigInt(i.rot) << 54n) | (q(i.z, mz) << 36n) | (q(i.y, my) << 18n) | q(i.x, mx));
      parts.push(b);
    }
  }
  parts.push(Buffer.alloc(2));
  const packed = gzipSync(Buffer.concat(parts), { level: 9 });
  if (packed.length > MAX_BYTES) throw new Error(`Slab is ${packed.length} bytes; TaleSpire allows ${MAX_BYTES}. Split it into smaller parts.`);
  return packed.toString('base64');
}

export function decodeSlab(text) {
  const raw = Buffer.from(text.replace(/`/g, '').trim(), 'base64');
  if (raw.length > MAX_BYTES) throw new Error('Slab is over the TaleSpire size limit');
  const d = gunzipSync(raw, { maxOutputLength: 32 * 1024 * 1024 });
  if (d.readUInt32LE(0) !== MAGIC || d.readUInt16LE(4) !== 2) throw new Error('Not a version 2 slab');
  const count = d.readUInt16LE(6);
  let at = 10 + count * 20;
  const items = [];
  for (let l = 0; l < count; l++) {
    const o = 10 + l * 20;
    const id = bytesToGuid(d.subarray(o, o + 16));
    for (let n = d.readUInt16LE(o + 16); n > 0; n--, at += 8) {
      const v = d.readBigUInt64LE(at);
      const f = (s) => Number((v >> s) & 0x3ffffn) / 100;
      items.push({ id, x: f(0n), y: f(18n), z: f(36n), rot: Number((v >> 54n) & 31n) });
    }
  }
  return items;
}
