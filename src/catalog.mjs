// Reads the tile, prop and creature lists that ship with the game.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function loadCatalog(gameDir) {
  const root = join(gameDir, 'Taleweaver');
  const all = new Map();
  for (const dir of readdirSync(root)) {
    const file = join(root, dir, 'index.json');
    if (!existsSync(file)) continue;
    const j = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    for (const [key, kind] of [['Tiles', 'tile'], ['Props', 'prop'], ['Creatures', 'creature']]) {
      for (const a of j[key] ?? []) {
        const b = a.ColliderBoundsBound;
        all.set(a.Id.toLowerCase(), {
          id: a.Id.toLowerCase(), kind, name: a.Name, set: a.Folder, group: a.GroupTag, tags: a.Tags ?? [],
          pack: j.Name, deprecated: a.IsDeprecated,
          center: b && [b.m_Center.x, b.m_Center.y, b.m_Center.z],
          half: b && [b.m_Extent.x, b.m_Extent.y, b.m_Extent.z],
        });
      }
    }
  }
  return all;
}

const round = (n) => Math.round(n * 100) / 100;
export const sizeOf = (a) => a.half?.map((e) => round(e * 2));

export function findAssets(catalog, query, kind, limit) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = [];
  for (const a of catalog.values()) {
    if (a.deprecated || (kind && a.kind !== kind)) continue;
    const name = a.name.toLowerCase();
    const text = [name, a.set, a.group, ...a.tags].join(' ').toLowerCase();
    if (!words.every((w) => text.includes(w))) continue;
    hits.push([words.filter((w) => name.includes(w)).length, a]);
  }
  hits.sort((p, q) => q[0] - p[0] || p[1].name.localeCompare(q[1].name));
  return { total: hits.length, assets: hits.slice(0, limit).map(([, a]) => ({ id: a.id, kind: a.kind, name: a.name, set: a.set, group: a.group, size_xyz: sizeOf(a), tags: a.tags.join(', ') })) };
}
