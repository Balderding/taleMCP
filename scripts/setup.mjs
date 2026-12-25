// Creates the private token. With --install, also copies the Symbiote into TaleSpire.
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { root, bridgeConfig, findGame } from '../src/config.mjs';

bridgeConfig();
console.log('Token ready: symbiote/config.js');
try { console.log(`TaleSpire found: ${findGame()}`); } catch (e) { console.log(e.message); }
const data = join(homedir(), 'AppData', 'LocalLow', 'BouncyRock Entertainment', 'TaleSpire');
const target = join(data, 'Symbiotes', 'taleMCP');
if (process.argv.includes('--install')) {
  if (!existsSync(data)) throw new Error(`TaleSpire data folder not found: ${data}`);
  cpSync(join(root, 'symbiote'), target, { recursive: true });
  console.log(`Symbiote installed: ${target}`);
} else console.log(`To install the Symbiote, run "npm run setup -- --install", or copy the symbiote folder to:\n${target}`);
