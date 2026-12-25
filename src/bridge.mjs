// Local link to the Symbiote. The first server process owns the port; further
// ones (other Claude windows) pass their calls through it and take over if it ends.
import { WebSocketServer, WebSocket } from 'ws';

export class Bridge {
  constructor({ port, token, timeout = 10000 }) {
    Object.assign(this, { port, token, timeout });
    this.events = [];
    this.pending = new Map();
    this.nextId = 1;
    this.game = null; // hub only: the Symbiote's socket
    this.gameReady = false;
    this.hub = null; // peer only: socket to the owning process
    this.closed = false;
  }

  start() {
    return new Promise((resolve) => {
      if (this.closed) return resolve();
      const wss = new WebSocketServer({ host: '127.0.0.1', port: this.port, maxPayload: 4 * 1024 * 1024 });
      wss.once('listening', () => { this.wss = wss; resolve(); });
      wss.on('connection', (ws) => this.#accept(ws));
      wss.on('error', (e) => {
        if (this.wss) return;
        this.startError = e.code === 'EADDRINUSE' ? null : e.message;
        this.#join(resolve);
      });
    });
  }

  #join(done) {
    const ws = new WebSocket(`ws://127.0.0.1:${this.port}`);
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', role: 'peer', token: this.token }));
      this.hub = ws;
      done();
    });
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.type === 'result') this.#settle(m);
      else if (m.type === 'event') this.#record(m.event);
      else if (m.type === 'state') this.gameReady = m.ready;
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      this.hub = null;
      this.gameReady = false;
      this.#failAll();
      done();
      if (!this.closed) setTimeout(() => this.start(), 500 + Math.random() * 500).unref();
    });
  }

  #accept(ws) {
    let role = null;
    const kick = setTimeout(() => ws.close(4001, 'no hello'), 3000);
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return ws.close(4002, 'bad message'); }
      if (!role) {
        if (m?.type !== 'hello' || m.token !== this.token) return ws.close(4003, 'bad token');
        clearTimeout(kick);
        role = m.role;
        ws.role = role;
        if (role === 'game') {
          this.game?.close(4000, 'replaced');
          this.game = ws;
          this.#setReady(Boolean(m.apiReady));
        } else ws.send(JSON.stringify({ type: 'state', ready: this.gameReady }));
        return;
      }
      if (role === 'game') {
        if (ws !== this.game) return;
        if (m.type === 'result') this.#settle(m);
        else if (m.type === 'ready') this.#setReady(true);
        else if (m.type === 'event') {
          const event = { time: new Date().toISOString(), kind: m.kind, payload: m.payload };
          this.#record(event);
          this.#toPeers({ type: 'event', event });
        }
      } else if (m.type === 'call') {
        this.call(m.method, ...m.args).then(
          (result) => ws.send(JSON.stringify({ type: 'result', id: m.id, result })),
          (e) => ws.send(JSON.stringify({ type: 'result', id: m.id, error: e.message })),
        );
      }
    });
    ws.on('close', () => {
      clearTimeout(kick);
      if (ws === this.game) { this.game = null; this.#setReady(false); this.#failAll(); }
    });
  }

  #setReady(ready) { this.gameReady = ready; this.#toPeers({ type: 'state', ready }); }
  #toPeers(m) { for (const c of this.wss.clients) if (c.role === 'peer' && c.readyState === 1) c.send(JSON.stringify(m)); }
  #record(event) { this.events.push(event); if (this.events.length > 200) this.events.shift(); }
  #settle(m) {
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.error !== undefined) p.reject(new Error(m.error)); else p.resolve(m.result);
  }
  #failAll() { for (const id of [...this.pending.keys()]) this.#settle({ id, error: 'The connection to TaleSpire closed' }); }

  call(method, ...args) {
    const ws = this.hub ?? this.game;
    if (!ws || !this.gameReady) {
      return Promise.reject(new Error(this.startError ? `Bridge could not start: ${this.startError}` : 'TaleSpire is not connected. Open a board, then open the "Claude Bridge" Symbiote.'));
    }
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`TaleSpire did not answer ${method} within ${this.timeout / 1000} s. The action may still have happened.`));
      }, this.timeout);
      this.pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ type: 'call', id, method, args }));
    });
  }

  stop() {
    this.closed = true;
    this.hub?.terminate();
    for (const c of this.wss?.clients ?? []) c.terminate();
    this.wss?.close();
  }
}
