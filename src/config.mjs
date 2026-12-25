import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'symbiote', 'config.js');

/** Reads the shared port and token, creating them on first use. */
export function bridgeConfig() {
  if (!existsSync(file)) {
    const config = { port: 47620, token: randomBytes(24).toString('hex') };
    writeFileSync(file, `// Private to this PC. Do not share or commit.\nwindow.BRIDGE_CONFIG = ${JSON.stringify(config)};\n`);
  }
  return JSON.parse(readFileSync(file, 'utf8').match(/BRIDGE_CONFIG = (\{.*\});/)[1]);
}

/** TALESPIRE_DIR, or the Steam library that holds the game (Windows). */
export function findGame() {
  if (process.env.TALESPIRE_DIR) return process.env.TALESPIRE_DIR;
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', windowsHide: true });
    const steam = out.match(/REG_SZ\s+(.+?)\s*$/m)[1];
    const vdf = readFileSync(join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const [, path] of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
      const dir = join(path.replace(/\\\\/g, '\\'), 'steamapps', 'common', 'TaleSpire');
      if (existsSync(join(dir, 'Taleweaver'))) return dir;
    }
  } catch { /* fall through to the clear error below */ }
  throw new Error('TaleSpire was not found. Set the TALESPIRE_DIR environment variable to its install folder.');
}
