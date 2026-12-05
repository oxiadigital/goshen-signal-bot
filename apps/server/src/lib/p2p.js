'use strict';

// In-memory peer-assisted feed for the Goshen Open Feed.
// Extensions (opt-in) POST the broker data they already receive:
//   - live ticks  -> /api/p2p/ticks   (short TTL, keeps the open candle fresh)
//   - OHLC bars   -> /api/p2p/bars    (longer TTL, gives peers real candle history)
// The mobile app and other extensions read the merged series back. Broker
// isolation is enforced by keying everything by (broker, symbol) so one
// broker's quotes never mix with another's.

const db = require('./db');

const TICK_TTL_MS = 60 * 1000;             // live ticks only
const BAR_TTL_MS = 12 * 60 * 60 * 1000;    // in-memory hot cache for shared candle history
const DB_CLEANUP_MS = 60 * 60 * 1000;      // prune expired rows from PostgreSQL hourly
const RATE_WINDOW_MS = 60 * 1000;          // per-extension rate window
const RATE_MAX_TICKS = 3000;               // ticks per extension per window
const RATE_MAX_BARS = 12000;               // bars per extension per window
const MAX_TICK_BATCH = 500;
const MAX_BAR_BATCH = 4000;
const PRICE_SANITY = 0.05;                 // reject > 5% jump vs last price
const MAX_STALE_SEC = 15;                  // ticks must be live

// ticks:  `${broker}|${symbol}`                  -> { ticks:[{ts,price,extId,recv}], lastPrice, lastTs }
// bars:   `${broker}|${symbol}|${periodSec}`     -> Map(bucketSec -> {o,h,l,c,v,extId,recv})
const store = new Map();
const barStore = new Map();
const catalogStore = new Map();             // broker -> Map(symbol -> {label, pay, type, otc, extId, recv})
const rate = new Map();                    // extId -> [{ms, kind, n}]

const CATALOG_TTL_MS = 15 * 60 * 1000;      // broker asset list (label + payout) changes slowly

