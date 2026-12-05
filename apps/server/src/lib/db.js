'use strict';

// Optional PostgreSQL persistence for shared OHLC bars.
//
// The relay stays fully functional with no database: when DATABASE_URL is not
// set (or the database is unreachable) every read/write falls back to the
// in-memory stores in p2p.js. When a database is configured it becomes the
// durable, deep-history source: bars survive restarts and are kept for
// P2P_BAR_RETENTION_DAYS instead of the 12h in-memory TTL.
//
// Only bars are persisted. Live ticks are intentionally ephemeral (they only
// keep the currently-forming candle fresh) so there is no tick table and no
// high-frequency write load.

let Pool = null;
try {
  ({ Pool } = require('pg'));
} catch (_) {
  Pool = null;
}

const RETENTION_DAYS = Math.max(1, Number(process.env.P2P_BAR_RETENTION_DAYS) || 30);
const FLUSH_MS = 500;
const FLUSH_ROWS = 400;

let pool = null;
let ready = false;
let disabled = false;
let buffer = [];
let flushTimer = null;
let flushing = null;

function configured() {
  return !!(Pool && process.env.DATABASE_URL && !disabled);
}

function isReady() {
  return ready;
}

function getPool() {
  if (!configured()) return null;
  if (pool) return pool;
  const conn = process.env.DATABASE_URL;
  // Managed Postgres (Render, Neon, Supabase, ...) requires TLS; a local
  // cluster usually does not. Auto-enable TLS for remote hosts, with PGSSL=0
  // (or sslmode=disable) as an escape hatch and PGSSL=1 to force it on.
  const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(conn);
  let useSsl;
  if (process.env.PGSSL === '0' || /sslmode=disable/i.test(conn)) useSsl = false;
  else if (process.env.PGSSL === '1' || /sslmode=require|ssl=true/i.test(conn)) useSsl = true;
  else useSsl = !isLocal;
  pool = new Pool({
    connectionString: conn,
    max: Math.max(1, Number(process.env.PG_POOL_MAX) || 10),
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });
  pool.on('error', (e) => console.error('[db] pool error:', e.message));
  return pool;
}

async function init() {
  if (!configured()) return false;
  const p = getPool();
  if (!p) return false;
  try {
    await p.query(`
      CREATE TABLE IF NOT EXISTS p2p_bars (
        broker  TEXT             NOT NULL,
        symbol  TEXT             NOT NULL,
        period  SMALLINT         NOT NULL,
        t       BIGINT           NOT NULL,
        o       DOUBLE PRECISION NOT NULL,
        h       DOUBLE PRECISION NOT NULL,
        l       DOUBLE PRECISION NOT NULL,
        c       DOUBLE PRECISION NOT NULL,
        v       BIGINT           NOT NULL DEFAULT 0,
        ext_id  TEXT,
        recv    BIGINT,
        PRIMARY KEY (broker, symbol, period, t)
      )`);
    await p.query('CREATE INDEX IF NOT EXISTS p2p_bars_lookup ON p2p_bars (broker, symbol, period, t DESC)');
    await p.query('CREATE INDEX IF NOT EXISTS p2p_bars_t ON p2p_bars (t)');
    ready = true;
    console.log('[db] PostgreSQL connected; bars persist for ' + RETENTION_DAYS + ' day(s)');
    await cleanup();
    return true;
  } catch (e) {
    console.error('[db] init failed, staying in-memory only:', e.message);
    disabled = true;
    ready = false;
    return false;
  }
}

/* ----------------------------- bar writes ----------------------------- */

function queueBars(rows) {
  if (!configured() || !ready || !rows || !rows.length) return;
  for (const r of rows) buffer.push(r);
  if (buffer.length >= FLUSH_ROWS) {
    flush();
  } else if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flush();
    }, FLUSH_MS);
    if (flushTimer.unref) flushTimer.unref();
  }
}

function flush() {
  if (flushing || !buffer.length || !ready) return flushing || Promise.resolve();
  const batch = buffer;
  buffer = [];
  flushing = upsertBars(batch)
    .catch((e) => console.error('[db] upsert failed:', e.message))
    .finally(() => {
      flushing = null;
      if (buffer.length) flush();
    });
  return flushing;
}

