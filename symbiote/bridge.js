// Runs inside TaleSpire. Connects to the local MCP server and runs only the
// API calls listed here. Written for Chromium 111.
const ALLOWED = [
  'boards.whereAmI', 'campaigns.whereAmI', 'players.whoAmI',
  'clients.whoAmI', 'clients.getMoreInfo',
  'creatures.getSelectedCreatures', 'creatures.getMoreInfo',
  'initiative.getQueue',
  'chat.send', 'chat.sendAsCreature',
  'dice.isValidRollString', 'dice.makeRollDescriptors', 'dice.putDiceInTray',
  'slabs.sendSlabToHand', 'slabs.getSlabInActiveSelection',
];

let socket = null;
let apiReady = false;

function setStatus() {
  const el = document.getElementById('status');
  if (!el) return;
  const linked = socket !== null && socket.readyState === 1;
  el.className = linked && apiReady ? 'ok' : '';
  el.textContent = (linked ? 'Connected to the MCP server.' : 'Waiting for the MCP server (is Claude running?).')
    + (apiReady ? '' : ' TaleSpire API not ready.');
}

function addLog(text) {
  const list = document.getElementById('log');
  if (!list) return;
  const li = document.createElement('li');
  li.textContent = new Date().toLocaleTimeString() + '  ' + text;
  list.prepend(li);
  while (list.children.length > 50) list.lastChild.remove();
}

function errorText(e) {
  if (e && e.cause) return String(e.cause);
  if (e && e.message) return e.message;
  return typeof e === 'string' ? e : JSON.stringify(e);
}

function post(msg) {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify(msg));
}

async function runCall(msg) {
  try {
    if (!ALLOWED.includes(msg.method)) throw new Error('method not allowed: ' + msg.method);
    if (!apiReady) throw new Error('TaleSpire API is not ready yet');
    const [group, name] = msg.method.split('.');
    addLog(msg.method);
    const result = await TS[group][name](...msg.args);
    post({ type: 'result', id: msg.id, result: result === undefined ? null : result });
  } catch (e) {
    addLog(msg.method + ' failed: ' + errorText(e));
    post({ type: 'result', id: msg.id, error: errorText(e) });
  }
}

function connect() {
  const { port, token } = window.BRIDGE_CONFIG;
  socket = new WebSocket('ws://127.0.0.1:' + port);
  socket.onopen = () => { post({ type: 'hello', role: 'game', token, apiReady }); setStatus(); };
  socket.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'call') runCall(msg);
  };
  socket.onclose = () => { setStatus(); setTimeout(connect, 2000); };
}

// Called by TaleSpire (named in manifest.json), so these must be global functions.
function onTsState(ev) {
  if (ev.kind === 'hasInitialized') {
    apiReady = true;
    post({ type: 'ready' });
    setStatus();
  }
}
function onTsEvent(ev) {
  post({ type: 'event', kind: ev.kind, payload: ev.payload });
}

window.addEventListener('DOMContentLoaded', () => { setStatus(); connect(); });
