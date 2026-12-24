// Simulates sw.js in a vm context with mocked self, caches, fetch. No deps. Prints OK on success.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const BASE = 'http://localhost/sw.js';
const abs = (u) => new URL(u, BASE).href;

class Request {
  constructor(url, { method = 'GET', mode = 'same-origin' } = {}) {
    this.url = abs(url); this.method = method; this.mode = mode;
  }
}
class Response {
  constructor(body) { this.body = body; }
}

let handlers = {};
let caches;
let networkOnline;
let fetchCalls;

function makeCaches() {
  const store = new Map(); // name -> Map(url -> Response)
  const open = async (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const entries = store.get(name);
    return {
      addAll: async (urls) => { for (const r of urls) { const u = typeof r === 'string' ? r : r.url; entries.set(abs(u), new Response('cached ' + abs(u))); } },
      put: async (req, res) => { entries.set(abs(req), res); },
      match: async (req) => entries.get(abs(req)),
    };
  };
  const match = async (req, opts = {}) => {
    let key = abs(typeof req === 'string' ? req : req.url);
    if (opts.ignoreSearch) key = key.split('?')[0];
    for (const entries of store.values()) {
      for (const [url, res] of entries) {
        const cmp = opts.ignoreSearch ? url.split('?')[0] : url;
        if (cmp === key) return res;
      }
    }
    return undefined;
  };
  return { store, open, match, keys: async () => [...store.keys()], delete: async (n) => store.delete(n) };
}

function setup() {
  handlers = {};
  caches = makeCaches();
  networkOnline = true;
  fetchCalls = [];
  const self = {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: () => { self.skipped = true; },
    clients: { claim: async () => { self.claimed = true; } },
    location: { origin: 'http://localhost' },
  };
  const ctx = {
    self, caches, URL, Request, Response, console,
    fetch: async (req) => {
      fetchCalls.push(req.url);
      if (!networkOnline) throw new TypeError('Failed to fetch');
      return new Response('network ' + req.url);
    },
  };
  vm.createContext(ctx);
  const src = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  vm.runInContext(src, ctx, { filename: 'sw.js' });
  return self;
}

// Runs a handler and returns the event; waitUntil/respondWith promises are stored on it.
async function dispatch(type, event) {
  const ev = { ...event, waitUntil(p) { this.wait = p; }, respondWith(p) { this.resp = p; } };
  handlers[type](ev);
  if (ev.wait) await ev.wait;
  return ev;
}

async function main() {
  let checks = 0;
  const check = (fn) => { fn(); checks++; };

  // 1. install precaches the shell and calls skipWaiting
  const self = setup();
  await dispatch('install', {});
  const v1 = await caches.open('financas-v6');
  check(() => assert.ok(caches.store.get('financas-v6').has('http://localhost/index.html')));
  check(() => assert.ok(caches.store.get('financas-v6').has('http://localhost/js/money.js')));
  check(() => assert.ok(caches.store.get('financas-v6').has('http://localhost/css/style.css')));
  check(() => assert.strictEqual(self.skipped, true));
  assert.ok(v1);

  // 2. fetch of a cached URL is served from cache, no network call
  const ev2 = await dispatch('fetch', { request: new Request('./css/style.css') });
  const res2 = await ev2.resp;
  check(() => assert.strictEqual(res2.body, 'cached http://localhost/css/style.css'));
  check(() => assert.strictEqual(fetchCalls.length, 0));

  // 3. offline navigation to an uncached route returns cached index.html
  networkOnline = false;
  const ev3 = await dispatch('fetch', { request: new Request('./rota-inexistente', { mode: 'navigate' }) });
  const res3 = await ev3.resp;
  check(() => assert.strictEqual(res3.body, 'cached http://localhost/index.html'));

  // 4. activate deletes an old cache and claims clients
  await caches.open('financas-v5');
  const ev4 = await dispatch('activate', {});
  check(() => assert.ok(!caches.store.has('financas-v5')));
  check(() => assert.ok(caches.store.has('financas-v6')));
  check(() => assert.strictEqual(self.claimed, true));
  assert.ok(ev4);

  // 5. cross-origin requests are not intercepted
  const ev5 = await dispatch('fetch', { request: new Request('https://example.com/x.js') });
  check(() => assert.strictEqual(ev5.resp, undefined));

  console.log('OK ' + checks + ' checks');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