async function upsertBars(rows) {
  const p = getPool();
  if (!p || !rows.length) return;
  // Multi-row upsert; the forming candle is re-sent with an updated close, so
  // last write wins for the same (broker, symbol, period, t).
  const cols = 10;
  const values = [];
  const params = [];
  rows.forEach((r, i) => {
    const b = i * cols;
    values.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10})`);
    params.push(r.broker, r.symbol, r.period, r.t, r.o, r.h, r.l, r.c, r.v, r.extId);
  });
  const sql =
    'INSERT INTO p2p_bars (broker,symbol,period,t,o,h,l,c,v,ext_id) VALUES ' +
    values.join(',') +
    ' ON CONFLICT (broker,symbol,period,t) DO UPDATE SET ' +
    'o=EXCLUDED.o,h=EXCLUDED.h,l=EXCLUDED.l,c=EXCLUDED.c,v=EXCLUDED.v,ext_id=EXCLUDED.ext_id,recv=EXCLUDED.recv';
  await p.query(sql, params);
}

/* ----------------------------- bar reads ------------------------------ */

// Stored periods available for a symbol, finest-first.
async function periodsFor(broker, symbol) {
  const p = getPool();
  if (!p || !ready) return [];
  const { rows } = await p.query(
    'SELECT DISTINCT period FROM p2p_bars WHERE broker=$1 AND symbol=$2 ORDER BY period ASC',
    [broker, symbol]
  );
  return rows.map((r) => Number(r.period));
}

// Bars for one exact stored period, newest-first then reversed, bounded by the
// number of fine bars needed to build `limit` candles at the requested period.
async function queryBars({ broker, symbol, period, needRows, sinceSec }) {
  const p = getPool();
  if (!p || !ready) return [];
  const { rows } = await p.query(
    'SELECT t,o,h,l,c,v FROM p2p_bars WHERE broker=$1 AND symbol=$2 AND period=$3 AND t>=$4 ORDER BY t DESC LIMIT $5',
    [broker, symbol, period, sinceSec, Math.max(1, needRows)]
  );
  return rows.reverse().map((r) => ({
    t: Number(r.t), o: Number(r.o), h: Number(r.h), l: Number(r.l), c: Number(r.c), v: Number(r.v),
  }));
}

// Load recent bars into the in-memory store so pairs/status are populated right
// after a restart before clients request specific symbols.
async function hydrateRecent(loadBar) {
  const p = getPool();
  if (!p || !ready) return 0;
  const sinceSec = Math.floor((Date.now() - 12 * 60 * 60 * 1000) / 1000);
  const { rows } = await p.query(
    'SELECT broker,symbol,period,t,o,h,l,c,v,ext_id FROM p2p_bars WHERE t>=$1 ORDER BY t ASC',
    [sinceSec]
  );
  for (const r of rows) {
    loadBar({
      broker: r.broker, symbol: r.symbol, period: Number(r.period), t: Number(r.t),
      o: Number(r.o), h: Number(r.h), l: Number(r.l), c: Number(r.c), v: Number(r.v), extId: r.ext_id || '',
    });
  }
  if (rows.length) console.log('[db] hydrated ' + rows.length + ' recent bars into memory');
  return rows.length;
}

async function cleanup() {
  const p = getPool();
  if (!p || !ready) return;
  try {
    const { rowCount } = await p.query(
      'DELETE FROM p2p_bars WHERE t < $1',
      [Math.floor((Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000) / 1000)]
    );
    if (rowCount) console.log('[db] cleaned ' + rowCount + ' expired bars');
  } catch (e) {
    console.error('[db] cleanup failed:', e.message);
  }
}

async function close() {
  if (flushTimer) clearTimeout(flushTimer);
  await flush();
  if (pool) await pool.end();
  ready = false;
}

module.exports = {
  configured,
  isReady,
  init,
  queueBars,
  flush,
  periodsFor,
  queryBars,
  hydrateRecent,
  cleanup,
  close,
  retentionDays: RETENTION_DAYS,
};
