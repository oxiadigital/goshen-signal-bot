/*
  Goshen extension browser tests.

  Loads the real unpacked extension (packages/extension) in Chromium, then drives the
  content-script globals (auto-trade state machine, journal, gale card) through the
  Chrome DevTools Protocol. This is the test the AGENTS.md "Verification" section
  requires before a fix is reported as done.

  Run from the repo root:
    npm install
    npx playwright install chromium
    npm run test:extension

  System Chrome 137+ ignores --load-extension, so the Playwright Chromium build is used.
  Set GSB_CHROME to a Chromium/Chrome-for-Testing executable to override it.
*/

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const SRC = path.join(REPO, 'packages', 'extension');
const TMP = path.join(os.tmpdir(), 'gsb-extension-test-' + process.pid);
const EXT = path.join(TMP, 'ext');
const PROFILE = path.join(TMP, 'profile');

function findChromium() {
  const cands = [];
  if (process.env.GSB_CHROME) cands.push(process.env.GSB_CHROME);
  const roots = [];
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) roots.push(process.env.PLAYWRIGHT_BROWSERS_PATH);
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, 'ms-playwright'));
  if (process.platform === 'darwin') roots.push(path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'));
  if (process.platform === 'linux') roots.push(path.join(os.homedir(), '.cache', 'ms-playwright'));
  const exe = {
    win32: ['chrome-win64', 'chrome.exe'],
    darwin: ['chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'],
    linux: ['chrome-linux', 'chrome'],
  }[process.platform] || [];
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d)); } catch { continue; }
    dirs.sort((a, b) => (+b.split('-')[1]) - (+a.split('-')[1]));
    for (const d of dirs) cands.push(path.join(root, d, ...exe));
    if (process.platform === 'darwin') {
      for (const d of dirs) cands.push(path.join(root, d, 'chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'));
    }
  }
  return cands.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
}

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch {
  console.error('playwright-core is not installed. Run: npm install');
  process.exit(2);
}

const CHROME = findChromium();
if (!CHROME) {
  console.error('No Playwright Chromium found. Run: npx playwright install chromium');
  process.exit(2);
}

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
fs.cpSync(SRC, EXT, { recursive: true });
const mfPath = path.join(EXT, 'manifest.json');
const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
for (const cs of mf.content_scripts) {
  for (const u of ['http://localhost/*', 'http://127.0.0.1/*']) if (!cs.matches.includes(u)) cs.matches.push(u);
}
fs.writeFileSync(mfPath, JSON.stringify(mf, null, 2));
console.log('extension under test: v' + mf.version + ' (' + SRC + ')');
console.log('browser: ' + CHROME);

