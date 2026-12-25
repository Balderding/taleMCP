// Runs the real server and the real bridge.js against a stand-in for the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { bridgeConfig, findGame, root } from '../src/config.mjs';

const PORT = 47699;
let hasGame = true;
try { findGame(); } catch { hasGame = false; }

async function until(check) {
  for (let i = 0; i < 100; i++) { if (await check()) return; await sleep(100); }
  assert.fail('timed out');
}

test('MCP server and Symbiote work together', async (t) => {
  const slabs = mkdtempSync(join(tmpdir(), 'talemcp-'));
  const { token } = bridgeConfig();
  const open = async () => {
    const c = new Client({ name: 'test', version: '1' });
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, 'src/server.mjs')], env: { ...process.env, TALESPIRE_PORT: String(PORT), TALESPIRE_SLABS: slabs } }));
    c.ask = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return r.isError ? { failed: r.content[0].text } : JSON.parse(r.content[0].text); };
    return c;
  };
  const sockets = [];
  const chat = [], hand = [];
  const one = await open(), two = await open();
  t.after(async () => { sandbox.WebSocket = class {}; sockets.forEach((s) => s.close()); await one.close(); await two.close(); rmSync(slabs, { recursive: true, force: true }); });

  const sandbox = {
    WebSocket: class extends WebSocket { constructor(u) { super(u); sockets.push(this); } },
    setTimeout, console, document: { getElementById: () => null },
    BRIDGE_CONFIG: { port: PORT, token },
    addEventListener: (_, f) => { sandbox.boot = f; },
    TS: {
      campaigns: { whereAmI: async () => ({ id: 'c', name: 'Camp' }) }, boards: { whereAmI: async () => ({ id: 'b', name: 'Board' }) },
      players: { whoAmI: async () => ({ id: 'p', name: 'P' }) },
      clients: { whoAmI: async () => ({ id: 'cl' }), getMoreInfo: async () => [{ clientMode: 'gm' }] },
      creatures: { getSelectedCreatures: async () => [{ id: 'x' }], getMoreInfo: async (ids) => ids.map((id) => ({ id, name: 'Goblin' })) },
      initiative: { getQueue: async () => { throw { cause: 'rateLimited' }; } },
      chat: { send: async (...a) => { chat.push(a); } },
      dice: { isValidRollString: async (s) => s !== 'bad', makeRollDescriptors: async (roll) => [{ name: '', roll }], putDiceInTray: async (g) => `${g[0].name}:${g[0].roll}` },
      slabs: { sendSlabToHand: async (s) => { hand.push(s); }, getSlabInActiveSelection: async () => hand[0] },
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(root, 'symbiote/bridge.js'), 'utf8'), sandbox);

  assert.equal((await one.ask('status')).connected, false);
  assert.match((await one.ask('get_selected_creatures')).failed, /not connected/);

  const bad = new WebSocket(`ws://127.0.0.1:${PORT}`);
  bad.onopen = () => bad.send(JSON.stringify({ type: 'hello', role: 'game', token: 'wrong', apiReady: true }));
  assert.equal((await new Promise((r) => { bad.onclose = r; })).code, 4003);

  sandbox.boot();
  sandbox.onTsState({ kind: 'hasInitialized' });
  await until(async () => (await one.ask('status')).connected && (await two.ask('status')).connected);
  assert.equal((await one.ask('status')).mode, 'gm');

  for (const c of [one, two]) assert.equal((await c.ask('get_selected_creatures'))[0].name, 'Goblin');
  assert.equal((await one.ask('get_initiative')).failed, 'rateLimited');
  await two.ask('send_chat', { message: 'hi', target: 'gms' });
  assert.deepEqual(chat, [['hi', 'gms']]);
  assert.equal((await one.ask('put_dice_in_tray', { roll: '2d6', name: 'Hit' })).roll_id, 'Hit:2d6');
  assert.match((await one.ask('put_dice_in_tray', { roll: 'bad' })).failed, /does not accept/);
  sandbox.onTsEvent({ kind: 'chatMessageReceived', payload: { body: 'yo' } });
  for (const c of [one, two]) await until(async () => (await c.ask('get_events'))[0]?.payload.body === 'yo');

  if (hasGame) {
    assert.ok((await one.ask('find_assets', { query: 'castle wall', kind: 'tile' })).total > 0);
    const r = await one.ask('build_room', { name: 'test-room', width: 5, depth: 4 });
    assert.equal(r.sent_to_hand, true);
    assert.equal((await one.ask('read_selection', { save_as: 'copy' })).pieces, r.pieces);
  } else t.diagnostic('TaleSpire not installed: asset tools skipped');

  // The first server owns the port. When it ends, the second must take over.
  await one.close();
  await until(async () => (await two.ask('status')).connected);
  assert.equal((await two.ask('get_selected_creatures'))[0].name, 'Goblin');
});
