// Turns friendly placements into stored slab positions.
import { sizeOf } from './catalog.mjs';

function lookup(catalog, id) {
  const a = catalog.get(id.toLowerCase());
  if (!a) throw new Error(`Unknown asset ID: ${id}`);
  if (a.kind === 'creature') throw new Error(`${a.name} is a creature; slabs hold only tiles and props`);
  return a;
}

/** Tiles: x/z = lowest corner of the rotated footprint. Props: x/z = centre. y = base height. */
export function place(catalog, { asset_id, x, y = 0, z, rotation = 0 }) {
  const a = lookup(catalog, asset_id);
  const rot = (((rotation / 15) % 24) + 24) % 24;
  if (!Number.isInteger(rot)) throw new Error('rotation must be a multiple of 15 degrees');
  if (a.kind === 'prop') return { id: a.id, x, y, z, rot };
  if (rot % 6) throw new Error(`${a.name} is a tile; tiles rotate in steps of 90 degrees`);
  const odd = rot % 12 === 6;
  const [cx, , cz] = a.center, [hx, , hz] = a.half;
  return {
    id: a.id, rot, y,
    x: x + (odd ? hz - cz : hx - cx),
    z: z + (odd ? hx - cx : hz - cz),
  };
}

/** Floor plus walls standing inside the edge. Side walls start after the front
 *  wall's thickness, so nothing overlaps at the corners. */
export function room(catalog, { width, depth, floor_id, wall_id, doorways = [] }) {
  const [fw, fh, fd] = sizeOf(lookup(catalog, floor_id));
  const [sx, , sz] = sizeOf(lookup(catalog, wall_id));
  const [ww, wt] = [Math.max(sx, sz), Math.min(sx, sz)];
  const turn = sx < sz ? 90 : 0; // some wall pieces are modelled along z
  const fits = (n, s) => Math.abs(n / s - Math.round(n / s)) < 1e-6;
  if (!fits(width, fw) || !fits(depth, fd)) throw new Error(`Floor tile is ${fw}x${fd}; it does not fit ${width}x${depth} exactly`);
  const run = depth - 2 * wt;
  if (!(run > 0) || !fits(width, ww) || !fits(run, ww)) {
    throw new Error(`Wall piece is ${ww} long and ${wt} thick; it must divide the width (${width}) and the depth minus two wall thicknesses (${run})`);
  }
  const items = [];
  const add = (asset_id, x, y, z, rotation) => items.push(place(catalog, { asset_id, x, y, z, rotation }));
  for (let i = 0; i < Math.round(width / fw); i++) for (let k = 0; k < Math.round(depth / fd); k++) add(floor_id, i * fw, 0, k * fd, 0);
  const counts = { south: Math.round(width / ww), north: Math.round(width / ww), west: Math.round(run / ww), east: Math.round(run / ww) };
  for (const d of doorways) if (d.position >= counts[d.side]) throw new Error(`The ${d.side} wall has ${counts[d.side]} pieces; position ${d.position} does not exist`);
  const open = (side, i) => doorways.some((d) => d.side === side && d.position === i);
  for (let i = 0; i < counts.south; i++) {
    if (!open('south', i)) add(wall_id, i * ww, fh, 0, turn);
    if (!open('north', i)) add(wall_id, i * ww, fh, depth - wt, 180 + turn);
  }
  for (let i = 0; i < counts.west; i++) {
    if (!open('west', i)) add(wall_id, 0, fh, wt + i * ww, 270 + turn);
    if (!open('east', i)) add(wall_id, width - wt, fh, wt + i * ww, 90 + turn);
  }
  return items;
}