const HTML = `<!doctype html><html><head><meta charset=utf-8><title>fixture</title></head>
<body style="background:#111;color:#eee;font:14px sans-serif">
<div class="right-block__item">Demo account</div>
<div class="current-symbol">EURUSD_otc</div>
<canvas id="chart" width="600" height="300"></canvas>
<div id="out">fixture</div>
</body></html>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(HTML);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

let ctx = null;
const watchdog = setTimeout(() => { console.error('TIMEOUT: test did not finish in 180 s'); try { server.close(); } catch {} process.exit(3); }, 180000);
watchdog.unref();

let pass = 0, fail = 0;
function chk(name, cond, info) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, JSON.stringify(info)); }
}

try {
  ctx = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    executablePath: CHROME,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-search-engine-choice-screen',
      '--disable-component-update',
    ],
    viewport: { width: 1280, height: 800 },
  });

  const page = ctx.pages()[0] || await ctx.newPage();
  const pageErrors = [];
  page.on('console', m => { if (m.type() === 'error') pageErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push('pageerror: ' + e.message));
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });

  const cdp = await ctx.newCDPSession(page);
  const infos = [];
  cdp.on('Runtime.executionContextCreated', e => infos.push(e.context));
  await cdp.send('Runtime.enable');
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const mainId = frameTree.frame.id;

  let contextId = null;
  for (let i = 0; i < 60 && contextId == null; i++) {
    for (const c of infos) {
      if (contextId) break;
      if (c.auxData && c.auxData.frameId !== mainId) continue;
      try {
        const r = await cdp.send('Runtime.evaluate', { expression: 'typeof stepTrade', contextId: c.id, returnByValue: true });
        if (r.result && r.result.value === 'function') contextId = c.id;
      } catch {}
    }
    if (!contextId) await page.waitForTimeout(250);
  }
  if (contextId == null) throw new Error('extension content script (panel.js) never ran');

  async function run(expr) {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, contextId, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  }

  await run(`(async () => {
    try { await load(); } catch (e) { }
    if (!sh) build();
  })()`);

  /* A: the v1.13.4 regression. The socket is alive (another pair ticks) but the traded
     pair is stale. The entry must still be placed, or multi-pair auto trade places nothing. */
  const A = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1; S.gale = 2; S.sg = false; S.stake = 1; S.mult = 2.2;
    S.asset = 'EURUSD_otc'; act = 'EURUSD_otc';
    globalThis.__orders = [];
    globalThis.placeOrder = function (a, d, amt) { globalThis.__orders.push({ a: a, d: d, amt: +amt.toFixed(2) }); };
    const now = Date.now();
    AS['EURUSD_otc'] = now - 90000;
    lastMax = now - 1000;
    S.jr = [{ a: 'EURUSD_otc', tf: 1, tg: now, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: now, pk: null, ev: [] }];
    AT = { a: 'EURUSD_otc', tf: 1, d: 1, k: 0, tg: now, tg0: now, g: 2, stake: 1, mult: 2.2, sm: 0, st: 'armed', rf: 0, msg: '' };
    ATQ = [];
    stepTrade(AT, srv(), true);
    return { st: AT.st, pk: S.jr[0].pk, sent: !!S.jr[0].sent, orders: globalThis.__orders, msg: AT.msg };
  })()`);
  chk('A entry placed on a live socket even when the traded pair is stale', A.st === 'placed' && A.pk === 0 && A.sent === true && A.orders.length === 1, A);

  /* B1: genuinely paused feed - never send inside the window. */
  const B1 = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1;
    globalThis.__orders = [];
    globalThis.placeOrder = function (a, d, amt) { globalThis.__orders.push({ a: a, d: d, amt: +amt.toFixed(2) }); };
    const now = Date.now();
    AS['EURUSD_otc'] = now - 60000; lastMax = now - 60000;
    S.jr = [{ a: 'EURUSD_otc', tf: 1, tg: now, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: now, pk: null, ev: [] }];
    AT = { a: 'EURUSD_otc', tf: 1, d: 1, k: 0, tg: now, tg0: now, g: 2, stake: 1, mult: 2.2, sm: 0, st: 'armed', rf: 0, msg: '' };
    ATQ = [];
    stepTrade(AT, srv(), true);
    return { st: AT.st, orders: globalThis.__orders, r: S.jr[0].r || null };
  })()`);
  chk('B1 paused feed: waits, no order', B1.st === 'armed' && B1.orders.length === 0 && B1.r === null, B1);

  /* B2: paused feed past the window - entry is marked "not placed (feed paused)". */
  const B2 = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1;
    const now = Date.now();
    AS['EURUSD_otc'] = now - 60000; lastMax = now - 60000;
    const tg = now - 20000;
    S.jr = [{ a: 'EURUSD_otc', tf: 1, tg: tg, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: null, ev: [] }];
    AT = { a: 'EURUSD_otc', tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 2, stake: 1, mult: 2.2, sm: 0, st: 'armed', rf: 0, msg: '' };
    ATQ = [];
    stepTrade(AT, srv(), true);
    return { msg: AT.msg, r: S.jr[0].r, mr: S.jr[0].mr, sent: !!S.jr[0].sent };
  })()`);
  chk('B2 paused feed: skipped with the feed-paused reason', B2.r === '?' && B2.mr === 'feed paused' && B2.sent === true && /feed paused/.test(B2.msg || ''), B2);

  /* C: resolveAll must never judge a gale level auto trade did not place (pk cap). */
  const C = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1;
    const a = 'EURUSD_otc';
    const base = Math.floor(Date.now() / 60000) * 60000 - 4 * 60000;
    BARS[a] = { p: 60, m: new Map([
      [base / 1000, [1.1, 1.2, 0.9, 1.0]],
      [(base + 60000) / 1000, [1.1, 1.2, 0.8, 0.95]],
      [(base + 120000) / 1000, [1.1, 1.2, 0.8, 0.95]],
    ]) };
    BV[a] = (BV[a] || 0) + 1; CC = {};
    S.jr = [{ a: a, tf: 1, tg: base, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: base, r: '', pk: 0, ev: [] }];
    resolveAll();
    const e = S.jr[0];
    return { r: e.r || null, nxK: e.nx && e.nx.k, galeEv: (e.ev || []).filter(x => x.k > 0).length };
  })()`);
  chk('C cap: the unplaced gale is never judged', C.r === null && C.nxK === 1 && C.galeEv === 0, C);

  /* C2: journal-only entries (no auto trade) still simulate the whole chain. */
  const C2 = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1;
    const a = 'EURUSD_otc';
    const base = Math.floor(Date.now() / 60000) * 60000 - 4 * 60000;
    BARS[a] = { p: 60, m: new Map([
      [base / 1000, [1.1, 1.2, 0.9, 1.0]],
      [(base + 60000) / 1000, [1.1, 1.2, 0.8, 0.95]],
      [(base + 120000) / 1000, [1.1, 1.2, 0.8, 0.95]],
    ]) };
    BV[a] = (BV[a] || 0) + 1; CC = {};
    S.jr = [{ a: a, tf: 1, tg: base, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: base, r: '', pk: null, ev: [] }];
    resolveAll();
    const e = S.jr[0];
    return { r: e.r, evN: (e.ev || []).length, pl: e.pl };
  })()`);
  chk('C2 journal-only entry simulates the full gale chain', C2.r === 'L' && C2.evN === 3, C2);

  /* D: the gale card follows the live cycle pair, not a stale other pair. */
  const D = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1; S.sg = false;
    const now = Date.now();
    AS['EURUSD_otc'] = now - 500; AS['USDJPY_otc'] = now - 120000; lastMax = now - 500;
    CAT['EURUSD_otc'] = { label: 'EUR/USD OTC', pay: 92 };
    CAT['USDJPY_otc'] = { label: 'USD/JPY OTC', pay: 92 };
    const tg = now;
    S.jr = [
      { a: 'USDJPY_otc', tf: 1, tg: tg, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: now, r: '', pk: null, ev: [], nx: { k: 1, ts: now + 60000, act: 'same', d: 1, s: 2.2, conf: 0 } },
      { a: 'EURUSD_otc', tf: 1, tg: tg, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: now, r: '', pk: 0, ev: [], nx: { k: 1, ts: now + 60000, act: 'same', d: 1, s: 2.2, conf: 0 } },
    ];
    AT = { a: 'EURUSD_otc', tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 2, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '' };
    ATQ = [];
    drawGD();
    return { html: sh.querySelector('#gdv').innerHTML };
  })()`);
  chk('D card shows the live cycle pair', /EUR\/USD OTC/.test(D.html) && !/USD\/JPY OTC/.test(D.html), D);

  /* E: the card refuses to promise an order on a paused feed. */
  const E = await run(`(() => {
    const now = Date.now();
    AS['EURUSD_otc'] = now - 120000; lastMax = now - 120000;
    drawGD();
    return { html: sh.querySelector('#gdv').innerHTML };
  })()`);
  chk('E card warns NO ORDER on a paused feed', /NO ORDER/.test(E.html) && /feed paused/.test(E.html), E);

  /* F: a signal caught by the Market scanner must place its entry AND its gale, on a pair
     that is not on the chart, with a stale pair tick but a live socket (multi-pair). */
  const F = await run(`(() => {
    off = 0; S.ab = true; S.ac = true; S.tf = 1; S.gale = 2; S.sg = false; S.stake = 1; S.mult = 2.2;
    S.slLoss = 0; S.slProfit = 0; S.maxTrade = 0; S.skp = false;
    S.asset = 'EURUSD_otc'; act = 'EURUSD_otc';
    ATRUN = { base: 0, baseN: 0, stopped: false, why: '' };
    CAT['USDJPY_otc'] = { label: 'USD/JPY OTC', pay: 92 };
    CAT['EURUSD_otc'] = { label: 'EUR/USD OTC', pay: 92 };
    SCAN.ign = new Set(); SCAN.on = true; SCAN.res = {};
    globalThis.__orders = [];
    globalThis.placeOrder = function (a, d, amt) { globalThis.__orders.push({ a: a, d: d, amt: +amt.toFixed(2) }); };
    AT = { a: '', tf: 0, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' }; ATQ = []; S.jr = [];
    AS['USDJPY_otc'] = srv() - 90000; lastMax = srv() - 500;
    const ok = autoTradeSignal('USDJPY_otc', { v: { d: 1, conf: 84, q: 'high', agree: '5/6' } });
    const dbg = { ab: S.ab, tf: S.tf, stopped: ATRUN.stopped, max: S.maxTrade, at: JSON.parse(JSON.stringify(AT)), atq: ATQ.length, jr: S.jr.length };
    const e = S.jr[S.jr.length - 1], tg = e && e.tg;
    const chartSame = S.asset === 'EURUSD_otc' && act === 'EURUSD_otc';
    
    // Build BARS for the entry candle (tg) and the next candle (gale)
    const m = new Map();
    m.set(tg / 1000, [110, 110.6, 109.4, 109.6]);      // entry candle
    m.set((tg + 60000) / 1000, [109, 109.4, 108.2, 108.4]); // gale candle
    BARS['USDJPY_otc'] = { p: 60, m: m }; BV['USDJPY_otc'] = (BV['USDJPY_otc'] || 0) + 1; CC = {};
    
    // Advance to just before the entry candle opens (within the placement window)
    off = (tg - 500) - Date.now();
    lastMax = srv() - 500;                                       // the socket is alive (the chart pair ticks)
    AS['USDJPY_otc'] = srv() - 90000;                            // the scanned pair itself is stale
    stepTrade(AT, srv(), true);
    const entryOrders = globalThis.__orders.slice(), entryPk = S.jr[0].pk;
    
    // Advance to after the entry candle closes (loss)
    off = (tg + 61000) - Date.now();
    lastMax = srv() - 500;
    resolveAll();
    stepTrade(AT, srv(), true);
    const afterLoss = { k: AT.k, st: AT.st, tg: AT.tg };
    
    // Advance to just before the gale candle opens (within gale placement window)
    off = (AT.tg + 500) - Date.now();
    lastMax = srv() - 500;
    AS['USDJPY_otc'] = srv() - 90000;
    globalThis.__orders = [];
    stepTrade(AT, srv(), true);
    const galeOrders = globalThis.__orders.slice(), galePk = S.jr[0].pk;
    drawGD();
    const card = sh.querySelector('#gdv').innerHTML;
    return { ok: ok, dbg: dbg, chartSame: chartSame, entryOrders: entryOrders, entryPk: entryPk, afterLoss: afterLoss, galeOrders: galeOrders, galePk: galePk, card: card };
  })()`);
  chk('F1 market scan arms a cycle without moving the chart and places the entry', F.ok === true && F.chartSame === true && F.entryOrders.length === 1 && F.entryOrders[0].a === 'USDJPY_otc' && F.entryOrders[0].amt === 1 && F.entryPk === 0, { ok: F.ok, dbg: F.dbg, chartSame: F.chartSame, entryOrders: F.entryOrders, entryPk: F.entryPk });
  chk('F2 entry loss advances the gale on the market pair', F.afterLoss.k === 1 && F.afterLoss.st === 'armed', F.afterLoss);
  chk('F3 gale is placed on the market pair with the snapshotted multiplier', F.galeOrders.length === 1 && F.galeOrders[0].amt === 2.2 && F.galePk === 1, { galeOrders: F.galeOrders, galePk: F.galePk });
  chk('F4 gale card shows the market pair and its gale', /USD\/JPY OTC/.test(F.card) && /G1/.test(F.card), F.card);

  /* G: the skip rule must release a pair once a trade is over, instead of holding it for a
     fixed (gale+3) tail. A placed entry whose candle never forms (unstreamed market pair)
     must not keep the pair skipped past its own candle. */
  const G = await run(`(() => {
    off = 0; S.ab = true; S.skp = true; S.tf = 1; S.gale = 1;
    const a = 'USDCAD_otc';
    const tg = Math.floor(Date.now() / 60000) * 60000 - 60000;   // entry candle, already closed by the next signal
    BARS[a] = { p: 60, m: new Map() }; BV[a] = (BV[a] || 0) + 1; CC = {};   // no candle ever forms for this pair
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: 0, sent: true, r: '', ev: [] }];
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '' };
    ATQ = [];
    return {
      during: signalBlocked(a, 1, tg + 60000, tg + 30000),      // inside the entry candle: still blocked
      after: signalBlocked(a, 1, tg + 60000, tg + 61000),       // entry closed, no candle: must release
    };
  })()`);
  chk('G1 a missing-candle entry releases the pair after its candle closes', G.during === true && G.after === false, G);

  const G2 = await run(`(() => {
    off = 0; S.ab = true; S.skp = true; S.tf = 1; S.gale = 1;
    const a = 'USDCAD_otc';
    const tg = Math.floor(Date.now() / 60000) * 60000 - 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: 0, sent: true, r: '', ev: [],
      nx: { k: 1, ts: tg + 60000, act: 'same', d: 1, s: 2.2, conf: 0 } }];
    AT = { a: a, tf: 1, d: 1, k: 1, tg: tg + 60000, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'armed', rf: 0, msg: '' };
    ATQ = [];
    return { blocked: signalBlocked(a, 1, tg + 60000, tg + 61000) };   // next signal at the pending gale candle
  })()`);
  chk('G2 a confirmed loss still holds the pair through the pending gale candle', G2.blocked === true, G2);

  const G3 = await run(`(() => {
    off = 0; S.ab = true; S.skp = true; S.tf = 1; S.gale = 1;
    const a = 'EURUSD_otc';
    const tg = Math.floor(Date.now() / 60000) * 60000 - 60000;
    BARS[a] = { p: 60, m: new Map([[tg / 1000, [1.0, 1.2, 0.9, 1.1]]]) }; BV[a] = (BV[a] || 0) + 1; CC = {};   // +1 BUY wins
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: 0, sent: true, r: '', ev: [] }];
    off = (tg + 61000) - Date.now();
    resolveAll();
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '' };
    ATQ = [];
    return { r: S.jr[0].r, blocked: signalBlocked(a, 1, tg + 60000, srv()) };
  })()`);
  chk('G3 a winning entry releases the pair for the next signal', G3.r === 'W' && G3.blocked === false, G3);

  /* H: a market-scanned pair that is not the chart asset must be subscribed (subfor + history)
     while its cycle is live, then released afterwards, so its entry/gale candles actually form. */
  const H = await run(`(() => {
    off = 0; S.ab = true; S.tf = 1; S.ac = true; S.maxTrade = 0; ATRUN.stopped = false; S.jr = [];
    const a = 'AUDUSD_otc';
    act = 'EURUSD_otc'; S.asset = 'EURUSD_otc'; lastMax = Date.now();
    AT = { a: '', tf: 1, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' }; ATQ = []; SUBS.clear();
    const cmds = [], orig = window.postMessage;
    window.postMessage = function (m, t) { if (m && m.gsbCmd) cmds.push(m); return orig.call(window, m, t); };
    armTrade(a, 1, Math.floor(Date.now() / 60000) * 60000 + 60000, 1);
    const scanned = cmds.filter(m => m.gsbCmd === 'scan' && m.code === a).length, subsHas = SUBS.has(a);
    AT = { a: a, tf: 1, d: 1, k: 0, tg: 0, st: 'placed', rf: 0, msg: '' };
    cycleDone();
    const unscanned = cmds.filter(m => m.gsbCmd === 'unscan' && m.code === a).length;
    window.postMessage = orig;
    return { scanned, subsHas, unscanned, after: SUBS.has(a) };
  })()`);
  chk('H1 a traded market pair is subscribed so its candles form off-chart', H.scanned === 1 && H.subsHas === true, H);
  chk('H2 a finished cycle unsubscribes the pair, leaving the chart asset alone', H.unscanned === 1 && H.after === false, H);

  /* I: broker deal frames are authoritative. A closed deal is matched to the live cycle by
     requestId and judges it even when no candle ever forms for the pair. */
  const I1 = await run(`(() => {
    off = 0; S.tf = 1; S.ab = false;
    const a = 'NZDUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000 - 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: 0, sent: true, r: '', ev: [] }];
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, rid: 5550001, msg: '' };
    ATQ = []; BARS[a] = { p: 60, m: new Map() }; BV[a] = (BV[a] || 0) + 1; CC = {};
    const hit = parseDeals([{ asset: a, requestId: 5550001, profit: -1, closePrice: 1.23, id: 9001, command: 0, openTimestamp: Math.floor(tg / 1000) }]);
    const deal = { win: AT.res && AT.res.win, pl: S.jr[0].pl, broker: S.jr[0].broker, rid: S.jr[0].rid };
    stepTrade(AT, srv(), true);
    return { hit, deal, k: AT.k, st: AT.st, nx: S.jr[0].nx && S.jr[0].nx.k };
  })()`);
  chk('I1 a closed broker deal is matched to the live cycle by requestId', I1.hit === true && I1.deal.win === false && I1.deal.pl === -1 && I1.deal.broker === 1 && I1.deal.rid === 5550001, I1);
  chk('I2 the broker loss arms the next gale with no candle on the pair', I1.k === 1 && I1.st === 'armed' && I1.nx === 1, I1);

  const I3 = await run(`(() => {
    off = 0; S.tf = 1; S.ab = false;
    const a = 'GBPUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000 - 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: 1, sent: true, r: '', ev: [] }];
    AT = { a: a, tf: 1, d: 1, k: 1, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, rid: 5550002, msg: '' };
    ATQ = []; BARS[a] = { p: 60, m: new Map() };
    parseDeals([{ asset: a, requestId: 5550002, profit: 0.92, closePrice: 1.31, id: 9002, command: 1, openTimestamp: Math.floor(tg / 1000) }]);
    stepTrade(AT, srv(), true);
    return { r: S.jr[0].r, pl: S.jr[0].pl, st: AT.st };
  })()`);
  chk('I3 a broker win closes the cycle and records the net P/L', I3.r === 'G1' && I3.pl === 0.92 && I3.st === '', I3);

  const I4 = await run(`(() => {
    off = 0; S.tf = 1; S.ab = false;
    const a = 'EURGBP_otc', tg = Math.floor(Date.now() / 60000) * 60000 - 60000;
    BARS[a] = { p: 60, m: new Map([[tg / 1000, [1.0, 1.2, 0.9, 1.1]]]) }; BV[a] = (BV[a] || 0) + 1; CC = {};
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: 1, sent: true, r: '', broker: 1, ev: [] }];
    AT = { a: '', tf: 1, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' }; ATQ = [];
    off = (tg + 61000) - Date.now();
    resolveAll();
    return { r: S.jr[0].r };
  })()`);
  chk('I4 resolveAll never overrides a broker-owned result with candles', I4.r === '', I4);

  if (pageErrors.length) console.log('page console errors:', pageErrors.slice(0, 8));
} catch (e) {
  fail++;
  console.error('ERROR:', e && e.stack || e);
} finally {
  try { if (ctx) await ctx.close(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
}

console.log(`RESULT ${fail === 0 ? 'PASS' : 'FAIL'} pass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