function normBroker(b) {
  const s = String(b || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'unknown';
  // Collapse the origins a broker can be served from onto one canonical key so
  // an extension on po.market and a client asking for "Pocket Option" meet.
  if (s === 'pomarket' || s === 'potrade' || s === 'pocash' || s.startsWith('pocketoption')) return 'pocketoption';
  if (s === 'quotexio' || s === 'qxbroker' || s.startsWith('quotex')) return 'quotex';
  if (s.startsWith('iqoption')) return 'iqoption';
  return s;
}

function normSymbol(s) {
  // "EURUSD_otc" -> "EURUSD", "EUR/USD" -> "EURUSD", "BTCUSDT" stays
  return String(s || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/OTC$/, '');
}

function normTs(ts) {
  let v = Number(ts);
  if (!isFinite(v) || v <= 0) return 0;
  if (v > 1e12) v = Math.floor(v / 1000);       // ms -> s
  else if (v > 1e11) v = Math.floor(v / 1000);  // µs safety
  return Math.floor(v);
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function tickKey(broker, symbol) {
  return normBroker(broker) + '|' + normSymbol(symbol);
}

function barKey(broker, symbol, periodSec) {
  return normBroker(broker) + '|' + normSymbol(symbol) + '|' + (Number(periodSec) || 60);
}

function bucket(broker, symbol) {
  const k = tickKey(broker, symbol);
  let b = store.get(k);
  if (!b) {
    b = { ticks: [], lastPrice: null, lastTs: 0 };
    store.set(k, b);
  }
  return b;
}

function pruneBucket(b, nowMs) {
  const cutoff = nowMs - TICK_TTL_MS;
  if (b.ticks.length && b.ticks[0].recv < cutoff) {
    b.ticks = b.ticks.filter((t) => t.recv >= cutoff);
  }
}

/* ------------------------------- ticks ------------------------------- */

function acceptTick(tick, broker, extId, nowMs) {
  if (!tick || typeof tick !== 'object') return 'BAD_TICK';
  const symbol = normSymbol(tick.symbol);
  if (!symbol || symbol.length > 32) return 'BAD_SYMBOL';

  const ts = normTs(tick.ts);
  if (!ts) return 'BAD_TS';
  if (Math.abs(ts - nowSec()) > MAX_STALE_SEC) return 'STALE_TS';

  const price = Number(tick.price);
  if (!isFinite(price) || price <= 0) return 'BAD_PRICE';

  const b = bucket(broker, symbol);
  pruneBucket(b, nowMs);

  if (b.lastPrice != null) {
    const dev = Math.abs(price - b.lastPrice) / b.lastPrice;
    if (dev > PRICE_SANITY) return 'PRICE_ANOMALY';
  }

  for (let i = b.ticks.length - 1; i >= 0 && i >= b.ticks.length - 50; i--) {
    const t = b.ticks[i];
    if (t.extId === extId && t.ts === ts && t.price === price) return 'DUPLICATE';
  }

  b.ticks.push({ ts, price, extId, recv: nowMs });
  if (b.ticks.length > 5000) b.ticks.splice(0, b.ticks.length - 5000);
  b.lastPrice = price;
  if (ts > b.lastTs) b.lastTs = ts;
  return null;
}

function rateOk(extId, kind, count, nowMs) {
  if (!extId) return false;
  let arr = rate.get(extId);
  if (!arr) {
    arr = [];
    rate.set(extId, arr);
  }
  const cutoff = nowMs - RATE_WINDOW_MS;
  while (arr.length && arr[0].ms < cutoff) arr.shift();
  const used = arr.reduce((n, e) => n + (e.kind === kind ? e.n : 0), 0);
  if (used + count > (kind === 'bar' ? RATE_MAX_BARS : RATE_MAX_TICKS)) return false;
  arr.push({ ms: nowMs, kind, n: count });
  return true;
}

function ingestTicks(body, nowMs = Date.now()) {
  const broker = normBroker(body && body.broker);
  const extId = body && typeof body.extId === 'string' ? body.extId.slice(0, 64) : '';
  const ticks = body && Array.isArray(body.ticks) ? body.ticks : null;

  if (!ticks) return { ok: false, error: 'ticks array required' };
  if (!extId) return { ok: false, error: 'extId required' };
  if (ticks.length > MAX_TICK_BATCH) {
    return { ok: false, error: 'batch too large (max ' + MAX_TICK_BATCH + ')' };
  }
  if (!rateOk(extId, 'tick', ticks.length, nowMs)) {
    return { ok: false, error: 'rate limit exceeded', accepted: 0 };
  }

  let accepted = 0;
  const reasons = {};
  for (const t of ticks) {
    const reason = acceptTick(t, broker, extId, nowMs);
    if (reason) reasons[reason] = (reasons[reason] || 0) + 1;
    else accepted++;
  }
  return { ok: true, accepted, rejected: ticks.length - accepted, reasons };
}

function readTicks({ broker, symbol, sinceSec = 0, excludeExtId = '', limit = 1000 }) {
  const b = store.get(tickKey(broker, symbol));
  if (!b) return { ticks: [], contributors: 0, lastTs: 0 };
  pruneBucket(b, Date.now());
  const since = Number(sinceSec) || 0;
  const excl = excludeExtId || '';
  const contributors = new Set();
  const out = [];
  for (const t of b.ticks) {
    contributors.add(t.extId);
    if (t.ts <= since) continue;
    if (excl && t.extId === excl) continue;
    out.push({ symbol: normSymbol(symbol), ts: t.ts, price: t.price });
    if (out.length >= limit) break;
  }
  return { ticks: out, contributors: contributors.size, lastTs: b.lastTs };
}

/* -------------------------------- bars ------------------------------- */

function validBar(bar) {
  const o = Number(bar.o), h = Number(bar.h), l = Number(bar.l), c = Number(bar.c);
  if (![o, h, l, c].every((x) => isFinite(x) && x > 0)) return false;
  const tol = Math.max(h, l) * 1e-6;
  if (h + tol < Math.max(o, c, l)) return false;   // high must cover open/close/low
  if (l - tol > Math.min(o, c, h)) return false;   // low must be under open/close/high
  return true;
}

function ingestBars(body, nowMs = Date.now()) {
  const broker = normBroker(body && body.broker);
  const extId = body && typeof body.extId === 'string' ? body.extId.slice(0, 64) : '';
  const bars = body && Array.isArray(body.bars) ? body.bars : null;

  if (!bars) return { ok: false, error: 'bars array required' };
  if (!extId) return { ok: false, error: 'extId required' };
  if (bars.length > MAX_BAR_BATCH) {
    return { ok: false, error: 'batch too large (max ' + MAX_BAR_BATCH + ')' };
  }
  if (!rateOk(extId, 'bar', bars.length, nowMs)) {
    return { ok: false, error: 'rate limit exceeded', accepted: 0 };
  }

  const now = nowSec();
  let accepted = 0;
  const reasons = {};
  const reject = (r) => { reasons[r] = (reasons[r] || 0) + 1; };
  const persist = [];
  const nb = normBroker(broker);

  for (const bar of bars) {
    if (!bar || typeof bar !== 'object') { reject('BAD_BAR'); continue; }
    const symbol = normSymbol(bar.symbol);
    if (!symbol || symbol.length > 32) { reject('BAD_SYMBOL'); continue; }
    const period = Math.floor(Number(bar.period) || 60);
    if (period < 30 || period > 3600) { reject('BAD_PERIOD'); continue; }
    const t = normTs(bar.t);
    if (!t) { reject('BAD_TS'); continue; }
    if (t < now - 24 * 3600 || t > now + 120) { reject('OUT_OF_RANGE'); continue; }
    if (!validBar(bar)) { reject('BAD_OHLC'); continue; }

    const bk = barKey(broker, symbol, period);
    let m = barStore.get(bk);
    if (!m) {
      m = new Map();
      barStore.set(bk, m);
    }
    const prev = m.get(t);
    if (prev && Math.abs(prev.c - Number(bar.c)) / prev.c > PRICE_SANITY) {
      // A peer disagrees with the stored close by more than the sanity band:
      // keep the earlier accepted value to stop flip-flopping between feeds.
      reject('BAR_CONFLICT');
      continue;
    }
    m.set(t, {
      o: Number(bar.o), h: Number(bar.h), l: Number(bar.l), c: Number(bar.c),
      v: Math.max(0, Math.floor(Number(bar.v) || 0)), extId, recv: nowMs,
    });
    persist.push({
      broker: nb, symbol, period, t,
      o: Number(bar.o), h: Number(bar.h), l: Number(bar.l), c: Number(bar.c),
      v: Math.max(0, Math.floor(Number(bar.v) || 0)), extId,
    });
    accepted++;
  }
  if (persist.length) db.queueBars(persist);
  return { ok: true, accepted, rejected: bars.length - accepted, reasons };
}

function pruneBars(m, nowMs) {
  const cutoffSec = Math.floor((nowMs - BAR_TTL_MS) / 1000);
  for (const [t] of m) if (t < cutoffSec) m.delete(t);
}

/* ------------------------------ candles ------------------------------ */

// Merge shared OHLC bars with live tick buckets. Ticks win on overlap so the
// open candle reflects the freshest peer quotes (same rule the extension uses).
// Bars come from PostgreSQL when configured (deep history that survives
// restarts), otherwise from the in-memory hot cache.
function aggregate(out, bt, b) {
  const cur = out.get(bt);
  if (!cur) {
    out.set(bt, { t: bt, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, src: 'bar' });
  } else {
    if (b.h > cur.h) cur.h = b.h;
    if (b.l < cur.l) cur.l = b.l;
    cur.c = b.c;
    cur.v = (cur.v || 0) + b.v;
    cur.src = 'bar';
  }
}

async function candlesFor({ broker, symbol, periodSec = 60, limit = 300 }) {
  const p = Math.max(1, Math.floor(Number(periodSec) || 60));
  const out = new Map();
  let usedDb = false;

  // Prefer the database: it keeps far more history than the 12h memory cache.
  if (db.isReady()) {
    try {
      const nb = normBroker(broker);
      const ns = normSymbol(symbol);
      const periods = await db.periodsFor(nb, ns);
      let bestBp = 0;
      for (const bp of periods) {
        if (bp > 0 && bp <= p && p % bp === 0 && bp > bestBp) bestBp = bp;
      }
      if (bestBp) {
        const needRows = Math.max(1, limit) * Math.ceil(p / bestBp) + 5;
        const sinceSec = Math.floor((Date.now() - db.retentionDays * 86400000) / 1000);
        const rows = await db.queryBars({ broker: nb, symbol: ns, period: bestBp, needRows, sinceSec });
        for (const b of rows) aggregate(out, Math.floor(b.t / p) * p, b);
        if (rows.length) usedDb = true;
      }
    } catch (e) {
      console.error('[p2p] db read failed, using memory:', e.message);
    }
  }

  // Fallback: the in-memory store (also used when no database is configured).
  if (!usedDb) {
    const prefix = normBroker(broker) + '|' + normSymbol(symbol) + '|';
    let bestBp = 0;
    for (const k of barStore.keys()) {
      if (!k.startsWith(prefix)) continue;
      const bp = Number(k.slice(prefix.length)) || 0;
      if (bp <= 0 || bp > p || p % bp !== 0) continue;
      if (bp > bestBp) bestBp = bp;
    }
    if (bestBp) {
      const bm = barStore.get(barKey(broker, symbol, bestBp));
      if (bm) {
        pruneBars(bm, Date.now());
        const entries = [...bm.entries()].sort((a, x) => a[0] - x[0]);
        for (const [t, b] of entries) aggregate(out, Math.floor(t / p) * p, b);
      }
    }
  }

  const tb = store.get(tickKey(broker, symbol));
  if (tb) {
    pruneBucket(tb, Date.now());
    for (const tick of tb.ticks) {
      const t = Math.floor(tick.ts / p) * p;
      let c = out.get(t);
      if (!c) {
        out.set(t, { t, o: tick.price, h: tick.price, l: tick.price, c: tick.price, v: 1, src: 'tick' });
      } else {
        if (tick.price > c.h) c.h = tick.price;
        if (tick.price < c.l) c.l = tick.price;
        c.c = tick.price;
        c.v = (c.v || 0) + 1;
        c.src = 'tick';
      }
    }
  }

  const rows = [...out.values()].sort((a, x) => a.t - x.t).slice(-Math.max(1, limit));
  return rows.map((r) => ({
    t: new Date(r.t * 1000).toISOString(),
    o: r.o, h: r.h, l: r.l, c: r.c, v: r.v,
    source: 'p2p',
  }));
}

function status({ broker, symbol }) {
  const tb = store.get(tickKey(broker, symbol));
  let ticks = 0, lastTs = 0, bars = 0;
  const contributors = new Set();
  if (tb) {
    pruneBucket(tb, Date.now());
    ticks = tb.ticks.length;
    lastTs = tb.lastTs;
    tb.ticks.forEach((t) => contributors.add(t.extId));
  }
  for (const [k, m] of barStore) {
    if (!k.startsWith(normBroker(broker) + '|' + normSymbol(symbol) + '|')) continue;
    pruneBars(m, Date.now());
    bars += m.size;
    for (const b of m.values()) contributors.add(b.extId);
  }
  return { contributors: contributors.size, ticks, bars, lastTs };
}

/* ------------------------------ catalog ------------------------------ */

// The extension reads the broker's asset list (codes, labels, payouts, asset
// type and OTC flag) from updateAssets and shares it once a minute. Clients use
// it to build the same pair list / payout filter the extension shows, grouped
// into Currencies / Crypto / Commodities / Stocks / Indices on their side.

function clampPay(v) {
  const n = Number(v);
  return isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
}

function clampType(v) {
  const n = Number(v);
  return isFinite(n) && n >= 0 && n <= 9 ? Math.floor(n) : 0;
}

function ingestCatalog(body, nowMs = Date.now()) {
  const broker = normBroker(body && body.broker);
  const extId = body && typeof body.extId === 'string' ? body.extId.slice(0, 64) : '';
  const assets = body && Array.isArray(body.assets) ? body.assets : null;

  if (!assets) return { ok: false, error: 'assets array required' };
  if (!extId) return { ok: false, error: 'extId required' };
  if (assets.length > 3000) return { ok: false, error: 'batch too large (max 3000)' };

  let cm = catalogStore.get(broker);
  if (!cm) {
    cm = new Map();
    catalogStore.set(broker, cm);
  }

  let accepted = 0;
  for (const a of assets) {
    if (!a || typeof a !== 'object') continue;
    const symbol = normSymbol(a.symbol);
    if (!symbol || symbol.length > 32) continue;
    cm.set(symbol, {
      label: String(a.label || symbol).slice(0, 40),
      pay: clampPay(a.pay),
      type: clampType(a.type),
      otc: a.otc ? 1 : 0,
      extId,
      recv: nowMs,
    });
    accepted++;
  }
  return { ok: true, accepted, total: cm.size };
}

function pruneCatalog(cm, nowMs) {
  const cutoff = nowMs - CATALOG_TTL_MS;
  for (const [sym, a] of cm) if (a.recv < cutoff) cm.delete(sym);
}

function catalogFor({ broker }) {
  const cm = catalogStore.get(normBroker(broker));
  if (!cm) return { assets: [] };
  pruneCatalog(cm, Date.now());
  const assets = [...cm.entries()]
    .map(([symbol, a]) => ({ symbol, label: a.label, pay: a.pay, type: a.type, otc: a.otc }))
    .sort((x, y) => x.label.localeCompare(y.label));
  return { assets };
}

// Symbols the relay actually holds data for, so a client can scan only what
// exists instead of requesting every catalog pair and waiting for 404s.
function pairsFor({ broker }) {
  const nb = normBroker(broker);
  const acc = new Map();
  const bump = (sym, field, extId, ts) => {
    if (!sym) return;
    let e = acc.get(sym);
    if (!e) {
      e = { symbol: sym, bars: 0, ticks: 0, contributors: new Set(), lastTs: 0 };
      acc.set(sym, e);
    }
    e[field] += 1;
    if (extId) e.contributors.add(extId);
    if (ts > e.lastTs) e.lastTs = ts;
  };

  for (const [k, m] of barStore) {
    const parts = k.split('|');
    if (parts[0] !== nb) continue;
    pruneBars(m, Date.now());
    for (const b of m.values()) bump(parts[1], 'bars', b.extId, 0);
  }
  for (const [k, b] of store) {
    const parts = k.split('|');
    if (parts[0] !== nb) continue;
    pruneBucket(b, Date.now());
    for (const t of b.ticks) bump(parts[1], 'ticks', t.extId, t.ts);
  }

  const pairs = [...acc.values()]
    .map((e) => ({ symbol: e.symbol, bars: e.bars, ticks: e.ticks, contributors: e.contributors.size, lastTs: e.lastTs }))
    .filter((e) => e.bars > 0 || e.ticks > 0)
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
  return { pairs };
}

function sweep(nowMs = Date.now()) {
  for (const [k, b] of store) {
    pruneBucket(b, nowMs);
    if (!b.ticks.length) store.delete(k);
  }
  for (const [k, m] of barStore) {
    pruneBars(m, nowMs);
    if (!m.size) barStore.delete(k);
  }
  for (const [id, arr] of rate) {
    const cutoff = nowMs - RATE_WINDOW_MS;
    while (arr.length && arr[0].ms < cutoff) arr.shift();
    if (!arr.length) rate.delete(id);
  }
  for (const [broker, cm] of catalogStore) {
    pruneCatalog(cm, nowMs);
    if (!cm.size) catalogStore.delete(broker);
  }
  if (db.isReady() && nowMs - lastDbCleanup > DB_CLEANUP_MS) {
    lastDbCleanup = nowMs;
    db.cleanup();
  }
}

let lastDbCleanup = 0;

// Load the last 12h of persisted bars into the in-memory hot cache so pairs and
// status are populated right after a restart (candlesFor reads the DB directly).
function loadBarIntoMemory(r) {
  const k = barKey(r.broker, r.symbol, r.period);
  let m = barStore.get(k);
  if (!m) {
    m = new Map();
    barStore.set(k, m);
  }
  m.set(r.t, { o: r.o, h: r.h, l: r.l, c: r.c, v: r.v, extId: r.extId || '', recv: Date.now() });
}

async function hydrate() {
  try {
    return await db.hydrateRecent(loadBarIntoMemory);
  } catch (e) {
    console.error('[p2p] hydrate failed:', e.message);
    return 0;
  }
}

const sweepTimer = setInterval(() => sweep(), 15 * 1000);
if (sweepTimer.unref) sweepTimer.unref();

module.exports = {
  normBroker,
  normSymbol,
  normTs,
  ingestTicks,
  ingestBars,
  ingestCatalog,
  readTicks,
  status,
  catalogFor,
  pairsFor,
  candlesFor,
  sweep,
  hydrate,
  persistent: () => db.isReady(),
  _store: store,
  _barStore: barStore,
  _catalogStore: catalogStore,
};
