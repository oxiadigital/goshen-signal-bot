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

  const H3 = await run(`(() => {
    off = 0; S.tf = 1; act = 'EURUSD_otc'; S.asset = 'EURUSD_otc'; lastMax = Date.now();
    SUBS.clear(); const cmds = [], orig = window.postMessage;
    window.postMessage = function (m, t) { if (m && m.gsbCmd) cmds.push(m); return orig.call(window, m, t); };
    for (let i = 0; i < 20; i++) SUBS.add('CAP' + i + '_otc');
    ensureSub('CAPNEW_otc');                                     // at the cap: must not subscribe
    const capped = cmds.filter(m => m.code === 'CAPNEW_otc').length;
    window.postMessage = orig; SUBS.clear();
    return { capped, size: SUBS.size };
  })()`);
  chk('H3 the subscription pressure guard caps concurrent background pairs at 20', H3.capped === 0, H3);

  /* I: broker deal frames settle the live cycle directly (win/loss), independent of candle data. */
  const I1 = await run(`(() => {
    off = 0; S.ab = false; DEALIDS.clear();
    const a = 'EURUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, ev: [], r: '', rid: 501 }];
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '', rid: 501, res: null };
    ATQ = [];
    const hit = parseDeals({ profit: 0.92, requestId: 501, deals: [{ profit: 0.92, asset: a, command: 'call', amount: 1, requestId: 501, openTimestamp: tg / 1000, closePrice: 1.2345, id: 'D501' }] });
    stepTrade(AT, srv(), true);
    return { hit: hit, r: S.jr[0].r, pl: S.jr[0].pl, broker: S.jr[0].broker };
  })()`);
  chk('I1 a closed winning deal resolves the placed entry as a win', I1.hit === true && I1.r === 'W' && I1.pl === 0.92 && I1.broker === 1, I1);

  const I2 = await run(`(() => {
    off = 0; S.ab = false; DEALIDS.clear(); ATRUN.stopped = false;
    const a = 'EURUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, ev: [], r: '', rid: 502, pk: 0 }];
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '', rid: 502, res: null };
    ATQ = [];
    parseDeals({ deals: [{ profit: -1, asset: a, command: 'call', amount: 1, requestId: 502, openTimestamp: tg / 1000, closePrice: 1.0, id: 'D502' }] });
    stepTrade(AT, srv(), true);
    return { k: AT.k, st: AT.st, r: S.jr[0].r, nxk: S.jr[0].nx && S.jr[0].nx.k };
  })()`);
  chk('I2 a closed losing deal arms the next gale instead of waiting for candles', I2.k === 1 && I2.st === 'armed' && I2.r === '' && I2.nxk === 1, I2);

  const I3 = await run(`(() => {
    off = 0; S.ab = false; DEALIDS.clear();
    const a = 'EURUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 2, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, ev: [], r: '', rid: 503, pk: 1, bpl: -1 }];
    AT = { a: a, tf: 1, d: 1, k: 1, tg: tg, tg0: tg, g: 2, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '', rid: 503, res: null };
    ATQ = [];
    parseDeals({ deals: [{ profit: 1.84, asset: a, command: 'call', amount: 2.2, requestId: 503, openTimestamp: tg / 1000, closePrice: 1.3, id: 'D503' }] });
    stepTrade(AT, srv(), true);
    return { r: S.jr[0].r, pl: S.jr[0].pl, broker: S.jr[0].broker };
  })()`);
  chk('I3 a gale win is recorded as G1 with the broker net P/L', I3.r === 'G1' && I3.pl === 0.84 && I3.broker === 1, I3);

  const I4 = await run(`(() => {
    off = 0; S.ab = false; DEALIDS.clear();
    const a = 'EURUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, ev: [], r: '', rid: 504 }];
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '', rid: 504, res: null };
    ATQ = [];
    const hit = parseDeals({ deals: [{ profit: 5, asset: 'OTHER_otc', command: 'call', amount: 1, openTimestamp: (tg - 600000) / 1000, closePrice: 1.1, id: 'D504' }] });
    stepTrade(AT, srv(), true);
    return { hit: hit, res: AT.res, r: S.jr[0].r, st: AT.st };
  })()`);
  chk('I4 an unrelated deal does not settle the live cycle', I4.hit === false && I4.res === null && I4.r === '' && I4.st === 'placed', I4);
  /* J: the 3-minute judging window + bounded history pressure + global request gate. */
  const J1 = await run(`(() => {
    off = 0; S.ab = false; S.jr = []; delete BARS['NZDUSD_otc']; delete DB['NZDUSD_otc'];
    const a = 'NZDUSD_otc', tg = Math.floor(Date.now() / 60000) * 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 1, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, ev: [], r: '' }];
    AT = { a: a, tf: 1, d: 1, k: 0, tg: tg, tg0: tg, g: 1, stake: 1, mult: 2.2, sm: 0, st: 'placed', rf: 0, msg: '', rid: 601, res: null, hr: null };
    ATQ = []; histReq = {};
    off = (tg + 62000) - Date.now();                             // candle closed, still inside the 3-min window
    stepTrade(AT, srv(), true);
    const early = { st: AT.st, r: S.jr[0].r, n: AT.hr && AT.hr.n };
    off = (tg + 211000) - Date.now();                            // past max(3 min, (1+2)Â·min + 30 s) = 210 s
    stepTrade(AT, srv(), true);
    return { early: early, lateR: S.jr[0].r };
  })()`);
  chk('J1 a placed trade keeps judging for 3 min, then gives up with ?', J1.early.st === 'placed' && J1.early.r === '' && J1.early.n >= 1 && J1.lateR === '?', J1);

  const J2 = await run(`(() => {
    off = 0; S.ab = false; S.tf = 1; delete BARS['USDCAD_otc']; delete DB['USDCAD_otc'];
    const a = 'USDCAD_otc', tg = Math.floor(Date.now() / 60000) * 60000;
    S.jr = [{ a: a, tf: 1, tg: tg, g: 0, st: 1, mu: 2.2, py: 92, d: 1, sm: 0, lg: tg, pk: null, ev: [], r: '' }];
    SUBS.clear(); histReq = {}; reqLog.length = 0;
    const cmds = [], orig = window.postMessage;
    window.postMessage = function (m, t) { if (m && m.gsbCmd) cmds.push(m); return orig.call(window, m, t); };
    off = (tg + 61000) - Date.now();                             // the level candle has closed, no bars cached
    resolveAll();
    const hist1 = cmds.filter(m => m.gsbCmd === 'hist' && m.code === a).length, sub1 = SUBS.has(a);
    resolveAll();
    const hist2 = cmds.filter(m => m.gsbCmd === 'hist' && m.code === a).length;
    window.postMessage = orig; SUBS.clear(); histReq = {};
    return { hist1, hist2, sub1, r: S.jr[0].r };
  })()`);
  chk('J2 a journal-only pair pulls history once per level without a subscription', J2.hist1 === 1 && J2.hist2 === 1 && J2.sub1 === false && J2.r === '', J2);

  const J3 = await run(`(() => {
    S.tf = 1; reqLog.length = 0; histReq = {}; SUBS.clear();
    for (let i = 0; i < 20; i++) SUBS.add('FILL' + i + '_otc');
    const cmds = [], orig = window.postMessage;
    window.postMessage = function (m, t) { if (m && m.gsbCmd) cmds.push(m); return orig.call(window, m, t); };
    const ok = reqHist('STILLFETCH_otc', true);
    window.postMessage = orig; SUBS.clear(); histReq = {};
    return { ok: ok, hist: cmds.filter(m => m.gsbCmd === 'hist' && m.code === 'STILLFETCH_otc').length };
  })()`);
  chk('J3 history re-requests are not blocked by the subscription cap', J3.ok === true && J3.hist === 1, J3);

  const J4 = await run(`(() => {
    reqLog.length = 0;
    let ok = 0; for (let i = 0; i < 12; i++) if (reqOk()) ok++;
    const blocked = reqOk() === false;
    reqLog.length = 0;
    return { ok: ok, blocked: blocked };
  })()`);
  chk('J4 the global guard blocks a burst after 12 socket sends per 10 s', J4.ok === 12 && J4.blocked === true, J4);

  /* K1: the side menu switches views (regression: nav buttons lost their handler). */
  const K1 = await run(`(() => {
    const go = v => { const b = sh.querySelector('#nv button[data-v=' + v + ']'); if (!b || !b.onclick) return null; b.onclick(); return { scan: $('#v-scan').hidden === false, mkt: $('#v-mkt').hidden === false, jr: $('#v-jr').hidden === false, set: $('#v-set').hidden === false }; };
    const s = go('sig'), m = go('mkt'), j = go('jr'), t = go('set');
    return { ok: !!s && s.scan && !!m && m.mkt && !!j && j.jr && !!t && t.set, s, m, j, t, tab: S.tab };
  })()`);
  chk('K1 the side menu switches Signal/Market/Journal/Settings', K1.ok && K1.tab === 'set', K1);

  /* K2: manual add/remove and auto analysis of consecutive losses. */
  const K2 = await run(`(() => {
    S.blacklist = []; S.showBlacklist = true; S.autoBlacklist = true; S.blacklistWindow = 24; off = 0;
    addBlacklist('EURUSD_otc'); drawBlacklist();
    const added = isBlacklisted('EURUSD_otc') && $('#blst').innerHTML.indexOf('EURUSD') >= 0;
    removeBlacklist('EURUSD_otc'); drawBlacklist();
    const removed = !isBlacklisted('EURUSD_otc');
    const now = srv();
    S.jr = [ { a: 'PAIRX_otc', r: 'L', lg: now - 1000 }, { a: 'PAIRX_otc', r: 'L', lg: now - 2000 }, { a: 'PAIRX_otc', r: 'L', lg: now - 3000 } ];
    analyzeBlacklist();
    const auto = isBlacklisted('PAIRX_otc');
    S.jr = [];
    return { added, removed, auto };
  })()`);
  chk('K2 blacklist add/remove and auto-add after 3 consecutive losses', K2.added && K2.removed && K2.auto, K2);

  /* K3: a blacklisted pair is dropped from the market scan list, and the card hides when disabled. */
  const K3 = await run(`(() => {
    S.blacklist = ['EURUSD_otc'];
    const excluded = scanList().indexOf('EURUSD_otc') < 0;
    S.showBlacklist = false; drawBlacklist();
    const hidden = $('#blcard').hidden === true;
    S.showBlacklist = true; drawBlacklist();
    const shown = $('#blcard').hidden === false;
    S.blacklist = [];
    return { excluded, hidden, shown };
  })()`);
  chk('K3 blacklisted pair excluded from scan; card hidden when disabled', K3.excluded && K3.hidden && K3.shown, K3);

  /* K4: real DOM click events on the trash + clear buttons (not direct function calls). */
  const K4 = await run(`(() => {
    S.blacklist = []; S.showBlacklist = true; off = 0;
    addBlacklist('EURUSD_otc'); addBlacklist('GBPUSD_otc'); drawBlacklist();
    const rows = $('#blst').querySelectorAll('[data-a=blrem]');
    const before = S.blacklist.length;
    if (rows[0]) rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const afterRemove = S.blacklist.slice();
    $('#blclear').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const afterClear = S.blacklist.slice();
    return { before, afterRemove, afterClear, rows: rows.length };
  })()`);
  chk('K4 trash click removes one pair and clear click empties the list', K4.before === 2 && K4.rows === 2 && K4.afterRemove.length === 1 && K4.afterClear.length === 0, K4);

  /* K5: a manually removed pair is not re-added by auto analysis while it keeps the same losses; a win re-arms it. */
  const K5 = await run(`(() => {
    S.blacklist = []; S.blMute = {}; S.autoBlacklist = true; S.blacklistWindow = 24; off = 0;
    const now = srv();
    S.jr = [
      { a: 'PAIRQ_otc', r: 'L', lg: now - 3000 },
      { a: 'PAIRQ_otc', r: 'L', lg: now - 2000 },
      { a: 'PAIRQ_otc', r: 'L', lg: now - 1000 },
    ];
    analyzeBlacklist();
    const autoAdded = isBlacklisted('PAIRQ_otc');
    removeBlacklist('PAIRQ_otc');
    analyzeBlacklist(); analyzeBlacklist();
    const staysRemoved = !isBlacklisted('PAIRQ_otc');
    S.jr = [];
    clearBlacklist(); analyzeBlacklist();
    const clearStays = S.blacklist.length === 0;
    // a win resets the streak, so the mute is lifted and a new losing streak can blacklist again
    S.jr = [
      { a: 'PAIRQ_otc', r: 'L', lg: now - 4000 },
      { a: 'PAIRQ_otc', r: 'L', lg: now - 3000 },
      { a: 'PAIRQ_otc', r: 'L', lg: now - 2000 },
      { a: 'PAIRQ_otc', r: 'W', lg: now - 1000 },
    ];
    analyzeBlacklist();
    const afterWin = isBlacklisted('PAIRQ_otc');
    S.jr = []; S.blacklist = []; S.blMute = {};
    return { autoAdded, staysRemoved, clearStays, afterWin };
  })()`);
  chk('K5 removed/cleared pair stays out until a win, then can be auto-added again', K5.autoAdded && K5.staysRemoved && K5.clearStays && !K5.afterWin, K5);

  /* K6: the losses window only counts losses inside the configured minutes. */
  const K6 = await run(`(() => {
    S.blacklist = []; S.blMute = {}; S.autoBlacklist = true; S.blacklistWindow = 60; off = 0;
    const now = srv(), h = 3600000;
    S.jr = [
      { a: 'OLD_otc', r: 'L', lg: now - 30 * h },
      { a: 'OLD_otc', r: 'L', lg: now - 28 * h },
      { a: 'OLD_otc', r: 'L', lg: now - 26 * h },
    ];
    analyzeBlacklist();
    const outsideExcluded = !isBlacklisted('OLD_otc');
    S.jr = [
      { a: 'NEW_otc', r: 'L', lg: now - 3 * 60000 },
      { a: 'NEW_otc', r: 'L', lg: now - 2 * 60000 },
      { a: 'NEW_otc', r: 'L', lg: now - 1 * 60000 },
    ];
    analyzeBlacklist();
    const insideIncluded = isBlacklisted('NEW_otc');
    S.jr = []; S.blacklist = []; S.blMute = {};
    return { outsideExcluded, insideIncluded };
  })()`);
  chk('K6 losses window ignores stale losses and counts recent ones (minutes)', K6.outsideExcluded && K6.insideIncluded, K6);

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

