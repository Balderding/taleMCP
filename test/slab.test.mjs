import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { encodeSlab, decodeSlab } from '../src/slab.mjs';
import { place, room } from '../src/build.mjs';

const A = '32cfd208-c363-4434-b817-8ba59faeed17', B = 'a2eaf2e2-01d8-4548-a517-50df8551057a', C = 'd3f7dbbf-6f78-4c5b-93e3-a6c1d00cbefd', D = '00000000-0000-0000-0000-000000000001';
const asset = (id, kind, half) => [id, { id, kind, name: id, half, center: kind === 'tile' ? half : [0, half[1], 0] }];
const catalog = new Map([asset(A, 'tile', [0.25, 1, 0.5]), asset(B, 'tile', [0.5, 0.25, 0.5]), asset(C, 'tile', [0.5, 1, 0.25]), asset(D, 'prop', [0.5, 0.5, 0.5])]);

test('binary layout matches the published format', () => {
  const d = gunzipSync(Buffer.from(encodeSlab([{ id: A, x: 0, y: 0, z: 0, rot: 0 }, { id: A, x: 1.5, y: 0.5, z: 2, rot: 6 }]), 'base64'));
  assert.equal(d.toString('hex', 0, 30), 'cefaced1' + '0200' + '0100' + '0000' + '08d2cf3263c33444b8178ba59faeed17' + '0200' + '0000');
  assert.equal(d.readBigUInt64LE(38), 150n + (50n << 18n) + (200n << 36n) + (6n << 54n));
  assert.equal(d.length, 48);
});

test('encode and decode agree, and negative positions are shifted to zero', () => {
  assert.deepEqual(decodeSlab(encodeSlab([{ id: B, x: -1, y: 0, z: 3, rot: 23 }, { id: A, x: 1, y: 2, z: 1, rot: 0 }])),
    [{ id: B, x: 0, y: 0, z: 2, rot: 23 }, { id: A, x: 2, y: 2, z: 0, rot: 0 }]);
});

test('bad input is refused', () => {
  assert.throws(() => place(catalog, { asset_id: B, x: 0, z: 0, rotation: 45 }), /90 degrees/);
  assert.throws(() => place(catalog, { asset_id: 'nope', x: 0, z: 0 }), /Unknown asset/);
  assert.throws(() => encodeSlab([{ id: A, x: 0, y: 0, z: 0, rot: 0 }, { id: A, x: 3000, y: 0, z: 0, rot: 0 }]), /too large/);
});

for (const [label, wall] of [['along x', C], ['along z', A]]) {
  test(`room walls (${label}) stay inside, do not overlap, and leave the doorway`, () => {
    const items = room(catalog, { width: 5, depth: 4, floor_id: B, wall_id: wall, doorways: [{ side: 'south', position: 2 }] });
    const walls = items.filter((i) => i.id === wall).map((i) => {
      const { half } = catalog.get(i.id), odd = i.rot % 12 === 6;
      return { x: i.x, z: i.z, w: 2 * half[odd ? 2 : 0], d: 2 * half[odd ? 0 : 2] };
    });
    assert.equal(items.length - walls.length, 20);
    assert.equal(walls.length, 5 + 5 + 3 + 3 - 1);
    for (const a of walls) assert.ok(a.x >= 0 && a.z >= 0 && a.x + a.w <= 5 && a.z + a.d <= 4);
    walls.forEach((a, i) => walls.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.z + a.d <= b.z || b.z + b.d <= a.z)));
    assert.ok(!walls.some((a) => a.z === 0 && a.x === 2));
  });
}
