/* Goshen Signal Bot panel: tick -> candle builder, signal engine, gale plan, verified journal.
   It sends broker orders only when Auto trade is enabled by the user (Signal tab, Add signal, or Auto trade signal). */
var S = { asset: 'auto', tf: 1, lead: 1, gale: 0, stake: 1, mult: 2.2, pay: 92, btMin: 50, minq: 'medium', auto: true, skp: false, min: false, ab: false, ac: false, slLoss: 0, slProfit: 0, maxTrade: 0, xst: true, x7: true, x20: false, sg: false, tz: 'auto', tab: 'sig', pos: null, shareP2p: false, p2pUrl: 'https://openfeed.oxia.digital', extId: '', jr: [], blacklist: [], blMute: {}, autoBlacklist: true, blacklistWindow: 60, showBlacklist: true };
var DB = {}, BARS = {}, AS = {}, CAT = {}, CATT = {}, off = 0, lastMax = 0, nT = 0, act = '', LV = null, lastB = -1, dirty = {}, sh = null, evs = new Set(), t0 = Date.now(), optKey = '', selLock = 0, sawChafor = false, swDone = false, SUBS = new Set(), DEALIDS = new Set();
var AT = { a: '', tf: 0, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' }, ATQ = [], ATRUN = { base: 0, baseN: 0, stopped: false, why: '' }, SCAN = { on: false, q: [], i: 0, res: {}, ign: new Set(), wait: 0, round: 0, busy: false, hit: false }, tab = 'sig', tfSynced = false, mktSel = '', mktT = 0, mktTimer = null, mktNote = '', mktB = -1, jrClearedAt = 0, atSig = '';
var tzOffMin = null, tzIana = '', lastTzCheck = 0, histReq = {}, reqLog = [], BT = {};
var DBV = {}, BV = {}, CC = {}, rescanT = 0, tzTries = 0;          // candle-cache versions, debounced rescan timer, timezone-probe counter
/* ---- Open Feed (peer-assisted sharing) ---- */
var P2POUT = [], p2pBusy = false, p2pOutAt = 0, p2pInAt = 0, p2pBarAt = 0, p2pBarIdx = 0, p2pPulling = false;
var p2pSinceBy = {}, p2pIn = 0, p2pPeers = 0, p2pSent = 0, p2pBarsSent = 0, p2pNote = '', p2pCatAt = 0, p2pCatN = 0, p2pBarTickAt = 0;
function rescanSoon(ms = 80) { if (rescanT) return; rescanT = setTimeout(() => { rescanT = 0; scan(); }, ms); }   // ONE rescan, however many ticks arrive
const srv = () => Date.now() + off, cur = () => S.asset === 'auto' ? act : S.asset;
const histOff = () => Math.max(9000, (+S.tf || 1) * 60 * 120);
function ianaOffsetMin(zone, ms = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date(ms));
    const g = t => +(parts.find(p => p.type === t) || {}).value;
    const wall = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second'));
    return isFinite(wall) ? Math.round((wall - Math.floor(ms / 1000) * 1000) / 60000) : null;
  } catch (e) { return null; }
}
function parseTzVal(v) {
  if (typeof v === 'string') {
    const s = v.trim();
    const m = s.match(/(?:UTC|GMT)\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?/i);
    if (m) {
      const min = (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0));
      if (min >= -720 && min <= 840) return { min };
    }
    if (/^(?:UTC|GMT)$/i.test(s) || /\b\d{1,2}:\d{2}(?::\d{2})?\s*\(?(?:UTC|GMT)\)?\b/i.test(s)) return { min: 0 };
    if (s.includes('/') && ianaOffsetMin(s) !== null) return { iana: s };
    if (/^[+-]?\d{1,5}$/.test(s)) return parseTzVal(+s);
  } else if (typeof v === 'number' && isFinite(v)) {
    if (Math.abs(v) <= 14) return { min: Math.round(v * 60) };
    if (Math.abs(v) <= 840) return { min: Math.round(v) };
    if (Math.abs(v) <= 50400 && v % 900 === 0) return { min: Math.round(v / 60) };
  }
  return null;
}
function applyTzHint(h, fromDom) {
  if (!h) return false;
  let ch = false;
  if (typeof h.min === 'number' && (fromDom || tzOffMin === null)) {
    if (tzOffMin !== h.min) { tzOffMin = h.min; tzIana = ''; ch = true; }
  } else if (h.iana && !fromDom && tzOffMin === null && tzIana !== h.iana) {
    tzIana = h.iana; ch = true;
  }
  return ch;
}
function detectBrokerTz(deep = true) {
  let ch = false, best = null, bestScore = -1;
  const check = els => {
    for (const el of els) {
      if (!el || (el.closest && el.closest('#gsb-host')) || el.children.length > 2) continue;
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt || txt.length > 60 || !/(?:UTC|GMT)/i.test(txt)) continue;
      const p = parseTzVal(txt);
      if (!p || typeof p.min !== 'number') continue;
      const vis = el.offsetParent !== null || el.getClientRects().length > 0 ? 2 : 0;
      const clk = /\d{1,2}:\d{2}/.test(txt) ? 4 : 0;
      const sc = vis + clk + (el.children.length === 0 ? 1 : 0);
      if (sc > bestScore) { bestScore = sc; best = p; }
    }
  };
  try {
    check(document.querySelectorAll('[class*="time"],[class*="clock"],[class*="utc"],[class*="zone"],footer,[class*="footer"],[class*="bottom"],[class*="header"]'));
    if (bestScore < 6 && deep) check(document.querySelectorAll('div,span,p,a,button,time'));   // the page-wide search is the expensive one
    if (best) ch = applyTzHint(best, true) || ch;
    if (tzOffMin === null) {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !/time.?zone|tz|utc/i.test(k)) continue;
        let val = localStorage.getItem(k);
        if (!val) continue;
        try { const j = JSON.parse(val); if (typeof j === 'string' || typeof j === 'number') val = j; } catch (_) { }
        if (applyTzHint(parseTzVal(val), false)) { ch = true; break; }
      }
    }
  } catch (_) { }
  return ch;
}
function tzMin(ms = Date.now()) {
  if (S.tz !== 'auto' && S.tz !== undefined && S.tz !== '') { const n = +S.tz; if (isFinite(n)) return n; }
  if (tzOffMin !== null) return tzOffMin;
  if (tzIana) { const m = ianaOffsetMin(tzIana, ms); if (m !== null) return m; }
  return -new Date(ms).getTimezoneOffset();
}
function fmtOff(m) {
  const s = m >= 0 ? '+' : '-', a = Math.abs(m), h = Math.floor(a / 60), r = a % 60;
  return 'UTC' + s + h + (r ? ':' + String(r).padStart(2, '0') : '');
}
const fm = ms => {
  const d = new Date(ms + tzMin(ms) * 60000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
};
const be = () => (10000 / (100 + S.pay)).toFixed(1), sg = x => (x >= 0 ? '+' : '') + x.toFixed(2);
const mmss = q => String(Math.floor(q / 60)).padStart(2, '0') + ':' + String(q % 60).padStart(2, '0');
const $ = s => sh.querySelector(s);
const save = () => { try { chrome.storage.local.set({ gsb: S }); } catch (e) { } };
const saveAT = () => { const sig = JSON.stringify([AT, ATQ]); if (sig === atSig) return; atSig = sig; try { chrome.storage.local.set({ gsbAT: AT, gsbATQ: ATQ }); } catch (e) { } };
const load = () => new Promise(r => { try { chrome.storage.local.get(['gsb', 'gsbAT', 'gsbATQ'], o => { Object.assign(S, (o && o.gsb) || {}); if (!S.p2pMig) { if (!S.p2pUrl || S.p2pUrl === 'http://localhost:3001') S.p2pUrl = DEF_RELAY; S.p2pMig = true; } if (!S.pkMig) { (S.jr || []).forEach(e => { if (e && e.pk === 0 && !e.sent) e.pk = null; }); S.pkMig = true; save(); } if (S.ab) { if (o && o.gsbAT && typeof o.gsbAT === 'object' && typeof o.gsbAT.a === 'string' && o.gsbAT.st) AT = o.gsbAT; if (o && Array.isArray(o.gsbATQ)) ATQ = o.gsbATQ.filter(b => b && typeof b.a === 'string' && typeof b.tg === 'number' && b.st); } atSig = JSON.stringify([AT, ATQ]); r(); }); } catch (e) { r(); } });
const beep = () => { try { const a = new AudioContext(), o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); o.stop(a.currentTime + .15); } catch (e) { } };

/* ---------- Open Feed: peer-assisted sharing (opt-in, off by default) ---------- */
function brokerId() {
  try {
    const h = (location.hostname || '').toLowerCase();
    if (h.indexOf('pocketoption') >= 0) return 'pocketoption';
    if (h.indexOf('po.market') >= 0) return 'po.market';
    if (h.indexOf('po.trade') >= 0) return 'po.trade';
    if (h.indexOf('po.cash') >= 0) return 'po.cash';
    return h.replace(/^www\./, '') || 'unknown';
  } catch (e) { return 'unknown'; }
}
const DEF_RELAY = 'https://openfeed.oxia.digital';
const p2pNorm = u => { let s = (u == null ? '' : String(u)).trim().replace(/\/+$/, ''); if (!s) return DEF_RELAY; if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, ''); return s; };
const p2pBase = () => p2pNorm(S.p2pUrl);
function p2pFetchJson(url, opts) {                              // relay via the background worker so page CSP cannot block it
  return new Promise(resolve => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ gsbP2pFetch: 1, url: url, opts: opts || null }, resp => {
          if (chrome.runtime.lastError || !resp) return resolve(null);
          try { resolve(JSON.parse(resp.body)); } catch (e) { resolve(null); }
        });
        return;
      }
    } catch (e) { }
    fetch(url, opts).then(r => r.json().catch(() => null)).catch(() => null).then(resolve);
  });
}
function p2pPost(path, body) {
  return p2pFetchJson(p2pBase() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
function p2pEnsureId() {
  if (!S.extId) { S.extId = 'gsb-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); save(); }
}
function p2pFlushTicks() {                                      // push our own broker ticks to the relay in short batches
  if (!S.shareP2p || !S.extId || !P2POUT.length || p2pBusy) return;
  const now = Date.now(); if (now - p2pOutAt < 1500) return; p2pOutAt = now;
  const batch = P2POUT.splice(0, 500); p2pBusy = true;
  p2pPost('/api/p2p/ticks', { broker: brokerId(), extId: S.extId, ticks: batch })
    .then(r => {
      if (r && typeof r.accepted === 'number') {
        p2pSent += r.accepted;
        if (r.rejected) p2pNote = 'relay: ' + r.accepted + ' ok / ' + r.rejected + ' rejected' + (r.reasons ? ' (' + Object.keys(r.reasons).join(', ') + ')' : '');
        else if (p2pNote.indexOf('relay:') === 0) p2pNote = '';
      } else if (r && r.error) p2pNote = 'relay: ' + r.error;
    })
    .then(() => { p2pBusy = false; p2pDraw(); }, () => { p2pBusy = false; });
}
function p2pShareBars() {                                       // share OHLC history (the market-scan data) in rotating windows
  if (!S.shareP2p || !S.extId) return;
  const now = Date.now(); if (now - p2pBarAt < 15000) return; p2pBarAt = now;
  const codes = Object.keys(BARS); if (!codes.length) return;
  const bars = [], per = 120, symbolsPer = 20;
  for (let n = 0; n < Math.min(symbolsPer, codes.length) && bars.length < 2400; n++) {
    const code = codes[(p2pBarIdx + n) % codes.length], B = BARS[code];
    if (!B || !B.m.size) continue;
    [...B.m.keys()].sort((x, y) => x - y).slice(-per).forEach(sec => {
      const b = B.m.get(sec);
      bars.push({ symbol: code, period: B.p, t: sec, o: b[0], h: b[1], l: b[2], c: b[3], v: 0 });
    });
  }
  p2pBarIdx = (p2pBarIdx + symbolsPer) % Math.max(1, codes.length);
  if (bars.length) p2pPost('/api/p2p/bars', { broker: brokerId(), extId: S.extId, bars })
    .then(r => { if (r && typeof r.accepted === 'number') p2pBarsSent += r.accepted; });
}
function p2pShareBarTick() {                                    // fallback: when the broker stops streaming live ticks, share the latest bar close so peers keep a fresh price
  if (!S.shareP2p || !S.extId) return;
  const a = cur(); if (!a) return;
  const now = srv(); if (now - p2pBarTickAt < 3000) return; p2pBarTickAt = now;
  if (now - (AS[a] || 0) < 4000) return;                        // live ticks already arriving
  const B = BARS[a]; if (!B || !B.m.size) return;
  const ks = [...B.m.keys()].sort((x, y) => x - y), sec = ks[ks.length - 1], nowS = Math.floor(now / 1000);
  if (!sec || nowS - sec > 180) return;                         // ignore stale history (market closed)
  const b = B.m.get(sec); if (!b || !(b[3] > 0)) return;
  if (P2POUT.length < 500) P2POUT.push({ symbol: a, ts: nowS, price: b[3] });
}
function p2pShareCatalog() {                                    // share the broker asset list (names + payouts) so clients can build the pair picker
  if (!S.shareP2p || !S.extId) return;
  const now = Date.now(); if (now - p2pCatAt < 60000) return; p2pCatAt = now;
  const assets = Object.keys(CATT).map(c => ({ symbol: c, label: CATT[c].label, pay: CATT[c].pay, type: CATT[c].type, otc: CATT[c].otc }));
  if (!assets.length) return;
  p2pPost('/api/p2p/catalog', { broker: brokerId(), extId: S.extId, assets })
    .then(r => { if (r && typeof r.total === 'number') p2pCatN = r.total; }).catch(() => { });
}
function p2pPull() {                                            // receive peer ticks for the current pair and feed the pipeline
  if (!S.shareP2p || !S.extId || p2pPulling) return;
  const a = cur(); if (!a) return;
  const now = Date.now(); if (now - p2pInAt < 3000) return; p2pInAt = now;
  p2pPulling = true;
  const since = p2pSinceBy[a] || 0;
  const url = p2pBase() + '/api/p2p/feed?broker=' + encodeURIComponent(brokerId())
    + '&symbol=' + encodeURIComponent(a) + '&since=' + since
    + '&excludeExtId=' + encodeURIComponent(S.extId) + '&limit=200';
  p2pFetchJson(url).then(d => {
    p2pPulling = false;
    if (!d || !Array.isArray(d.ticks)) return;
    p2pPeers = d.contributors || 0;
    d.ticks.forEach(t => { if (t.ts > (p2pSinceBy[a] || 0)) p2pSinceBy[a] = t.ts; tick(t.symbol, t.ts, t.price, 'p2p'); });
    p2pDraw();
  }).catch(() => { p2pPulling = false; });
}
function p2pDraw() {
  const el = sh && sh.querySelector('#p2pw'); if (!el) return;
  if (!S.shareP2p) { el.textContent = 'Open Feed off: nothing leaves this device.'; return; }
  el.textContent = `Open Feed on · ${p2pSent} ticks + ${p2pBarsSent} bars shared · ${p2pPeers} peer(s) · ${p2pIn} shared ticks received · ${nT} seen` + (p2pNote ? ' · ' + p2pNote : '');
}
function p2pTick() { if (!S.shareP2p) return; p2pFlushTicks(); p2pShareBars(); p2pShareBarTick(); p2pShareCatalog(); p2pPull(); }

/* ---------- broker data in ---------- */
function tick(a, ts, p, src) {
  if (!(p > 0) || a.length > 30) return;
  if (ts < 1e11) ts *= 1000;
  if (ts < 1.4e12 || ts > 2.6e12) return;
  if (src === 'p2p') {                                         // peer tick: prefer our own broker feed on conflict
    const t = DB[a], last = t && t.length ? t[t.length - 1] : null;
    if (last && Math.abs(last[0] - ts) <= 2000 && Math.abs(last[1] - p) / last[1] > 0.005) return;
    p2pIn++;
  } else if (S.shareP2p && S.extId && P2POUT.length < 500) {    // share our own broker tick with peers
    P2POUT.push({ symbol: a, ts: Math.floor(ts / 1000), price: p });
  }
  (DB[a] = DB[a] || []).push([ts, p]); dirty[a] = 1; nT++; DBV[a] = (DBV[a] || 0) + 1;
  if (!act || a === S.asset) act = a;                         // follow the pair we switched to
  if (ts > (AS[a] || 0)) AS[a] = ts;
  if (src !== 'p2p' && ts > lastMax) { lastMax = ts; off = ts - Date.now(); }   // follow the broker's clock (peers share it)
  if (LV && LV.mk && LV.mk.startsWith('No live ticks') && LV.a === a) { lastB = -1; rescanSoon(); }
}
function walk(j, d = 0) {
  if (d > 4 || j == null) return;
  if (Array.isArray(j)) {
    if (j.length === 3 && typeof j[0] === 'string' && isFinite(+j[1]) && isFinite(+j[2])) return tick(j[0], +j[1], +j[2]);
    if (j.length === 1 && Array.isArray(j[0]) && j[0].length === 2 && typeof j[0][0] === 'string' && typeof j[0][1] === 'number') { act = j[0][0]; sawChafor = true; return; }   // chafor: broker's chart asset
    j.forEach(x => walk(x, d + 1));
  } else if (typeof j === 'object') {
    for (const k of ['timezone', 'timeZone', 'time_zone', 'utcOffset', 'utc_offset', 'tz']) {
      if (j[k] != null && applyTzHint(parseTzVal(j[k]), false)) { updateTzOpt(); draw(); }
    }
    if (typeof j.asset === 'string' && Array.isArray(j.history)) {
      j.history.forEach(h => Array.isArray(h) && isFinite(+h[0]) && isFinite(+h[1]) && tick(j.asset, +h[0], +h[1]));
      if (!act || j.asset === S.asset) act = j.asset;            // history for the chart asset (or the pair you switched to)
    }
    if (typeof j.asset === 'string' && Array.isArray(j.data) && j.data[0] && typeof j.data[0].close === 'number') {
      const a = j.asset, ds = j.data;                            // loadHistoryPeriodFast: OHLC bars already drawn on the chart
      let p = typeof j.period === 'number' && j.period > 0 ? j.period : 0;
      if (!p) { let mn = Infinity; for (let i = 1; i < ds.length; i++) { const dd = ds[i].time - ds[i - 1].time; if (dd > 0 && dd < mn) mn = dd; } p = isFinite(mn) ? mn : (BARS[a] ? BARS[a].p : 60); }
      let B = BARS[a]; if (!B || B.p !== p) B = BARS[a] = { p, m: new Map() };
      ds.forEach(b => { if (b && typeof b.time === 'number' && typeof b.open === 'number') B.m.set(b.time, [b.open, b.high, b.low, b.close]); });
      BV[a] = (BV[a] || 0) + 1;
      if (B.m.size > 20000) { const ks = [...B.m.keys()].sort((x, y) => x - y); ks.slice(0, ks.length - 20000).forEach(k => B.m.delete(k)); }
      if (!act || a === S.asset) act = a;
      if (a === cur() && (!LV || LV.wait !== undefined)) rescanSoon();
    }
    if (typeof j.asset === 'string' && Array.isArray(j.data) && j.data[0] && typeof j.data[0].close !== 'number' && Array.isArray(j.data[0]) && isFinite(+j.data[0][0]) && isFinite(+j.data[0][1])) {
      j.data.forEach(h => Array.isArray(h) && isFinite(+h[0]) && isFinite(+h[1]) && tick(j.asset, +h[0], +h[1]));   // asset + data: [[ts, price], ...]
    }
    if (typeof j.asset === 'string') {
      for (const k of ['ticks', 'stream', 'quotes', 'prices', 'values']) {
        if (Array.isArray(j[k])) j[k].forEach(h => Array.isArray(h) && isFinite(+h[0]) && isFinite(+h[1]) && tick(j.asset, +h[0], +h[1]));
      }
      if (isFinite(+j.time) && isFinite(+j.price)) tick(j.asset, +j.time, +j.price);   // asset + time + price
    }
    if (typeof j.active === 'string' && isFinite(+j.time) && isFinite(+j.price)) tick(j.active, +j.time, +j.price);
    if (typeof j.asset !== 'string') {
      for (const k of Object.keys(j)) {
        const v = j[k];
        if (k.length <= 20 && Array.isArray(v) && v.length && Array.isArray(v[0]) && v[0].length === 2 && isFinite(+v[0][0]) && isFinite(+v[0][1])) v.forEach(h => Array.isArray(h) && h.length === 2 && isFinite(+h[0]) && isFinite(+h[1]) && tick(k, +h[0], +h[1]));
      }
    }
    Object.values(j).forEach(x => walk(x, d + 1));
  }
}
function catalog(j) {                                            // updateAssets: [id, code, label, type, ..., payout, ..., otc, ..., enabled, ...]
  const r0 = Array.isArray(j) && j[0];
  if (!Array.isArray(r0) || typeof r0[1] !== 'string' || typeof r0[14] !== 'boolean') return false;
  const m = {}, t = {};
  j.forEach(r => {
    if (!Array.isArray(r) || typeof r[1] !== 'string' || !r[14]) return;
    const label = r[2] || r[1], pay = typeof r[5] === 'number' ? r[5] : 0, type = typeof r[3] === 'number' ? r[3] : 0, otc = r[9] === 1 ? 1 : 0;
    t[r[1]] = { label, pay, type, otc };
    if (otc) m[r[1]] = { label, pay };                            // the pair dropdown lists OTC assets
  });
  if (Object.keys(m).length < 5) return false;
  CAT = m; CATT = t; return true;
}
const isDeal = x => !!x && typeof x === 'object' && typeof x.closePrice === 'number' && typeof x.asset === 'string';
function parseDeals(j) {                                         // broker deal frames: passive read, sends nothing to the broker
  let deals = null;
  if (Array.isArray(j)) { const ds = j.filter(isDeal); if (ds.length) deals = ds; }
  else if (j && Array.isArray(j.deals)) { const ds = j.deals.filter(isDeal); if (ds.length) deals = ds; }
  if (!deals) return false;
  let hit = false;
  deals.forEach(dl => {
    if (dl.closePrice === 0) return;                             // an open order (projected profit), not a result yet
    const did = dl.id != null ? 'i' + dl.id : [dl.asset, dl.requestId, dl.openTimestamp, dl.closePrice, dl.profit].join('|');
    if (DEALIDS.has(did)) return;                                // the broker may repeat a closed deal; never double-count it
    DEALIDS.add(did); if (DEALIDS.size > 1000) DEALIDS.clear();
    const rid = typeof dl.requestId === 'number' ? dl.requestId : null;
    const profit = typeof dl.profit === 'number' ? dl.profit : 0;
    if (profit === 0) return;                                    // refund/flat: leave it to the candle path
    let b = null;                                                // the live cycle this order belongs to
    if (rid != null) b = (AT && AT.rid === rid) ? AT : (ATQ.find(x => x.rid === rid) || null);
    if (b) { b.res = { win: profit > 0, pl: profit, rid, dealId: dl.id }; hit = true; }
    let je = null;                                               // the journal entry to keep its P/L honest
    if (rid != null) je = S.jr.find(x => x.rid === rid) || null;
    if (!je && typeof dl.openTimestamp === 'number') {
      const ot = dl.openTimestamp * 1000;
      je = S.jr.find(x => x.a === dl.asset && !x.r && Math.abs(x.tg - ot) < 3000) || null;
    }
    if (je) {
      je.broker = 1; if (rid != null && je.rid == null) je.rid = rid; je.dealId = dl.id;
      je.bpl = +(((je.bpl || 0) + profit)).toFixed(2); je.pl = je.bpl;
      if (profit > 0 && je.r === '') { je.r = 'W'; je.ev = [{ ts: je.tg, o: 0, c: 0, d: je.d, k: 0 }]; ch = 1; }   // only mark win if profit>0
      save(); hit = true;
    }
  });
  return hit;
}
addEventListener('message', e => { const m = e.data; if (!m || m.gsb !== 1) return; if (m.ev) evs.add(m.ev); if (!catalog(m.j) && !parseDeals(m.j)) walk(m.j); });
function tickCandles(a, tfm) {
  const st = tfm * 60000, t = DB[a]; if (!t) return [];
  if (dirty[a]) { t.sort((x, y) => x[0] - y[0]); if (t.length > 40000) t.splice(0, t.length - 40000); dirty[a] = 0; }
  const out = []; let c = null;
  for (const [ts, p] of t) {
    const s = Math.floor(ts / st) * st;
    if (!c || c.t !== s) { c = { t: s, o: p, h: p, l: p, c: p }; out.push(c); } else { c.h = Math.max(c.h, p); c.l = Math.min(c.l, p); c.c = p; }
  }
  return out;
}
function barCandles(a, tfm) {
  const B = BARS[a]; if (!B) return [];
  const st = tfm * 60000, pms = B.p * 1000;
  if (st % pms) return [];                                       // e.g. 5m tf from 5m bars is fine; 1m tf from 5m bars is not
  const out = []; let c = null;
  for (const sec of [...B.m.keys()].sort((x, y) => x - y)) {
    const b = B.m.get(sec), t = Math.floor(sec * 1000 / st) * st;
    if (!c || c.t !== t) { c = { t, o: b[0], h: b[1], l: b[2], c: b[3] }; out.push(c); }
    else { if (b[1] > c.h) c.h = b[1]; if (b[2] < c.l) c.l = b[2]; c.c = b[3]; }
  }
  return out;
}
function candles(a, tfm) {
  const key = a + '|' + tfm, vk = (DBV[a] || 0) + '|' + (BV[a] || 0), hit = CC[key];
  if (hit && hit.vk === vk) return hit.out;                      // nothing new for this pair: reuse (callers never mutate it)
  const bt = tickCandles(a, tfm), bb = barCandles(a, tfm);       // ticks win on overlap: they carry the live/open candles
  let out;
  if (!bb.length) out = bt;
  else if (!bt.length) out = bb;
  else { const m = new Map(); bb.forEach(c => m.set(c.t, c)); bt.forEach(c => m.set(c.t, c)); out = [...m.values()].sort((x, y) => x.t - y.t); }
  CC[key] = { vk, out };
  return out;
}
const closed = (a, tfm) => candles(a, tfm).filter(x => x.t + tfm * 60000 <= srv());

/* ---------- journal: judged with the broker's own prices ---------- */
function logSig(a, v, tg) {
  const e = { a, tf: S.tf, d: v.d, tg, r: '', g: S.gale, st: S.stake, mu: S.mult, py: S.pay, q: v.q, lg: Date.now(), sm: S.sg ? 1 : 0, pk: null };
  const i = S.jr.findIndex(x => x.a === a && x.tf === S.tf && x.tg === tg);
  if (i < 0) S.jr.push(e); else if (!S.jr[i].r) { const o = S.jr[i]; S.jr[i] = { ...e, sent: !!o.sent, pk: o.pk, ev: o.ev, nx: o.nx, miss: o.miss, mr: o.mr, sk: o.sk }; }
  S.jr = S.jr.slice(-100); save();
}
function galeDecision(cs, dir, firstTs, ts) {                    // smart gale: cs = closed candles, firstTs = first entry candle, ts = the gale candle
  let i = cs.findIndex(x => x.t >= ts); if (i < 0) i = cs.length;
  let i0 = cs.findIndex(x => x.t >= firstTs); if (i0 < 0) i0 = cs.length;
  const pre = cs.slice(Math.max(0, i - 200), i);
  if (pre.length < 60) return { act: 'same', d: dir, conf: 0 };
  return smartGale(pre, dir, cs.slice(Math.max(0, i0 - 200), i0));
}
function resolveAll() {
  let ch = 0; const memo = {}, now = srv();
  S.jr.forEach(e => {
    if (!e || e.r || e.broker) return;                                       // already settled, or broker owns the result
    const st = e.tf * 60000, key = e.a + '|' + e.tf;
    const cs = memo[key] || (memo[key] = closed(e.a, e.tf)), by = memo[key + 'm'] || (memo[key + 'm'] = Object.fromEntries(cs.map(x => [x.t, x])));
    const cap = e.pk == null ? null : +e.pk;                       // highest level auto trade actually placed (null = journal-only simulation)
    let ts = e.tg, lost = 0, dir = e.d, first = 0; const ev = [];
    for (let k = 0; k <= e.g; k++) {
      if (k > 0) {                                                // the gale: same direction, or (smart gale) re-check the trend first
        const dec = e.sm ? galeDecision(cs, dir, first, ts) : { act: 'same', d: dir, conf: 0 };
        e.nx = { k, ts, act: dec.act, d: dec.d, s: +(e.st * Math.pow(e.mu, k)).toFixed(2), conf: dec.conf || 0 };
        if (dec.act === 'skip') { ev.push({ ts, skip: 1 }); e.ev = ev; e.r = 'L'; e.sk = 1; e.pl = -+lost.toFixed(2); ch = 1; return; }   // a skipped gale still loses the stake already placed: mark it lost
        dir = dec.d;
        if (e.miss != null && k >= e.miss) { e.ev = ev; e.r = 'L'; e.pl = -+lost.toFixed(2); ch = 1; return; }   // this gale was never placed (window missed): close on the placed stakes only
      }
      if (cap != null && k > cap) return;                         // unplaced level: keep e.nx for the card/AT, never judge the candle
      let n = by[ts];
      while (n && n.c === n.o) { ts += st; n = by[ts]; }          // flat candle = refund, try the next one
      if (!n) {
        if (k > 0 && e.nx) e.nx.ts = ts;
        if (now > ts + st && ts > 0) {                           // the level's candle should be closed: pull its graph history once
          e.hr = e.hr || {};
          if (!e.hr[ts] && reqHist(e.a, true)) e.hr[ts] = 1;
        }
        const win = Math.max(180000, (e.g + 2) * st + 30000);     // keep trying for up to 3 minutes (or the full gale span)
        if (now > e.tg + win) { e.r = '?'; e.pl = 0; ch = 1; }      // no candle within window: give up
        return;
      }
      if (k === 0) first = ts;
      const s = e.st * Math.pow(e.mu, k); ev.push({ ts, o: n.o, c: n.c, d: dir, k });
      if (dir * (n.c - n.o) > 0) { e.r = k ? 'G' + k : 'W'; e.pl = +(s * e.py / 100 - lost).toFixed(2); e.ev = ev; ch = 1; return; }
      lost += s; ts += st;
    }
    e.r = 'L'; e.pl = -+lost.toFixed(2); e.ev = ev; ch = 1;
  });
  if (ch) { save(); analyzeBlacklist(); }
  return ch;
}
function journalTick() {                                         // judge journal-only signals even when Auto trade is off
  if (S.ab) return;                                              // autoTrade() already resolves every tick while trading
  const now = srv();
  if (now - journalTick.t < 1000) return;
  journalTick.t = now;
  if (S.jr.some(e => !e.r && !e.broker) && resolveAll()) draw();
}
journalTick.t = 0;
function jrRow(e) {
  const c = e.r === 'L' ? 'dn' : e.r === 'W' ? 'up' : e.r && e.r !== '?' ? 'am' : '';
  const ev = (e.ev || []).map((x, k) => {
    if (x.skip) return `<div class=am>${fm(x.ts)} · G${k} · 🛡 skipped by smart gale (insurance)</div>`;
    const dd = x.d || e.d, w = dd * (x.c - x.o) > 0, fl = k && dd !== e.d ? ' ↻ ' + (dd > 0 ? 'BUY' : 'SELL') : '';
    return `<div class=${w ? 'up' : 'dn'}>${fm(x.ts)} · ${k ? 'G' + k : 'Entry'}${fl} · ${x.o} → ${x.c} ${x.c > x.o ? '▲' : '▼'} ${w ? '✓' : '✗'}</div>`;
  }).join('');
  const status = e.r || (e.broker ? 'broker settle' : '...');
  const plText = e.pl != null && e.r ? ' ' + (e.pl > 0 ? '+' : '') + e.pl : '';
  const missText = e.miss != null ? ' · G' + e.miss + ' not placed (' + (e.mr || 'window missed') + ')' : '';
  const detailText = ev || (e.tg ? `Entry at ${fm(e.tg)} · waiting for candle` : 'waiting for the entry candle to close');
  return `<details><summary class=${c}>${fm(e.tg)} · ${e.a} · ${e.d > 0 ? 'BUY' : 'SELL'} · ${status}${plText}${missText}</summary><div class=ev>${detailText}</div></details>`;
}
function dayKey(ms) {                                            // group saved journal by the broker account date
  const d = new Date(ms + tzMin(ms) * 60000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}
function dayStats(entries) {
  const R = entries.filter(e => e.r && e.r !== '?');
  if (!R.length) return '';
  const n = k => R.filter(e => e.r === k).length;
  const pl = R.reduce((a, e) => a + (e.pl || 0), 0);
  const ng = R.reduce((a, e) => a + (e.r === 'W' ? e.st * e.py / 100 : -e.st), 0);
  return `<div class=jbstat>W ${n('W')} · G1 ${n('G1')} · G2 ${n('G2')} · L ${n('L')}<br>Net with gale <b class=${pl >= 0 ? 'up' : 'dn'}>${sg(pl)}</b> · without gale <b class=${ng >= 0 ? 'up' : 'dn'}>${sg(ng)}</b></div>`;
}
function drawJBook() {
  const box = $('#jbl'); if (!box) return;
  const day = $('#jbd') ? $('#jbd').value : '', groups = {};
  S.jr.forEach(e => { const k = dayKey(e.tg); if (day && k !== day) return; (groups[k] = groups[k] || []).push(e); });
  const keys = Object.keys(groups).sort().reverse();
  box.innerHTML = keys.length ? keys.map(k => `<div class=jbday><div class=jbhead>${k} · ${groups[k].length} signal${groups[k].length === 1 ? '' : 's'}</div>` + groups[k].sort((a, b) => b.tg - a.tg).map(jrRow).join('') + dayStats(groups[k]) + '</div>').join('') : '<div class=m>No saved journal entries for this date.</div>';
}

/* ---------- scan ---------- */
function barBounds(a) {
  const B = BARS[a];
  if (!B || !B.m.size) return { mn: 0, mx: 0 };
  let mn = Infinity, mx = 0;
  for (const k of B.m.keys()) { if (k < mn) mn = k; if (k > mx) mx = k; }
  return { mn: isFinite(mn) ? mn : 0, mx };
}
const REQ_MAX = 12, REQ_WIN = 10000;                              // global pressure guard: at most 12 background socket sends per 10 s
function reqOk() {
  const t = Date.now();
  while (reqLog.length && t - reqLog[0] > REQ_WIN) reqLog.shift();
  if (reqLog.length >= REQ_MAX) return false;
  reqLog.push(t); return true;
}
function reqHist(code, force = false) {
  if (!code) return false;
  const nowMs = Date.now(), nowSec = Math.floor(srv() / 1000), key = code + '|' + S.tf;
  const st = histReq[key] || { t: 0, n: 0 };
  if (nowMs - st.t < (force ? 900 : 2500)) return false;
  if (nowMs - st.t > 30000) st.n = 0;
  if (st.n >= 5) return false;
  if (!reqOk()) return false;                                     // global cap: never let refreshes burst
  st.t = nowMs; st.n++;
  histReq[key] = st;
  const { mn, mx } = barBounds(code), have = closed(code, S.tf).length;
  const time = have < 60 && mn > 0 && nowSec - mx <= 600 ? mn : nowSec;
  try { window.postMessage({ gsbCmd: 'hist', code, time, offset: histOff(), index: nowMs }, '*'); } catch (e) { }
  return true;
}
function signalBlocked(a, tf, tg, now) {                           // one gale rule for Signal scan and Market signals
  if (!S.skp) return false;
  const st = tf * 60000;
  if (S.jr.some(e => !e.r && e.a === a && e.tf === tf && e.tg !== tg
    && tg < e.tg + (e.g + 1) * st && e.tg < tg + (S.gale + 1) * st
    && e.nx && e.nx.k > 0 && now < e.nx.ts + st)) return true;      // only a gale that is actually pending, never the settled entry candle
  if (AT.st && AT.a === a && AT.tf === tf && AT.tg !== tg && now < AT.tg + st) return true;   // block only while the candle being traded is open
  return ATQ.some(b => b.a === a && b.tf === tf && b.tg !== tg && now < b.tg + st);
}
const ENTRY_PRE = 1000, ENTRY_WIN = 5000;                          // entry: send 1 s before the opening, still valid 5 s after
function entryTg(now) {                                           // the entry candle counts from the scan time: Next = the next opening
  const st = (S.tf || 1) * 60000;
  return (Math.floor(now / st) + (S.lead || 1)) * st;
}
function scan() {
  const a = cur(), st = S.tf * 60000, now = srv();
  lastB = Math.floor(now / st);
  if (!a) { LV = null; lastB = -1; return draw(); }
  if (isBlacklisted(a)) { LV = { a, mk: 'This pair is blacklisted: signal skipped.' }; lastB = -1; return draw(); }
  if (!DB[a] && !BARS[a]) { LV = null; lastB = -1; reqHist(a); return draw(); }   // fetch chart history immediately instead of waiting
  resolveAll();
  const c = closed(a, S.tf);
  if (c.length < 60) { LV = { wait: c.length, a }; lastB = -1; reqHist(a); return draw(); }
  const v = verdict(analyze(c));
  const tg = entryTg(now);                                          // next opening counted from the scan time, never the candle already open
  const stale = now - (AS[a] || 0) > 20000;
  const bz = signalBlocked(a, S.tf, tg, now);
  LV = { a, v, tg, hz: S.lead || 1, at: now, mk: stale ? 'No live ticks from the broker (market closed or feed paused). Signal not valid.' : bz ? 'A previous signal is still running (gale cycle): this one is skipped.' : '' };
  if (v.d && !LV.mk) { logSig(a, v, tg); if (S.auto) beep(); }
  draw();
}
const BT_CANDLES = 300, BT_MIN_BARS = 90;                         // bounded backtest window so scoring every pair stays responsive
function backtestStats(c, lead = S.lead || 1, sm = !!S.sg) {
  if (!c || c.length < BT_MIN_BARS) return null;
  const w = c.length > BT_CANDLES ? c.slice(-BT_CANDLES) : c, py = (+S.pay || 0) / 100;
  const vc = [], vd = i => vc[i] || (vc[i] = verdict(analyze(w.slice(Math.max(0, i - 199), i + 1))));   // each candle is analysed once, shared by every line
  let n = 0, e0 = 0, wg = 0, L = 0, net = 0, sk = 0;
  for (let i = 60; i < w.length - lead - 1; i++) {                 // count from the scan time: the scan runs after the signal candle closes
    const v = vd(i); if (!v.d) continue;
    let j = i + lead + 1, lost = 0, res = null, used = i, dir = v.d, j0 = 0;
    for (let k = 0; k <= S.gale; k++) {
      if (k > 0 && sm) { const dc = smartGale(w.slice(Math.max(0, j - 200), j), dir, w.slice(Math.max(0, j0 - 200), j0)); if (dc.act === 'skip') { res = 's'; break; } dir = dc.d; }
      while (j < w.length && w[j].c === w[j].o) j++;
      if (j >= w.length) { res = 'x'; break; }
      used = j; if (k === 0) j0 = j; const s = S.stake * Math.pow(S.mult, k);
      if (dir * (w[j].c - w[j].o) > 0) { res = k; net += s * py - lost; break; }
      lost += s; j++;
    }
    if (res === 'x') break;
    n++; if (res === 's') { sk++; net -= lost; } else if (res === null) { L++; net -= lost; } else if (res === 0) e0++; else wg++;
    i = used;
  }
  return { n, e0, wg, sk, L, net: +net.toFixed(2), winPct: n ? +(e0 / n * 100).toFixed(1) : null };
}
const btSig = () => [S.tf, S.lead, S.gale, S.minq, S.xst ? 1 : 0, S.x7 ? 1 : 0, S.x20 ? 1 : 0, S.sg ? 1 : 0, S.stake, S.mult, S.pay].join('|');
function btPct(code) {                                            // per-pair entry-win rate, cached until a new candle or a settings change
  const c = closed(code, S.tf), last = c.length ? c[c.length - 1].t : 0, key = code + '|' + S.tf, sig = btSig(), prev = BT[key];
  if (prev && prev.last === last && prev.sig === sig) return prev;
  const r = backtestStats(c), out = BT[key] = { last, sig, winPct: r ? r.winPct : null, n: r ? r.n : 0, net: r ? r.net : 0 };
  return out;
}
const btOk = r => { const m = +S.btMin || 0; return !m || !!(r && r.bt && r.bt.winPct != null && r.bt.winPct >= m); };
function bt() {
  const a = cur(), c = a ? closed(a, S.tf) : [];
  if (c.length < BT_MIN_BARS) return 'Not enough candles yet (' + c.length + '/' + BT_MIN_BARS + '). Keep the page open to collect more.';
  const lines = [...new Set([1, S.lead])].map(l => [l, !!S.sg]).concat([[S.lead, !S.sg]]);   // + the opposite smart-gale setting, to compare
  return lines.map(([lead, sm]) => {
    const r = backtestStats(c, lead, sm), nm = ['', 'Next candle', '2nd next candle', '3rd next candle'][lead], tag = sm ? 'Smart gale ON' : 'Smart gale OFF';
    return r && r.n ? `<b>${nm}</b> [${tag}]: ${r.n} signals · 1st ${r.e0} · gale ${r.wg} · S ${r.sk} · L ${r.L} · entry wins ${r.winPct.toFixed(1)}% · net ${sg(r.net)}` : `${nm} [${tag}]: no signals`;
  }).join('<br>') + `<br>Break-even entry win rate ${be()}% · ${c.length} candles`;
}

/* ---------- panel ---------- */
function gale() {
  const st = S.tf * 60000, p = S.pay / 100; let lost = 0, h = '';
  for (let k = 0; k <= S.gale; k++) {
    const s = S.stake * Math.pow(S.mult, k);
    h += `<div><b>${k ? 'G' + k : 'Entry'}</b><br>${fm(LV.tg + k * st)}<br>${s.toFixed(2)}<br><span class=up>+${(s * p - lost).toFixed(2)}</span></div>`; lost += s;
  }
  return h + `<div><b>Risk</b><br>&nbsp;<br>&nbsp;<br><span class=dn>${lost.toFixed(2)}</span></div>`;
}
function draw() {
  if (!sh) return;
  const L = LV, sc = $('#sc'), scv = $('#scv'), scm = $('#scm'), sig = $('#sig');
  if (!L) {
    scv.textContent = '--'; sc.style.setProperty('--p', 0); sc.style.setProperty('--rc', 'var(--ac)');
    scm.textContent = nT ? 'Press Scan now' : 'Waiting for broker data';
    sig.textContent = '–'; sig.className = 'pill';
    $('#pt').innerHTML = ''; $('#gl').innerHTML = ''; $('#glc').hidden = true;
  } else if (L.wait !== undefined) {
    scv.textContent = '--'; sc.style.setProperty('--p', 0); sc.style.setProperty('--rc', 'var(--ac)');
    scm.textContent = `${L.wait}/60 closed candles`;
    sig.textContent = '–'; sig.className = 'pill';
    $('#nt').textContent = `Collecting broker data: ${L.wait}/60 closed candles`;
    $('#pt').innerHTML = ''; $('#gl').innerHTML = ''; $('#glc').hidden = true;
  } else {
    const d = L.mk ? 0 : L.v.d;
    scv.innerHTML = `${L.v.conf}<small>/100</small>`;
    sc.style.setProperty('--p', L.v.conf);
    sc.style.setProperty('--rc', d > 0 ? 'var(--up)' : d < 0 ? 'var(--dn)' : 'var(--ac)');
    sig.textContent = d ? `${d > 0 ? 'BUY' : 'SELL'} · ${L.v.q}` : 'NO TRADE';
    sig.className = 'pill ' + (d > 0 ? 'up' : d < 0 ? 'dn' : '');
    scm.textContent = `${(CAT[L.a] && CAT[L.a].label) || L.a} · ${S.tf} min`;
    $('#nt').textContent = L.mk || '';
    $('#pt').innerHTML = L.v.f.map(x => `<span class="${x.v > 0 ? 'up' : 'dn'}">${x.n}</span>`).join('');
    const g = d ? gale() : ''; $('#glc').hidden = !g; $('#gl').innerHTML = g;
  }
  const cp = $('#cp'); if (cp) cp.hidden = !(L && L.v && L.v.d && !L.mk);
  $('#ra').textContent = cur() || '-'; $('#rt').textContent = S.tf + ' MIN'; $('#rp').textContent = S.pay + '%';
  $('#be').textContent = be() + '%'; $('#agr').textContent = L && L.v ? L.v.agree : '-';
  const R = S.jr.filter(e => e.r && e.r !== '?'), n = k => R.filter(e => e.r === k).length;
  const pl = R.reduce((a, e) => a + (e.pl || 0), 0), ng = R.reduce((a, e) => a + (e.r === 'W' ? e.st * e.py / 100 : -e.st), 0);
  const L20 = R.slice(-20), one = L20.length >= 10 && (L20.every(e => e.d > 0) || L20.every(e => e.d < 0));
  $('#st2').innerHTML = `Resolved ${R.length} · entry wins ${R.length ? (n('W') / R.length * 100).toFixed(1) : '-'}% (break-even ${be()}%)<br>W ${n('W')} · G1 ${n('G1')} · G2 ${n('G2')} · L ${n('L')}<br>Net with gale <b class=${pl >= 0 ? 'up' : 'dn'}>${sg(pl)}</b> · without gale <b class=${ng >= 0 ? 'up' : 'dn'}>${sg(ng)}</b>` +
    (one ? '<br><b class=dn>Warning: your recent signals all point the same way. The result mostly reflects the trend, not skill.</b>' : '');
  const vis = S.jr.filter(e => !jrClearedAt || (e.lg || 0) > jrClearedAt);
  $('#jl').innerHTML = vis.slice(-8).reverse().map(jrRow).join('') || '<div class=m>No signals on screen.</div>';
  drawJBook(); drawGD(); drawBlacklist();
  chart(cur() ? closed(cur(), S.tf) : []);
}
function drawBlacklist() {
  if (!sh) return;
  const card = $('#blcard'); if (card) card.hidden = !S.showBlacklist;
  const bl = S.blacklist || [], blst = $('#blst');
  if (blst) blst.innerHTML = bl.length ? bl.map(c => {
    const label = (CAT[c] || {}).label || c;
    return `<div class="r" style="justify-content:space-between;align-items:center"><span>${label}</span><button class=solid data-a=blrem data-c="${c}" title="Remove"><svg class=ic><use href="#i-trash"/></svg></button></div>`;
  }).join('') : '<div class=m>No blacklisted pairs.</div>';
  const drop = $('#bldrop'); if (drop) {
    drop.innerHTML = '<option value="">Select pair to blacklist...</option>' + Object.keys(CAT).filter(c => !isBlacklisted(c)).sort().map(c => `<option value="${c}">${(CAT[c] || {}).label || c}</option>`).join('');
  }
}
function drawGD() {                                              // the gale call for the live cycle (or the plan when auto trade is off)
  if (!sh) return;
  const card = $('#gdc'); if (!card) return;
  const now = srv();
  const live = S.ab ? (AT.st ? [AT] : []).concat(ATQ).filter(x => x && x.a && !x.done) : [];
  const keys = new Set(live.map(x => x.a + '|' + x.tf + '|' + x.tg0));
  let e = null;
  S.jr.forEach(j => {
    if (!j.nx || now >= j.nx.ts + j.tf * 60000) return;
    if (j.nx.act !== 'skip') {
      if (j.r || (j.ev || []).some(y => y.k === j.nx.k)) return;   // resolved or the candle was already judged
      if (S.ab && !keys.has(j.a + '|' + j.tf + '|' + j.tg)) return; // auto trade on: only the live cycle
    }
    if (!e || j.nx.ts > e.nx.ts) e = j;
  });
  if (e && jrClearedAt && (e.lg || 0) <= jrClearedAt) e = null;    // same filter as the Recent list
  card.hidden = !e; if (!e) return;
  const x = e.nx, label = (CAT[e.a] && CAT[e.a].label) || e.a;
  const tick = AS[e.a] ? now - AS[e.a] : null, fed = feedLive(e.a);
  const smNote = (e.sm ? 1 : 0) !== (S.sg ? 1 : 0) ? ' · cycle armed with Smart gale ' + (e.sm ? 'ON' : 'OFF') : '';
  if (S.ab && ATRUN.stopped) { $('#gdv').innerHTML = `<b class=am>G${x.k} · stopped</b><br><small>${label} · ${ATRUN.why}</small>`; return; }
  if (!S.ab) { $('#gdv').innerHTML = `<b class=${x.d > 0 ? 'up' : 'dn'}>G${x.k} · ${x.d > 0 ? 'BUY' : 'SELL'} · ${x.s.toFixed(2)} · ${fm(x.ts)}</b><br><small>${label} · plan only (Auto trade off)${smNote}</small>`; return; }
  if (!fed) { $('#gdv').innerHTML = `<b class=am>G${x.k} · NO ORDER</b><br><small>${label} · ${tick == null ? 'no ticks yet' : 'no live ticks — feed paused (' + Math.round(tick / 1000) + 's)'}. Not placed.</small>`; return; }
  const msg = !e.sm ? 'Gale in the same direction (smart gale is off).' : x.act === 'skip' ? 'Trend unclear: skip this gale (insurance). Do not double the stake.' : x.act === 'flip' ? 'Trend changed: rollover, gale in the opposite direction.' : 'Trend confirmed: gale in the same direction.';
  $('#gdv').innerHTML = x.act === 'skip' ? `<b class=am>G${x.k} · 🛡 NO TRADE</b><br><small>${label} · ${msg}</small>` :
    `<b class=${x.d > 0 ? 'up' : 'dn'}>G${x.k} · ${x.d > 0 ? 'BUY' : 'SELL'} · ${x.s.toFixed(2)} · ${fm(x.ts)}</b><br><small>${label} · ${msg}${smNote}</small>`;
}
function sigText(code, v, tg) {                                  // plain-text signal, used by the Signal and Market copy buttons
  const label = (((CAT[code] && CAT[code].label) || code) + '').replace(/\//g, '');
  const q = v.q ? v.q.charAt(0).toUpperCase() + v.q.slice(1) : '';
  const lines = [
    `${label} · ${S.pay}% · ${S.tf} min`,
    `${v.d > 0 ? '🟢' : '🔴'} ${v.d > 0 ? 'BUY' : 'SELL'} · ${q}`,
    `Score ${v.conf}/100 · agreement ${v.agree}`,
    '',
    `Entry: ${fm(tg)}`
  ];
  for (let k = 1; k <= (+S.gale || 0); k++) lines.push(`G${k}: ${fm(tg + k * S.tf * 60000)}`);
  return lines.join('\n');
}
function copyText(txt, btn) {
  const done = ok => { if (!btn) return; btn.classList.toggle('ok', ok); setTimeout(() => btn.classList.remove('ok'), 1200); };
  const fallback = () => {
    const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { }
    ta.remove(); done(ok);
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => done(true), fallback);
    else fallback();
  } catch (e) { fallback(); }
}
function copySig() {                                             // copy the displayed signal
  const L = LV;
  if (!L || !L.v || !L.v.d || L.mk) return;
  copyText(sigText(L.a, L.v, L.tg), $('#cp'));
}
function copyMkt(code, btn) {                                    // copy a market row's signal without opening the detail
  const r = SCAN.res[code];
  if (!r || !r.v || !r.v.d) return;
  const tg = r.tg || entryTg(srv());
  copyText(sigText(code, r.v, tg), btn);
}
function chart(c) {                                              // candles + FVGs + EMA 9 (same drawing language as the app)
  const cv = sh && $('#cv');
  if (!cv) return;
  const x = cv.getContext('2d'), r = devicePixelRatio || 1;
  const W = cv.width = (cv.clientWidth || 0) * r;
  if (!W) return;
  const H = cv.height = 170 * r;
  x.clearRect(0, 0, W, H);
  if (!c || !c.length) return;
  const v = c.slice(-60), o = c.length - v.length;
  const hi = Math.max(...v.map(a => a.h)), lo = Math.min(...v.map(a => a.l));
  const sx = W / v.length, y = p => H - (p - lo) / ((hi - lo) || 1) * (H - 16 * r) - 8 * r;
  fvgs(c).forEach(g => {
    if (g.i < o) return;
    const X = (g.i - o) * sx;
    x.fillStyle = g.k > 0 ? '#34d39922' : '#ff6b7022';
    x.fillRect(X, y(g.hi), W - X, Math.max(0, y(g.lo) - y(g.hi)));
  });
  x.lineWidth = Math.max(1, r);
  v.forEach((a, i) => {
    const cx = i * sx + sx / 2;
    x.strokeStyle = x.fillStyle = a.c >= a.o ? '#34d399' : '#ff6b70';
    x.beginPath(); x.moveTo(cx, y(a.h)); x.lineTo(cx, y(a.l)); x.stroke();
    x.fillRect(cx - sx * .3, Math.min(y(a.o), y(a.c)), Math.max(1, sx * .6), Math.max(1, Math.abs(y(a.o) - y(a.c))));
  });
  if (c.length > 1) {
    x.strokeStyle = '#f0b429'; x.beginPath();
    ema(c, 9).slice(-60).forEach((p, i) => i ? x.lineTo(i * sx + sx / 2, y(p)) : x.moveTo(sx / 2, y(p)));
    x.stroke();
  }
}
function updateTzOpt() {
  const el = sh && sh.querySelector('select[data-k="tz"] option[value="auto"]');
  if (!el) return;
  const det = tzOffMin !== null ? fmtOff(tzOffMin) : tzIana ? fmtOff(ianaOffsetMin(tzIana) || 0) : fmtOff(-new Date().getTimezoneOffset()) + ' · local';
  el.textContent = 'Auto (' + det + ')';
}
function ui() {
  const s = srv(), st = S.tf * 60000, a = cur(), hasBar = !!BARS[a] && BARS[a].m.size > 0, live = nT || hasBar;
  const tzEvery = tzOffMin !== null ? 60000 : tzTries < 6 ? 3000 : 30000;           // probe the page less and less often
  if (Date.now() - lastTzCheck > tzEvery) { lastTzCheck = Date.now(); tzTries++; if (detectBrokerTz(tzTries <= 3 || tzTries % 10 === 0)) { updateTzOpt(); draw(); } }
  $('#st').textContent = live ? '● ' + (a || '…') : '● no data';
  $('#st').className = 'b' + (live ? '' : ' w');
  if (!live && Date.now() - t0 > 12000) $('#nt').textContent = 'No broker data seen yet. Reload this tab once (the extension must load before the page). Events seen: ' + ([...evs].slice(0, 6).join(', ') || 'none');
  let left = st - s % st, lab = 'Next candle in', cls = 'm';
  if (LV && LV.v && LV.v.d && !LV.mk) {
    const l2 = LV.tg - s, side = LV.v.d > 0 ? 'BUY' : 'SELL';
    if (l2 > 0) { left = l2; lab = `Enter ${side} · ${fm(LV.tg)}`; cls = LV.v.d > 0 ? 'up' : 'dn'; }
    else if (l2 > -ENTRY_WIN) { left = 0; lab = `Enter ${side} now`; cls = LV.v.d > 0 ? 'up' : 'dn'; }
    else lab = 'Signal expired: wait for the next scan';
  }
  const q = Math.ceil(left / 1000), tot = (LV && LV.v && LV.tg - s > 0 && left < LV.tg - s + 1) ? Math.max(1000, LV.tg - LV.at) : st;
  $('#cd').textContent = mmss(q);
  $('#lb').textContent = lab; $('#lb').className = cls;
  const cdb = $('#cdb'); if (cdb) cdb.style.width = Math.min(100, Math.max(0, 100 - left / tot * 100)) + '%';
  const clk = $('#clk'); if (clk) clk.textContent = fm(s) + ' · ' + fmtOff(tzMin(s));
  drawGD();
  const tfs = $('#tfs'); if (tfs) tfs.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.tf === S.tf));
  const payMin = +S.pay || 0; const payOk = c => !!(CAT[c] && CAT[c].pay > payMin);
  let codes = Object.keys(CAT).filter(c => CAT[c].pay >= payMin);
  if (S.asset !== 'auto' && S.asset in CAT && !codes.includes(S.asset)) codes.push(S.asset);
  codes.sort((x, y) => CAT[x].label.localeCompare(CAT[y].label));
  const ck = codes.join() + '|' + payMin, sel = $('#as');
  if (ck !== optKey) {                                            // rebuild when the pair set or payout filter changes
    optKey = ck; selLock++;
    sel.innerHTML = '<option value=auto>Auto · ' + (act || '…') + '</option>' + codes.map(c => `<option value="${c}">${CAT[c].label} · ${CAT[c].pay}%</option>`).join('');
    selLock--;
  } else if (sel.options[0]) sel.options[0].textContent = 'Auto · ' + (act || '…');
  if (sawChafor && Object.keys(CAT).length && S.asset !== 'auto' && S.asset !== act && !(S.asset in CAT)) { S.asset = 'auto'; save(); }
  const want = S.asset === 'auto' ? 'auto' : (S.asset in CAT || S.asset === act) ? S.asset : 'auto';
  if (sel.value !== want) { selLock++; sel.value = want; selLock--; }
  if (!swDone && sawChafor && S.asset !== 'auto' && act) {            // re-apply the saved pair once on load
    if (S.asset === act) swDone = true;
    else if (S.asset in CAT) { swDone = true; switchAsset(S.asset); }
  }
  if ((S.auto || S.ab) && (nT || hasBar) && a) { const b = Math.floor(s / st); if (b !== lastB && s % st >= 1500) scan(); }
  else if (S.jr.some(e => !e.r) && s % st >= 1500 && s % st < 2500) { resolveAll(); draw(); }
  if (SCAN.hit && !SCAN.on && !SCAN.busy) {
    const mb = Math.floor(s / st);
    if (mb !== mktB && s % st >= 1500) {
      mktB = mb; mktNote = ''; SCAN.on = true; SCAN.hit = false; SCAN.i = 0; SCAN.round++;
      SCAN.res = Object.fromEntries(Object.entries(SCAN.res).filter(([, r]) => r.tg && r.tg + ENTRY_WIN >= s));   // keep rows whose entry window is still open
      drawMkt(); scanStep();
    }
  }
  if (!tfSynced && document.querySelector('.items__link--chart-type')) { tfSynced = true; chartTf(S.tf); }
  p2pTick();
  autoTrade();
  subsCleanup();
  journalTick();
  const w = $('#abw');
  if (w) {
    if (!S.ab) w.textContent = '';
    else {
      const pl = sg(atNet());
      w.textContent = ATRUN.stopped ? 'Auto trade stopped: ' + ATRUN.why + ' · P/L ' + pl
        : (AT.msg ? 'Auto trade: ' + AT.msg : (accDemo() ? 'Auto trade armed (demo account).' : 'Auto trade armed — LIVE account, real money!')) + ' · P/L ' + pl;
    }
    w.className = !accDemo() ? 'dn' : 'm';
  }
}
const norm = s => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
function setNative(el, v) { const d = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value'); if (d && d.set) d.set.call(el, v); else el.value = v; }
function findRow(label) {
  const want = norm(label), list = [...document.querySelectorAll('.drop-down-modal--quotes-list a.alist__link')];
  return list.find(a => norm((a.querySelector('.alist__label') || {}).textContent) === want)
    || list.find(a => norm(a.textContent).startsWith(want)) || null;
}
function wrapOf(sel) { const m = document.querySelector(sel); return m && m.closest('.drop-down-modal-wrap'); }
function pickerShow() { const w = wrapOf('.drop-down-modal--quotes-list'); if (w) w.style.display = ''; }
function pickerHide() { const w = wrapOf('.drop-down-modal--quotes-list'); if (w) w.style.display = 'none'; }
function tfShow() { const w = wrapOf('.drop-down-modal--chart-type'); if (w) w.style.display = ''; }
function tfHide() { const w = wrapOf('.drop-down-modal--chart-type'); if (w) w.style.display = 'none'; }
function chartTf(tf) {                                             // keep the broker chart's timeframe in step with the bot
  const link = document.querySelector('.items__link--chart-type');
  if (!link) return;
  const label = 'M' + tf, cur = link.querySelector('.counter__icon');
  if (cur && cur.textContent.trim() === label) return;
  tfShow();
  const pick = () => {
    const block = document.querySelector('.drop-down-modal--chart-type .time-frames-block');
    if (!block) return false;
    const a = [...block.querySelectorAll('a')].find(x => (x.textContent || '').trim() === label);
    if (!a) return false;
    a.click(); setTimeout(tfHide, 40); return true;
  };
  if (!pick() && !link.classList.contains('active')) link.click();
  let n = 0;
  const step = () => { if (pick()) return; if (++n >= 20) { tfHide(); return; } setTimeout(step, 120); };
  setTimeout(step, 200);
}
function tryClick(label, code) {
  const a = findRow(label);
  if (a) {
    a.click(); setTimeout(pickerHide, 40); setTimeout(() => chartTf(S.tf), 1400);
    if (code) setTimeout(() => { if (closed(code, S.tf).length < 90) reqHist(code, true); }, 350);
    return true;
  }
  const inp = document.querySelector('.drop-down-modal--quotes-list input.search__field') || document.querySelector('input.search__field');
  if (inp) {                                                     // search the base name (a trailing "OTC" breaks the filter)
    const q = label.replace(/\s+OTC$/i, '').trim() || label;
    if (inp.dataset.gsb !== q) { inp.dataset.gsb = q; setNative(inp, q); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  return false;
}
function switchSocket(code) {                                  // fallback: socket-only switch (feed moves, drawing does not)
  const old = act;
  try { window.postMessage({ gsbCmd: 'switch', code, old: old && old !== code ? old : '', time: Math.floor(srv() / 1000), offset: histOff(), index: Date.now() }, '*'); } catch (e) { }
}
function switchAsset(code, keepLV = false) {                   // asked by the user: move the broker chart (click the picker row, socket fallback)
  if (!keepLV) { LV = null; lastB = -1; draw(); }
  pickerShow();
  const label = CAT[code] && CAT[code].label;
  if (!label) { switchSocket(code); return; }
  if (tryClick(label, code)) return;
  const root = document.querySelector('a.pair-number-wrap');
  if (!root) { switchSocket(code); return; }
  if (!document.querySelector('.drop-down-modal--quotes-list')) root.click();
  let n = 0;
  const step = () => { if (tryClick(label, code)) return; if (++n >= 30) { switchSocket(code); return; } setTimeout(step, 120); };
  setTimeout(step, 250);
}
function accDemo() { try { const t = (document.querySelector('.right-block__item') || {}).textContent || ''; return /demo/i.test(t) ? 1 : 0; } catch (e) { return 0; } }
function placeOrder(asset, dir, amount) {
  const id = Date.now() % 100000000;                            // echoed back by the broker as requestId
  try { window.postMessage({ gsbCmd: 'order', code: asset, amount: +amount.toFixed(2), action: dir > 0 ? 'call' : 'put', isDemo: accDemo(), id }, '*'); } catch (e) { }
  return id;
}
function jrNet() { return S.jr.reduce((a, e) => a + (e.r && e.r !== '?' ? (e.pl || 0) : 0), 0); }
function atNet() { return jrNet() - ATRUN.base; }                          // auto-trade session P/L since it was switched on
function atSessionStart() {
  const R = S.jr.filter(e => e.r && e.r !== '?');
  ATRUN.base = R.reduce((a, e) => a + (e.pl || 0), 0);
  ATRUN.baseN = R.length; ATRUN.stopped = false; ATRUN.why = '';
}
function atLimit() {                                                       // true once a stop-on-loss/profit target is reached
  if (!S.ab) return false;
  const pl = atNet(), loss = +S.slLoss || 0, profit = +S.slProfit || 0;
  if (loss > 0 && pl <= -loss) { ATRUN.stopped = true; ATRUN.why = 'loss limit ' + loss.toFixed(2) + ' hit'; }
  else if (profit > 0 && pl >= profit) { ATRUN.stopped = true; ATRUN.why = 'profit target ' + profit.toFixed(2) + ' hit'; }
  return ATRUN.stopped;
}
function cycleDone() {
  const done = AT && AT.a;
  AT = ATQ.length ? ATQ.shift() : { a: '', tf: 0, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' };
  if (done) dropSub(done);                                       // release the pair's subscription once its cycle is over
}
function armTrade(a, d, tg, g = S.gale, stake = S.stake, mult = S.mult, sm = S.sg ? 1 : 0) {
  if (!a || !d || S.tf !== 1) return;
  if (ATRUN.stopped || atLimit()) return;                                  // a stop target is in force: never arm a new trade
  if ((+S.maxTrade || 0) > 0 && (AT.st ? 1 : 0) + ATQ.length >= +S.maxTrade) return;   // cap on trades armed/queued at once
  if ((AT.st && AT.a === a && AT.tf === 1 && AT.tg === tg) || ATQ.some(b => b.a === a && b.tf === 1 && b.tg === tg)) return;
  ensureSub(a);                                                  // stream the traded pair so its entry/gale candles form off-chart
  const b = { a, tf: 1, d, k: 0, g: Math.max(0, Number(g) || 0), stake: Number(stake) || S.stake, mult: Number(mult) || S.mult, sm: sm ? 1 : 0, tg0: tg, tg, st: 'armed', rf: 0, msg: `Armed ${d > 0 ? 'CALL' : 'PUT'} ${a} @ ${fm(tg)}` };
  if (!AT.st) AT = b; else ATQ.push(b);
}
function armPending(now) {
  if (!S.ab || S.tf !== 1) return;
  let changed = false;
  S.jr.forEach(e => {
    if (e.r || e.sent || e.tf !== 1 || !e.d) return;
    if (e.tg < now - 60000) { e.sent = true; changed = true; return; }
    if ((AT.st && AT.a === e.a && AT.tf === 1 && AT.tg === e.tg) || ATQ.some(b => b.a === e.a && b.tf === 1 && b.tg === e.tg)) return;
    armTrade(e.a, e.d, e.tg, e.g, e.st, e.mu, e.sm);
  });
  if (changed) save();
}
function feedLive(a) {                                           // broker feed is healthy if the socket or this pair ticked recently
  const t = srv();
  return t - lastMax <= 20000 || (!!a && t - (AS[a] || 0) <= 20000);
}
function stepTrade(b, now, primary) {
  if (b.st === 'armed') {
    const win = b.k > 0 ? 10000 : ENTRY_WIN;                       // entry may be a few seconds late, a gale follows a loss
    const pre = b.k > 0 ? 0 : ENTRY_PRE;                           // the entry is sent just before the candle opens
    const live = feedLive(b.a);                                    // the broker socket or this pair has recent data
    if (now >= b.tg - pre && now < b.tg + win) {
      if (!live) {                                                 // never send an order on a stale feed: wait for a tick
        if (primary && b.k > 0) AT.msg = `waiting for live ticks (G${b.k})`;
        return;
      }
      const amount = b.stake * Math.pow(b.mult, b.k);
      const rid = placeOrder(b.a, b.d, amount);
      ensureSub(b.a);                                              // keep the pair streaming while its cycle is live
      const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0 && !x.r);
      if (je) {
        if (b.k === 0 && je.pk == null) { je.ev = []; je.nx = undefined; }   // first real order: drop any journal-only simulation
        je.sent = true; je.pk = b.k; je.rid = rid; save();
      }
      b.rid = rid; b.res = null; b.hr = null;
      b.st = 'placed'; b.msg = `${b.d > 0 ? 'CALL' : 'PUT'} ${amount.toFixed(2)} @ ${fm(b.tg)}${b.k ? ' · gale ' + b.k : ''}`;
    } else if (now > b.tg + win + 5000) {
      const stale = !live, label = (b.k ? 'G' + b.k : 'entry');
      const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0 && !x.r);
      if (je) {
        je.mr = stale ? 'feed paused' : 'window missed';
        if (b.k > 0) { je.miss = b.k; save(); resolveAll(); }       // a gale that was never placed: close it now so it stops blocking the pair
        else { je.sent = true; je.r = '?'; je.pl = 0; save(); }     // the entry itself was never placed: nothing was traded
      }
      if (primary) { cycleDone(); AT.msg = `${label} not placed — ${je && je.mr ? je.mr : (stale ? 'feed paused' : 'window missed')}`; } else b.done = true;
    }
    return;
  }
  if (b.st === 'placed') {
    const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0);
    if (b.res) {                                                   // the broker settled this order: trust it over candles
      const r = b.res; b.res = null;
      if (r.win) {
        if (je) { je.r = b.k ? 'G' + b.k : 'W'; je.pl = je.bpl; je.broker = 1; save(); }
        if (primary) { cycleDone(); if (!AT.st) AT.msg = 'won'; } else b.done = true;
        return;
      }
      if (b.k < b.g) {                                             // loss: gale k+1, direction from whatever candles exist
        if (ATRUN.stopped) { if (je) { je.r = 'L'; je.pl = je.bpl; save(); } if (primary) { cycleDone(); if (!AT.st) AT.msg = 'stopped: ' + ATRUN.why; } else b.done = true; return; }
        const nextTs = b.tg + b.tf * 60000, cs = closed(b.a, b.tf);
        let dec = (b.sm && cs.length) ? galeDecision(cs, b.d, b.tg0, nextTs) : { act: 'same', d: b.d };
        if (dec.act === 'skip') { if (je) { je.r = 'L'; je.pl = je.bpl; save(); } if (primary) { cycleDone(); if (!AT.st) AT.msg = 'smart gale: gale skipped (insurance)'; } else b.done = true; return; }
        if (dec.act === 'flip') b.d = dec.d;
        b.k++; b.tg = nextTs; b.st = 'armed'; b.rid = null; b.hr = null;
        if (je) { je.nx = { k: b.k, ts: b.tg, act: dec.act, d: b.d, s: +(b.stake * Math.pow(b.mult, b.k)).toFixed(2), conf: 0 }; save(); }
        b.msg = `Gale ${b.k} armed ${b.d > 0 ? 'CALL' : 'PUT'} @ ${fm(b.tg)}${dec.act === 'flip' ? ' (rollover)' : ''}`;
        return;
      }
      if (je) { je.r = 'L'; je.pl = je.bpl; save(); }              // cap reached: the cycle lost
      if (primary) { cycleDone(); if (!AT.st) AT.msg = 'lost: gale cap'; } else b.done = true;
      return;
    }
    const c = judgeCandle(b.a, b.tf, b.tg);
    if (!c) {
      const win = Math.max(180000, (b.g + 2) * b.tf * 60000 + 30000);   // keep judging for up to 3 min (or the full gale span)
      b.hr = b.hr || { n: 0, t: 0 };
      if (b.hr.n < 4 && now - b.hr.t > 35000 && reqHist(b.a, true)) { b.hr.n++; b.hr.t = now; }   // bounded graph-history refresh
      if (now > b.tg + win) {                                     // still no candle: stop waiting so the queue can advance
        if (je) { je.r = '?'; je.pl = 0; save(); }
        if (primary) { cycleDone(); AT.msg = 'no candle within 3 min · continuing'; } else b.done = true;
      }
      return;
    }
    if (c.c === c.o) { if (++b.rf > 3) { if (primary) cycleDone(); else b.done = true; return; } b.tg += b.tf * 60000; b.st = 'armed'; b.hr = null; return; }
    if (b.d * (c.c - c.o) > 0) { if (primary) { cycleDone(); if (!AT.st) AT.msg = 'won'; } else b.done = true; return; }
    if (b.k < b.g) {                                               // lost: gale k+1, never more than the cap saved with the signal
      if (ATRUN.stopped) { if (primary) { cycleDone(); if (!AT.st) AT.msg = 'stopped: ' + ATRUN.why; } else b.done = true; return; }   // stop target hit: never double down
      const nextTs = b.tg + b.tf * 60000;
      if (je && (je.r === '?' || je.sk || (je.ev || []).some(x => x.k === b.k + 1))) { if (primary) cycleDone(); else b.done = true; return; }   // never place a gale the journal already recorded (unresolved, skipped, or its candle already judged)
      const cs = closed(b.a, b.tf);
      let dec;                                                     // share the journal's decision (resolveAll runs first) so the order and the record always agree
      if (b.sm) dec = (je && je.nx && je.nx.k === b.k + 1) ? { act: je.nx.act, d: je.nx.d } : galeDecision(cs, b.d, b.tg0, nextTs);
      else dec = { act: 'same', d: b.d };
      if (dec.act === 'skip') {                                    // smart gale insurance: do not double into an unclear trend
        if (primary) { cycleDone(); if (!AT.st) AT.msg = 'smart gale: gale skipped (insurance)'; } else b.done = true;
        return;
      }
      if (dec.act === 'flip') b.d = dec.d;                         // smart gale rollover: the trend turned, gale on the other side
      b.k++; b.tg = nextTs; b.st = 'armed'; b.hr = null;
      b.msg = `Gale ${b.k} armed ${b.d > 0 ? 'CALL' : 'PUT'} @ ${fm(b.tg)}${dec.act === 'flip' ? ' (rollover)' : ''}`;
    } else { if (primary) cycleDone(); else b.done = true; }
  }
}
function autoTrade() {                                           // place the entry at the scheduled candle, then gale on losses
  if (!S.ab) { ATQ = []; if (AT.st) cycleDone(); ATRUN.stopped = false; ATRUN.why = ''; saveAT(); return; }
  if (S.tf !== 1) { ATQ = []; if (AT.st) cycleDone(); AT.msg = '1-min only on this page'; saveAT(); return; }
  const now = srv();
  if (AT.st || ATQ.length) resolveAll();                         // resolve closed candles first so stepTrade reads the journal's gale decision
  if (atLimit()) {                                               // stop-on-loss / stop-on-profit reached
    ATQ = [];                                                    // drop trades that were armed but not placed yet
    if (AT.st === 'armed') cycleDone();                          // do not place an entry after the stop line is hit
  } else {
    armPending(now);
    if (!AT.st && LV && LV.v && LV.v.d && !LV.mk && cur()) armTrade(cur(), LV.v.d, LV.tg);
  }
  if (AT.st) stepTrade(AT, now, true);
  if (ATQ.length) { ATQ.forEach(b => stepTrade(b, now, false)); ATQ = ATQ.filter(b => !b.done); if (!AT.st && ATQ.length) AT = ATQ.shift(); }
  if (AT.st) ensureSub(AT.a);                                    // restored cycles re-subscribe after a reload
  ATQ.forEach(b => ensureSub(b.a));
  saveAT();                                                      // persist the schedule so a reload or tab wake does not lose it
}
const payOk = c => !!(CAT[c] && CAT[c].pay >= (+S.pay || 0));
const isBlacklisted = code => S.blacklist && S.blacklist.includes(code);
const addBlacklist = code => { if (code && !S.blacklist.includes(code)) { S.blacklist.push(code); save(); } };
const removeBlacklist = code => { const i = S.blacklist.indexOf(code); if (i >= 0) { S.blacklist.splice(i, 1); } S.blMute = S.blMute || {}; S.blMute[code] = 1; save(); };
const clearBlacklist = () => { S.blMute = S.blMute || {}; (S.blacklist || []).forEach(c => S.blMute[c] = 1); S.blacklist = []; save(); };
function analyzeBlacklist() {
  if (!S.autoBlacklist || !S.jr.length) return;
  S.blMute = S.blMute || {};
  const now = srv(), windowMs = (+S.blacklistWindow || 60) * 60000, threshold = 3;
  const byPair = {};
  S.jr.forEach(e => {
    if (!e.r || e.r === '?' || (e.lg || 0) < now - windowMs) return;
    (byPair[e.a] = byPair[e.a] || []).push(e);
  });
  Object.entries(byPair).forEach(([code, arr]) => {
    arr.sort((x, y) => (x.lg || 0) - (y.lg || 0));
    let run = 0;
    for (let i = arr.length - 1; i >= 0; i--) { if (arr[i].r === 'L') run++; else break; }   // trailing run of net losses
    if (run === 0) { delete S.blMute[code]; return; }                                       // a fresh win clears a manual removal
    if (run >= threshold && !S.blMute[code] && !isBlacklisted(code)) addBlacklist(code);     // never re-add a pair the user removed
  });
}
function scanList() { return Object.keys(CAT).filter(c => payOk(c) && !isBlacklisted(c)); }
function scanStart() {
  if (mktTimer) { clearInterval(mktTimer); mktTimer = null; }
  SCAN.q = scanList(); SCAN.i = 0; SCAN.res = {}; SCAN.ign = new Set(); SCAN.round = 0; SCAN.busy = false; SCAN.hit = false; mktSel = ''; mktNote = '';
  drawMkt(); scanStep();
}
function cdText() {                                              // seconds until the next S.tf candle closes
  const p = Math.max(1, +S.tf || 1) * 60;
  let s = Math.ceil(p - (srv() / 1000) % p);
  if (s > p) s = p;
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function mktClose() {
  if (mktTimer) { clearInterval(mktTimer); mktTimer = null; }
  mktSel = ''; drawMkt();
}
function mktOpen(code) {                                         // detail stays 5s, then returns to the plain row
  if (mktTimer) { clearInterval(mktTimer); mktTimer = null; }
  mktSel = code; mktT = Date.now(); drawMkt();
  mktTimer = setInterval(() => {
    const el = sh && sh.querySelector('.mktcd'), r = SCAN.res[mktSel], now = srv();
    if (!r || !r.tg || now > r.tg + ENTRY_WIN) { if (el) el.textContent = 'Expired'; mktClose(); return; }
    if (Date.now() - mktT >= 5000) { mktClose(); return; }
    if (el) { const left = Math.max(0, Math.ceil((r.tg - now) / 1000)); el.textContent = now < r.tg ? `Enter in ${left}s · ${fm(r.tg)}` : `Entering… · ${fm(r.tg)}`; }
  }, 250);
}
const keepSub = code => code === act || code === S.asset || AT.a === code || ATQ.some(b => b.a === code) || S.jr.some(e => !e.r && e.a === code);
function subMsg(code) {                                          // subscribe a background pair (subfor + history) without moving the chart
  if (!reqOk()) return false;
  const nowSec = Math.floor(srv() / 1000), { mn, mx } = barBounds(code);
  const time = mn > 0 && nowSec - mx <= 600 ? mn : nowSec;
  try { window.postMessage({ gsbCmd: 'scan', code, time, offset: histOff(), index: Date.now() }, '*'); } catch (e) { return false; }
  return true;
}
const SUB_CAP = 20, SUB_GAP = 1500;                              // pressure guard: bounded concurrent background subscriptions
var subAt = 0;
function ensureSub(code) {                                       // stream a traded pair so its entry/gale candles form off-chart
  if (!code || code === act || code === S.asset || SUBS.has(code)) return;
  if (!lastMax) return;                                          // the socket has not proven live yet: retry on the next tick
  if (SUBS.size >= SUB_CAP) return;                              // never pile up subscriptions the broker may flag as abuse
  if (SUBS.size && Date.now() - subAt < SUB_GAP) return;         // spread extra subscriptions out instead of bursting
  if (!subMsg(code)) return;
  subAt = Date.now(); SUBS.add(code);
}
function dropSub(code) {                                         // release a pair we subscribed once nothing needs it
  if (!code || !SUBS.has(code)) return;
  if (code === act || code === S.asset) return;                  // never unsubscribe the chart asset
  if (AT.a === code || ATQ.some(b => b.a === code)) return;      // another cycle still needs it
  if (S.jr.some(e => !e.r && e.a === code)) return;              // still resolving
  if (!reqOk()) return;                                          // rate-limited: retry from subsCleanup on the next tick
  SUBS.delete(code);
  try { window.postMessage({ gsbCmd: 'unscan', code }, '*'); } catch (e) { }
}
function subsCleanup() { if (SUBS.size) for (const code of [...SUBS]) dropSub(code); }
function judgeCandle(a, tf, tg) {                                // authoritative OHLC from the broker bars first, tick candle as fallback
  const B = BARS[a], bar = B && B.p === tf * 60 ? B.m.get(tg / 1000) : null;
  if (bar && srv() >= tg + tf * 60000) return { t: tg, o: bar[0], h: bar[1], l: bar[2], c: bar[3] };   // never judge a still-forming bar
  return closed(a, tf).find(x => x.t === tg) || null;
}
function scorePair(c) {
  if (!c || c.length < 60) return { n: c ? c.length : 0, v: null };
  return { n: c.length, v: verdict(analyze(c)) };
}
function cancelMarketTrade(code) {                               // Ignore cancels a signal already caught by auto trade
  S.jr = S.jr.filter(e => !(e.a === code && !e.r));
  ATQ = ATQ.filter(b => b.a !== code);
  if (AT.st && AT.a === code) cycleDone();
  if (LV && LV.a === code) LV = null;
  save();
}
function mktAct(kind, code) {                                    // inline row actions in the Market scan list
  if (mktTimer) { clearInterval(mktTimer); mktTimer = null; }
  if (kind === 'ign') {
    SCAN.ign.add(code); delete SCAN.res[code]; mktSel = '';
    const label = (CAT[code] || {}).label || code;
    if (S.ac || S.jr.some(e => e.a === code && !e.r)) { cancelMarketTrade(code); mktNote = `Ignored ${label} and removed its pending trade`; }
    else mktNote = `Ignored ${label}`;
    drawMkt(); draw(); if (SCAN.on && !SCAN.busy) scanStep(); return;
  }
  const r = SCAN.res[code];
  if (!payOk(code) || !btOk(r) || !r || !r.v || !r.v.d) return;
  const now = srv(), tg = r.tg || entryTg(now);
  if (now > tg + ENTRY_WIN) { mktNote = `${(CAT[code] || {}).label || code} signal expired`; mktSel = ''; drawMkt(); return; }
  resolveAll();
  const v = r.v;
  if (signalBlocked(code, S.tf, tg, now)) {
    mktNote = `${CAT[code].label} skipped: gale cycle still running`;
    mktSel = ''; drawMkt(); return;
  }
  logSig(code, v, tg);
  S.asset = code; swDone = true; save();
  lastB = Math.floor(now / (S.tf * 60000));
  LV = { a: code, v, tg, hz: S.lead || 1, at: now, mk: '' };
  mktSel = '';
  let atTxt = '';
  if (S.ab) {
    if (S.tf !== 1) atTxt = ' · auto trade 1m only';
    else { armTrade(code, v.d, tg); atTxt = ' · auto trade armed'; }
  }
  mktNote = `Added ${CAT[code].label} ${v.d > 0 ? 'BUY' : 'SELL'} @ ${fm(tg)} to journal${atTxt}`;
  draw(); drawMkt();
  switchAsset(code, true);
  if (closed(code, S.tf).length < 90) reqHist(code, true);
}
function autoTradeSignal(code, sc) {                                    // Auto trade signal: log every market signal like "Add signal", but without moving the chart
  if (!S.ac || !sc || !sc.v || !sc.v.d || SCAN.ign.has(code)) return false;
  if (!payOk(code) || isBlacklisted(code)) return false;
  if (sc.btOk === false) return false;                            // backtest filter: skip if below threshold
  const now = srv(), tg = sc.tg || entryTg(now);
  if (signalBlocked(code, S.tf, tg, now)) { sc.blk = 1; return false; }   // tell the list this signal was skipped, so it is not mistaken for an unplaced trade
  logSig(code, sc.v, tg);
  if (S.ab && S.tf === 1) armTrade(code, sc.v.d, tg);
  return true;
}
const SCAN_BATCH = 8;                                             // fetch several pair histories at once so a round finishes inside one candle
function scanScore(code, tg) {
  if (SCAN.ign.has(code) || isBlacklisted(code)) return;
  const r = SCAN.res[code] = scorePair(closed(code, S.tf));
  r.tg = tg;                                                      // the entry candle is fixed at the scan time, regardless of when the response lands
  r.bt = btPct(code);                                             // per-pair backtest win rate (cached per candle)
  if (r.v && r.v.d) {
    r.btOk = btOk(r);                                             // precompute so autoTradeSignal can reference
  }
  autoTradeSignal(code, r);
}
function scanStep() {
  if (!SCAN.on || SCAN.busy) return;
  resolveAll();
  if (!SCAN.q.length) { SCAN.q = scanList(); SCAN.i = 0; }
  if (SCAN.i >= SCAN.q.length) {
    SCAN.hit = true; SCAN.on = false; SCAN.i = 0; SCAN.q = []; mktB = Math.floor(srv() / (S.tf * 60000)); drawMkt(); return;  // wait for next candle before rescanning
  }
  const now = srv(), tg = entryTg(now), batch = [], need = [];
  while (SCAN.i < SCAN.q.length && batch.length < SCAN_BATCH) {
    const code = SCAN.q[SCAN.i++];
    if (!SCAN.ign.has(code)) batch.push(code);
  }
  if (!batch.length) { drawMkt(); setTimeout(scanStep, 60); return; }
  batch.forEach(code => { if (closed(code, S.tf).length >= 60) scanScore(code, tg); else need.push(code); });
  if (!need.length) { drawMkt(); setTimeout(scanStep, 60); return; }
  SCAN.busy = true;
  need.forEach(code => {                                          // subscribe + load history in parallel (batch), score them together
    if (keepSub(code)) reqHist(code, true);                       // scan history is throttled but never bound by the subscription cap
    else {
      const { mn, mx } = barBounds(code), nowSec = Math.floor(now / 1000);
      const time = mn > 0 && nowSec - mx <= 600 ? mn : nowSec;
      try { window.postMessage({ gsbCmd: 'scan', code, time, offset: histOff(), index: Date.now() }, '*'); } catch (e) { }
    }
  });
  setTimeout(() => {
    need.forEach(code => {
      scanScore(code, tg);
      if (!keepSub(code)) { try { window.postMessage({ gsbCmd: 'unscan', code }, '*'); } catch (e) { } }
    });
    SCAN.busy = false; drawMkt(); setTimeout(scanStep, 80);
  }, 1600);
}
function drawMkt() {
  if (!sh) return;
  const rows = Object.entries(SCAN.res).filter(([c, r]) => payOk(c) && !isBlacklisted(c) && !SCAN.ign.has(c) && r && typeof r.n === 'number' && btOk(r) && (!r.v || typeof r.v.conf === 'number')).map(([c, r]) => Object.assign({ c }, r)).sort((a, b) => ((b.v && b.v.conf) || 0) - ((a.v && a.v.conf) || 0));
  const sig = rows.filter(r => r.v && r.v.d).length;
  const bd = $('#mbadge');
  if (bd) { bd.hidden = !sig || (!SCAN.on && !SCAN.hit); bd.textContent = sig > 99 ? '99+' : String(sig); }
  const ms = $('#ms'), msl = $('#msl'), msd = $('#msd'), mx = $('#mx');
  const scanning = SCAN.on || SCAN.hit;
  if (ms) { ms.disabled = scanning; ms.setAttribute('aria-busy', scanning ? 'true' : 'false'); }
  if (msl) msl.textContent = scanning ? 'Scanning' : 'Scan market';
  if (msd) msd.hidden = !scanning;
  if (mx) mx.disabled = !scanning;
  $('#mi').textContent = `${rows.length} scanned · ${SCAN.round} rounds · ${sig} signals · ${SCAN.busy ? 'fetching…' : SCAN.on ? 'scanning…' : SCAN.hit ? (sig ? 'stopped · signals' : 'waiting next candle') : 'idle'}` + (mktNote ? ' · ' + mktNote : '') + (S.btMin ? ` · BT ≥ ${S.btMin}%` : '');
  const now = srv();                                                // each signal has its own entry candle; Expired only after its window
  $('#ml').innerHTML = rows.slice(0, 40).map(r => {
    const cm = CAT[r.c] || { label: r.c, pay: 0 }, v = r.v, open = !!(r.c === mktSel && v && v.d);
    const exp = !v || !r.tg || now > r.tg + ENTRY_WIN;
    const left = r.tg ? Math.max(0, Math.ceil((r.tg - now) / 1000)) : 0;
    const cd = !v ? '' : exp ? 'Expired' : now < r.tg ? `Enter in ${left}s · ${fm(r.tg)}` : `Entering… · ${fm(r.tg)}`;
    const cls = 'mktrow' + (v && v.d ? (v.d > 0 ? ' up' : ' dn') : '') + (open ? ' on' : '') + (exp ? ' expired' : '');
    const sma = r.sma !== undefined ? r.sma.toFixed(4) : '—';
    const stoch = typeof r.stoch === 'number' ? r.stoch.toFixed(1) : '—';
    const sLabel = v && v.d === 1 && v.conf > 70 ? 'Bullish structure (HH+HL)' : '';
    const bLabel = v && v.d === -1 && v.conf > 70 ? 'Bearish structure (LH+LL)' : '';
    const obLabel = v && v.conf > 70 ? 'At bearish order block' : '';
    const dzLabel = v && v.conf > 70 ? 'Discount zone' : '';
    const eLabel = v && v.d === -1 ? 'EMA 9 below 21 (agreement)' : '';
    const detailLabels = [sLabel, bLabel, obLabel, dzLabel, eLabel].filter(l => l).join(' · ');
    const mcp = v && v.d ? `<button class=mcopy data-a=cp data-c="${r.c}" title="Copy signal"><svg class=ic><use href="#i-copy"/></svg></button>` : '';
    const bt = r.bt && r.bt.winPct != null ? ` · BT ${r.bt.winPct}%` : '';
    const line = `<div class=mktline><span>${cm.label} · ${cm.pay}% · ${r.n} bars · ${v ? (v.d ? (v.d > 0 ? 'BUY' : 'SELL') : 'no') + ' · ' + v.conf : '…'}${r.blk && v && v.d ? ' · skipped (gale running)' : ''}${bt}</span>${mcp}</div>`;
    const detailLine = detailLabels ? `<div class=mktdetail>${detailLabels}</div>` : '';
    const act = open ? `<div class=mktact><div class=mktmeta><span class=mktsc>Score ${v.conf}</span><span class="mktcd${exp ? ' expired' : ''}">${cd}</span></div><div class=mktbtns><button class=go data-a=add data-c="${r.c}"${exp ? ' disabled' : ''}>Add signal</button><button class=solid data-a=ign data-c="${r.c}">Ignore</button></div></div>` : '';
    return `<div class="${cls}" data-c="${r.c}">${line}${detailLine}${act}</div>`;
  }).join('');
}
function setTab(t) {
  tab = t; S.tab = t; save();
  const id = t === 'sig' ? 'scan' : t;
  sh.querySelectorAll('.v').forEach(e => e.hidden = e.id !== 'v-' + id);
  sh.querySelectorAll('#nv button').forEach(b => b.classList.toggle('on', b.dataset.v === t));
  if (t === 'mkt') drawMkt();
  else if (t === 'jr') draw();
  else if (t === 'sig') { draw(); chart(cur() ? closed(cur(), S.tf) : []); }
}
function place(x, y) {
  const p = $('#p'), w = p.offsetWidth || 400, h = p.offsetHeight || 300;
  x = Math.max(0, Math.min(innerWidth - w, x));
  y = Math.max(0, Math.min(innerHeight - Math.min(h, 52), y));
  S.pos = { x, y }; p.style.left = x + 'px'; p.style.top = y + 'px'; p.style.right = 'auto';
  p.classList.toggle('left', x + w / 2 < innerWidth / 2);
}
function placeDefault() { place(innerWidth - (($('#p').offsetWidth) || 400) - 12, 64); }
function build() {
  const h = document.createElement('div'); h.id = 'gsb-host'; document.documentElement.appendChild(h);
  sh = h.attachShadow({ mode: 'open' });
  sh.innerHTML = `<style>
:host{all:initial}*{box-sizing:border-box}[hidden]{display:none!important}
#p{--bg:#0f1226;--card:#171b33;--bd:#262c4d;--chip:#20264a;--ink:#eef0ff;--mu:#9aa3c7;--ac:#8080ff;--up:#34d399;--dn:#ff6b70;--wr:#f0b429;--g1:#5b5bf0;--g2:#8b5cf6;position:fixed;top:64px;right:12px;width:400px;max-width:94vw;height:min(760px,calc(100vh - 80px));max-height:none;z-index:2147483647;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:13px/1.45 system-ui,'Segoe UI',sans-serif;border:1px solid var(--bd);border-radius:18px;box-shadow:0 10px 40px #000a;overflow:hidden}
svg.ic{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#h{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--card);border-bottom:1px solid var(--bd);cursor:grab;user-select:none;touch-action:none}#h:active{cursor:grabbing}
.logo{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:linear-gradient(135deg,var(--g1),var(--g2));color:#fff}
#h b{flex:1;font-size:15px;font-weight:800}
.b{font-size:11px;font-weight:600;padding:3px 9px;border-radius:20px;background:#34d39926;color:var(--up);white-space:nowrap}.b.w{background:#f0b42926;color:var(--wr)}
#mn{width:28px;height:28px;padding:0;line-height:1}
#w{display:flex;min-height:0;flex:1}#p.min #w{display:none}#p.min{height:auto}
#c{flex:1;min-width:0;min-height:0;overflow-y:auto;padding:10px;scrollbar-width:thin;scrollbar-color:var(--bg) var(--card)}
#c::-webkit-scrollbar{width:10px}
#c::-webkit-scrollbar-track{background:var(--card);border-radius:6px}
#c::-webkit-scrollbar-thumb{background:var(--bg);border-radius:6px;border:2px solid var(--card)}
#c::-webkit-scrollbar-thumb:hover{background:var(--bd)}
.v{display:grid;gap:10px}
#nv{width:62px;flex:none;display:flex;flex-direction:column;gap:8px;padding:10px 4px;background:var(--card);border-left:1px solid var(--bd)}
#p.left #w{flex-direction:row-reverse}#p.left #nv{border-left:0;border-right:1px solid var(--bd)}
#nv button{position:relative;display:grid;justify-items:center;gap:2px;border:0;background:none;color:var(--mu);font-size:10px;font-weight:600;padding:2px 0;cursor:pointer}
#nv .badge{position:absolute;top:2px;right:8px;min-width:16px;height:16px;padding:0 4px;border-radius:9px;background:var(--up);color:#06231a;font-size:10px;font-weight:800;line-height:16px;text-align:center;box-shadow:0 1px 4px #0008}
#nv .ni{padding:6px 14px;border-radius:12px;display:grid}#nv .on{color:var(--ac)}#nv .on .ni{background:var(--chip)}
.card{background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:12px;display:grid;gap:10px}
select,input:not([type=checkbox]),button{font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:9px 11px;min-width:0}
button{cursor:pointer;font-weight:600}:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.go{display:flex;align-items:center;justify-content:center;gap:8px;border:0;color:#fff;background:linear-gradient(135deg,var(--g1),var(--g2));padding:12px;font-size:14px}
.ghost{background:var(--chip);border-color:transparent;color:var(--ac)}
.solid{background:var(--chip);border-color:transparent;color:var(--ink)}
:is(.go,.solid,.ghost):disabled{opacity:.45;cursor:not-allowed}
.go:hover:not(:disabled){filter:brightness(1.12)}
:is(.solid,.ghost):hover:not(:disabled){border:1px solid transparent;background:linear-gradient(var(--chip),var(--chip)) padding-box,linear-gradient(135deg,var(--g1),var(--g2)) border-box;color:var(--ink)}
.dots{display:inline-flex;gap:3px;align-items:center}
.dots i{width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.35}
@keyframes gsbDot{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-2px)}}
@media (prefers-reduced-motion:no-preference){.dots i{animation:gsbDot 1.05s ease-in-out infinite}.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}}
.r{display:flex;gap:6px}.r>*{flex:1}
.chips{display:flex;flex-wrap:wrap;gap:6px}.chips button,.chips span{padding:5px 12px;border-radius:20px;background:var(--chip);border-color:transparent;font-size:12px;color:var(--mu)}
#tfs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;padding-bottom:2px}
#tfs::-webkit-scrollbar{display:none}#tfs button{flex:none}
#tfs button.on{background:var(--ac);color:#10132a}
#pt span{color:var(--mu);border:1px solid transparent}
#pt span.up{color:var(--up);background:#34d3991f;border-color:#34d39947}
#pt span.dn{color:var(--dn);background:#ff6b701f;border-color:#ff6b7047}
#pt span.up::before{content:"▲ ";font-size:9px;vertical-align:1px}
#pt span.dn::before{content:"▼ ";font-size:9px;vertical-align:1px}
.hero{grid-template-columns:auto 1fr;align-items:center;gap:14px}.hr{display:grid;gap:10px}
#sc{--p:0;--rc:var(--ac);isolation:isolate;position:relative;width:96px;height:96px;border-radius:50%;display:grid;place-items:center;align-content:center;font-size:27px;font-weight:800;line-height:1;background:conic-gradient(var(--rc) calc(var(--p)*1%),var(--chip) 0)}
#sc::before{content:"";position:absolute;inset:8px;border-radius:50%;background:var(--card);z-index:-1}#sc small{font-size:11px;font-weight:500;margin-top:-12px}
.pill{justify-self:start;padding:6px 14px;border-radius:20px;font-weight:800;background:var(--chip);color:var(--mu)}.pill.up{background:var(--up);color:#06231a}.pill.dn{background:var(--dn);color:#2a0a0c}
.sigrow{display:flex;align-items:center;gap:4px}.cp{width:30px;height:30px;padding:0;border-radius:10px;display:grid;place-items:center;background:var(--chip);border:1px solid var(--bd);color:var(--mu);cursor:pointer}.cp:hover{color:var(--ink)}.cp.ok{color:var(--up);border-color:var(--up)}.cp .ic{width:16px;height:16px}
.meta{display:flex;gap:14px}.meta div{display:grid}small,.m{color:var(--mu);font-size:11px}
.up{color:var(--up)}.dn{color:var(--dn)}.am{color:var(--wr)}h3{margin:0;font-size:13px;font-weight:700}
.cdr{display:flex;justify-content:space-between;align-items:center;gap:8px}.cr{display:grid;justify-items:end;font-size:11px;color:var(--mu)}
#cd{font-size:34px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.05}
.bar{height:6px;border-radius:3px;background:var(--chip);overflow:hidden}.bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--g1),var(--g2))}
#gl{display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr));gap:6px}#gl div{background:var(--chip);border-radius:10px;padding:6px 8px;font-size:11px}
.kv{display:flex;justify-content:space-between;color:var(--mu);font-size:12px}.kv b{color:var(--ink)}.kv a{color:var(--ac);overflow-wrap:anywhere}
.set{display:flex;justify-content:space-between;align-items:center;gap:10px;font-weight:500}.set input[type=number]{width:84px}.set select{max-width:55%}
input[type=checkbox]{appearance:none;width:42px;height:26px;border-radius:13px;background:var(--bd);position:relative;flex:none;cursor:pointer;margin:0}
input[type=checkbox]::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff}
input[type=checkbox]:checked{background:var(--ac)}input[type=checkbox]:checked::after{left:19px}
.mktrow{display:grid;gap:2px;padding:10px 4px;border-bottom:1px solid var(--bd);cursor:default}.mktrow.up,.mktrow.dn{cursor:pointer}.mktrow:hover,.mktrow.on{background:var(--chip)}.mktrow.expired{cursor:default;opacity:.72}
.mktline{display:flex;justify-content:space-between;align-items:flex-start;gap:4px}.mktdetail{color:var(--mu);font-size:11px}
.mktline>span{min-width:0;flex:1 1 auto;white-space:normal;overflow-wrap:anywhere;line-height:1.35}.mcopy{flex:none;width:26px;height:26px;padding:0;border-radius:8px;display:grid;place-items:center;background:var(--chip);border:1px solid var(--bd);color:var(--mu);cursor:pointer}.mcopy:hover{color:var(--ink)}.mcopy.ok{color:var(--up);border-color:var(--up)}.mcopy .ic{width:14px;height:14px}
.mktact{display:grid;gap:6px;padding:6px 0 2px;font-size:12px}.mktmeta{display:flex;justify-content:space-between;align-items:center}.mktsc{color:var(--mu)}.mktcd{color:var(--wr);font-variant-numeric:tabular-nums}.mktcd.expired{color:var(--dn)}.mktbtns{display:flex;gap:6px}.mktbtns button{flex:1;padding:7px 6px;font-size:12px}
details{border-bottom:1px solid var(--bd);padding:6px 0}.card>details{border:0;padding:0}.card>details>summary{padding:2px 0}.card>details[open]>summary{margin-bottom:2px}.card>details>.set{margin-top:8px}summary{cursor:pointer;font-weight:600}.ev{color:var(--mu);font-size:11px;padding:4px 0 0 10px}
.jbday{display:grid;gap:2px;margin:10px 0}.jbhead{font-size:11px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.4px;border-bottom:1px solid var(--bd);padding-bottom:4px}.jbstat{font-size:11px;color:var(--mu);margin-top:4px;padding-top:4px;border-top:1px dashed var(--bd)}
#st2{line-height:1.6}
canvas{width:100%;height:170px;border-radius:12px;background:var(--chip);display:block}
#lg{display:flex;gap:6px}#lg button{padding:6px 14px;border-radius:20px;background:var(--chip);border-color:transparent;color:var(--mu);font-size:12px}#lg button.on{background:var(--ac);color:#10132a}
</style>
<svg width=0 height=0 style="position:absolute" aria-hidden=true><defs>
<symbol id=i-logo viewBox="0 0 24 24"><path d="M3 17l5-6 4 4 8-10"/><path d="M15 5h5v5"/></symbol>
<symbol id=i-scan viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9"/><path d="M12 12l5-5"/><circle cx=12 cy=12 r=1.5 /></symbol>
<symbol id=i-mkt viewBox="0 0 24 24"><path d="M5 20v-9M12 20V4M19 20v-6"/></symbol>
<symbol id=i-jr viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></symbol>
<symbol id=i-set viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx=15 cy=7 r=2 /><circle cx=9 cy=17 r=2 /></symbol>
<symbol id=i-copy viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/></symbol>
<symbol id=i-back viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2"/></symbol>
<symbol id=i-plus viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
<symbol id=i-trash viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></symbol>
</defs></svg>
<div id=p>
<div id=h><div class=logo><svg class=ic><use href="#i-logo"/></svg></div><b>Goshen Signal Bot</b><span id=st class="b w">● …</span><button id=mn title="Minimize">–</button></div>
<div id=w><div id=c>
<section class="v" id=v-scan>
 <select id=as></select>
 <div class=chips id=tfs><button data-tf=1 title="1 minute timeframe">1 min</button><button data-tf=2 title="2 minute timeframe">2 min</button><button data-tf=3 title="3 minute timeframe">3 min</button><button data-tf=5 title="5 minute timeframe">5 min</button><button data-tf=10 title="10 minute timeframe">10 min</button></div>
 <div class=card><canvas id=cv></canvas></div>
 <div class=card><div class=cdr><div><div id=lb class=m>Next candle in</div><div id=cd>--:--</div></div><div class=cr><span id=clk></span></div></div><div class=bar><i id=cdb></i></div></div>
 <button class=go id=sn><svg class=ic><use href="#i-scan"/></svg>Scan now</button>
 <label class="card set"><span>Scan every candle (auto)</span><input type=checkbox data-k=auto></label>
 <div class="card hero"><div id=sc><b id=scv>--</b></div><div class=hr><div class=sigrow><div id=sig class=pill>–</div><button class=cp id=cp title="Copy signal" hidden><svg class=ic><use href="#i-copy"/></svg></button></div><div id=scm class=m></div><div class=meta><div><small>Asset</small><b id=ra>-</b></div><div><small>TF</small><b id=rt>-</b></div><div><small>Payout</small><b id=rp>-</b></div></div></div></div>
 <div class=card id=glc hidden><h3>Entry and gale</h3><div id=gl></div></div>
 <div class=card id=gdc hidden><h3>Gale decision</h3><div id=gdv></div></div>
 <div class=card><h3>Patterns</h3><div id=pt class=chips></div><div id=nt class=m></div><div class=kv><span>Agreement <b id=agr>-</b></span><span>Break-even <b id=be>-</b></span></div></div>
 <button class="go ghost" id=bt><svg class=ic><use href="#i-back"/></svg>Backtest</button><div id=btr class=m></div>
 <p id=disc class=m style="margin:0">Educational tool, not financial advice. OTC prices are generated by the broker: test with the backtest and the journal on a demo account before trusting any signal.</p>
</section>
<section class="v" id=v-mkt hidden>
 <div class=r><button class=go id=ms aria-busy=false><svg class=ic><use href="#i-scan"/></svg><span id=msl>Scan market</span><span class=dots id=msd hidden aria-hidden=true><i></i><i></i><i></i></span></button><button class=solid id=mx disabled>Stop</button></div>
 <div class=m id=mi>Market scan idle.</div>
 <div class=card><div id=ml></div></div>
 <label class="set"><span>Auto trade signals</span><input type=checkbox data-k=ac></label>
 <div class=m>Fetches history for every OTC pair at or above the payout setting over the socket (does not move the chart). Ranks by score; stops after a round that finds signals. Click a signal row for score, countdown and Add signal / Ignore (closes after 5s). Add logs to the journal (and arms auto trade if on) without leaving this tab. Auto trade signal logs every market signal like Add.</div>
</section>
<section class="v" id=v-jr hidden>
 <div class=card><h3>Recent</h3><div id=st2></div><div id=jl></div>
   <div class=r><button class=ghost id=cl>Clear</button></div>
  </div>
  <div class=card><h3>Records</h3><div class=set><span>Filter by date</span><input type=date id=jbd></div><div id=jbl></div></div>
</section>
<section class="v" id=v-set hidden>
 <div class=card><details id=ofeed><summary><b>Open Feed</b></summary>
  <label class="set"><span>Share broker data with other Goshen users</span><input type=checkbox data-k=shareP2p></label>
   <div class=set><span>Relay URL</span><input data-k=p2pUrl type=text placeholder="https://openfeed.oxia.digital" style="max-width:62%"></div>
  <div class=m id=p2pw>Open Feed off: nothing leaves this device.</div>
  <div class=m>Opt-in, off by default. When on, the extension shares the broker ticks and candle history it already receives with the Goshen relay so other extensions and the mobile app can read the same broker's feed. Data is keyed per broker, checks for price conflicts and expires automatically. Turn it off to stop sharing immediately.</div>
 </details></div>
  <div class=card><h3>Broker</h3>
   <div class=set><span>Payout %</span><input data-k=pay type=number min=50 max=99></div>
   <div class=set><span>Min backtest %</span><input data-k=btMin type=number min=0 max=100 placeholder="50"></div>
   <div class=set><span>Min quality</span><select data-k=minq><option value=low>Low</option><option value=medium>Medium</option><option value=high>High</option></select></div>
   <div class=set><span>Timezone</span><select data-k=tz><option value=auto>Auto</option>${[-720, -660, -600, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 390, 420, 480, 540, 570, 600, 660, 720, 780, 840].map(m => `<option value="${m}">${fmtOff(m)}</option>`).join('')}</select></div>
  </div>
 <div class=card><h3>Entry and gale</h3>
  <div class=set><span>Entry candle</span><select data-k=lead><option value=1>Next</option><option value=2>2nd next</option><option value=3>3rd next</option></select></div>
  <div class=m>Entry candle counts from the scan time: Next = the next candle opening, 2nd next = the second opening, 3rd next = the third opening. The order is sent about 1 s before that opening.</div>
  <div class=set><span>Gale</span><select data-k=gale><option value=0>Off</option><option value=1>1st gale</option><option value=2>2nd gale</option></select></div>
  <div class=set><span>Stake</span><input data-k=stake type=number step=0.01 min=0.01></div>
  <div class=set><span>Multiplier</span><input data-k=mult type=number step=0.1 min=1 max=5></div>
  <label class="set"><span>Skip signals during a gale cycle</span><input type=checkbox data-k=skp></label>
  <label class="set"><span>Auto trade on signal (real orders)</span><input type=checkbox data-k=ab></label>
  <div id=atlim hidden>
   <div class="m" style="margin:6px 0 2px">Auto trade limits (0 = off). Stop on loss and stop on profit measure the net result since Auto trade was switched on; Max trades caps how many trades are armed or queued at once.</div>
    <div class=set><span>Stop on loss</span><input data-k=slLoss type=number step=0.01 min=0></div>
    <div class=set><span>Stop on profit</span><input data-k=slProfit type=number step=0.01 min=0></div>
    <div class=set><span>Max trades</span><input data-k=maxTrade type=number step=1 min=0></div>
  </div>
   <div id=abw class=m></div>
  </div>
  <div class=card><details id=adv><summary><b>Advanced options</b></summary>
   <div class=m style="margin:8px 0">Optional score indicators and gale behaviour. They apply to the next scan, to Market scan and to the Backtest.</div>
   <label class="set"><span>Stochastic (14,3) in the score</span><input type=checkbox data-k=xst></label>
   <label class="set"><span>SMA 7 (M7) in the score</span><input type=checkbox data-k=x7></label>
   <label class="set"><span>SMA 20/50 (M20) trend in the score</span><input type=checkbox data-k=x20></label>
    <label class="set"><span>Smart gale (re-check the trend before each gale)</span><input type=checkbox data-k=sg></label>
    <label class="set"><span>Enable blacklist</span><input type=checkbox data-k=showBlacklist></label>
    <div class=m style="margin-top:8px">Smart gale: after a lost entry the bot compares today's trend with the trend at your first entry. Trend still backs the trade: gale as planned. Trend turned against it: rollover (gale on the other side). Trend faded or price is running away: insurance (the gale is skipped, no doubled stake).</div>
   </details></div>
  <div class=card id=blcard><details id=bl><summary><b>Blacklist</b></summary>
   <div class=m style="margin:8px 0">Pairs with consecutive losses are added automatically when Auto blacklist is on. Add or remove pairs manually below.</div>
   <div class="r" style="margin-bottom:8px">
    <select id=bldrop data-a=bl style="flex:1;min-width:0">
     <option value="">Select pair to blacklist...</option>
     ${Object.keys(CAT).sort().map(c => `<option value="${c}">${CAT[c].label || c}</option>`).join('')}
    </select>
    <button class=go id=bladd title="Add selected pair" style="flex:0 0 auto;padding:6px 8px"><svg class=ic><use href="#i-plus"/></svg></button>
   </div>
   <div id=blst class=m></div>
   <label class="set"><span>Auto blacklist</span><input type=checkbox data-k=autoBlacklist></label>
   <div class=set><span>Losses window (min)</span><input data-k=blacklistWindow type=number min=1 max=1440 value=60></div>
   <button class=ghost id=blclear style="margin-top:8px">Clear blacklist</button>
  </details></div>
  <div class=card><h3>Panel</h3><button class=ghost id=rp2>Reset panel position</button><small>Drag the title bar to move the panel. On the left half of the screen the menu moves to the left.</small></div>
  <div class=card><h3>About</h3>
   <div class=m>Goshen Signal Bot is a free educational tool. Settings and journal entries stay on this device.</div>
   <div class=kv><span>Creator</span><b>OXiA Digital</b></div>
   <div class=kv><span>Developer contact</span><a href="mailto:dev@oxia.digital">dev@oxia.digital</a></div>
   <div class=kv><span>Website</span><a href="http://oxia.digital/agency" target="_blank" rel="noopener noreferrer">oxia.digital/agency</a></div>
   <button class=go id=dn>Donate</button>
  </div>
</section>
</div>
<nav id=nv>
 <button data-v=sig class=on><span class=ni><svg class=ic><use href="#i-scan"/></svg></span><span>Signal</span></button>
 <button data-v=mkt><span class=ni><svg class=ic><use href="#i-mkt"/></svg></span><span>Market</span><span class=badge id=mbadge hidden></span></button>
 <button data-v=jr><span class=ni><svg class=ic><use href="#i-jr"/></svg></span><span>Journal</span></button>
 <button data-v=set><span class=ni><svg class=ic><use href="#i-set"/></svg></span><span>Settings</span></button>
</nav></div></div>`;
  $('#p').classList.toggle('min', !!S.min);
  $('#mn').onclick = () => { S.min = !S.min; $('#p').classList.toggle('min', S.min); save(); };
   const num = ['lead', 'gale', 'stake', 'mult', 'pay', 'btMin', 'slLoss', 'slProfit', 'maxTrade', 'blacklistWindow'];
   sh.querySelectorAll('[data-k]').forEach(el => {
     const k = el.dataset.k, box = el.type === 'checkbox';
     el[box ? 'checked' : 'value'] = S[k];
     el.onchange = () => {
       S[k] = box ? el.checked : num.includes(k) ? +el.value : el.value;
       if (k === 'maxTrade') S.maxTrade = Math.max(0, Math.floor(+S.maxTrade || 0));
       if (k === 'slLoss' || k === 'slProfit') S[k] = Math.max(0, +S[k] || 0);
       save(); lastB = -1; draw();
       if (k === 'xst' || k === 'x7' || k === 'x20' || k === 'sg') { SCAN.res = {}; BT = {}; drawMkt(); rescanSoon(30); }   // the score rules changed: rescore
       if (k === 'tz') { updateTzOpt(); drawMkt(); }
       if (k === 'ab') {
         if (S.ab) atSessionStart(); else { ATQ = []; if (AT.st) cycleDone(); }
         const lim = $('#atlim'); if (lim) lim.hidden = !S.ab;
         draw();
       }
       if (k === 'shareP2p') { P2POUT = []; p2pBarIdx = 0; p2pNote = ''; if (S.shareP2p) p2pEnsureId(); p2pDraw(); }
       if (k === 'p2pUrl') { p2pNote = ''; p2pDraw(); }
       if (k === 'pay' || k === 'btMin' || k === 'lead' || k === 'gale' || k === 'minq' || k === 'stake' || k === 'mult' || k === 'xst' || k === 'x7' || k === 'x20' || k === 'sg') {
         if (k === 'pay') {
           if (mktSel && !payOk(mktSel)) mktSel = '';
           Object.keys(SCAN.res).forEach(c => { if (!payOk(c)) delete SCAN.res[c]; });
           SCAN.q = []; drawMkt();
           if (SCAN.on && !SCAN.busy) scanStep();
         }
         if (k === 'btMin' || k === 'lead' || k === 'gale' || k === 'minq' || k === 'stake' || k === 'mult' || k === 'xst' || k === 'x7' || k === 'x20' || k === 'sg') BT = {};
         if (k === 'pay') return;
         drawMkt();
       }
    };
  });
  { const lim = $('#atlim'); if (lim) lim.hidden = !S.ab; }
  $('#tfs').querySelectorAll('button').forEach(b => b.onclick = () => {
    S.tf = +b.dataset.tf; save(); lastB = -1; draw();
    chartTf(S.tf);
    const a = cur(); if (a && closed(a, S.tf).length < 60) reqHist(a, true);
  });
  $('#as').onchange = e => {
    if (selLock) return;
    const v = e.target.value;
    if (v === S.asset) return;
    S.asset = v; swDone = true; save(); lastB = -1;
    if (v !== 'auto' && v !== act) switchAsset(v);
    else if (cur() && closed(cur(), S.tf).length < 90) reqHist(cur(), true);
    draw();
  };
  $('#sn').onclick = scan;
  $('#cp').onclick = copySig;
  $('#bt').onclick = () => { $('#btr').textContent = 'Running…'; setTimeout(() => { $('#btr').innerHTML = bt(); }, 30); };
  $('#cl').onclick = () => { jrClearedAt = Date.now(); draw(); };   // clear the current screen only; saved journal stays
  $('#jbd').onchange = () => drawJBook();
  $('#bladd').onclick = () => { const v = $('#bldrop').value; if (v) { addBlacklist(v); drawBlacklist(); } };
  $('#blclear').onclick = () => { clearBlacklist(); drawBlacklist(); };
  $('#blst').onclick = ev => { const btn = ev.target.closest('[data-a=blrem]'); if (btn) { removeBlacklist(btn.dataset.c); drawBlacklist(); } };
  sh.querySelectorAll('#nv button').forEach(b => b.onclick = () => setTab(b.dataset.v));
  $('#rp2').onclick = () => { placeDefault(); save(); };
  $('#dn').onclick = () => { try { window.open('mailto:dev@oxia.digital?subject=Support%20Goshen%20Signal%20Bot', '_blank', 'noopener'); } catch (e) { } };
  $('#ms').onclick = () => { if (SCAN.on || SCAN.hit) return; SCAN.on = true; scanStart(); };
  $('#mx').onclick = () => { SCAN.on = false; SCAN.hit = false; mktNote = ''; mktClose(); };
  let mktClickT = null, mktClickC = '';
  $('#ml').onclick = e => {                                        // signal rows: single click = detail, double click = switch chart
    const b = e.target.closest('button[data-a]');
    if (b) { if (mktClickT) { clearTimeout(mktClickT); mktClickT = null; } if (b.dataset.a === 'cp') { copyMkt(b.dataset.c, b); return; } mktAct(b.dataset.a, b.dataset.c); return; }
    const r = e.target.closest('.mktrow'), code = r && r.dataset.c;
    if (!code) return;
    if (mktClickT && mktClickC === code) {
      clearTimeout(mktClickT); mktClickT = null; mktClickC = '';
      if (CAT[code]) { S.asset = code; swDone = true; save(); switchAsset(code); }
      return;
    }
    if (mktClickT) { clearTimeout(mktClickT); mktClickT = null; }
    if (!r.classList.contains('up') && !r.classList.contains('dn')) return;
    mktClickC = code;
    mktClickT = setTimeout(() => {
      mktClickT = null; mktClickC = '';
      if (code === mktSel) mktClose(); else mktOpen(code);
    }, 220);
  };
  document.addEventListener('mousedown', e => {                     // unhide a picker the user opens manually
    try {
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('a.pair-number-wrap')) pickerShow();
      if (t.closest('.items__link--chart-type')) tfShow();
    } catch (_) { }
  }, true);
  /* drag by the title bar; the menu flips to the left when the panel is on the left half */
  const hd = $('#h'); let sx = 0, sy = 0, ox = 0, oy = 0, mv = false;
  hd.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const r = $('#p').getBoundingClientRect(); sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; mv = true;
    try { hd.setPointerCapture(e.pointerId); } catch (x) { } e.preventDefault();
  });
  hd.addEventListener('pointermove', e => { if (mv) place(ox + e.clientX - sx, oy + e.clientY - sy); });
  const end = () => { if (mv) { mv = false; save(); } };
  hd.addEventListener('pointerup', end); hd.addEventListener('pointercancel', end);
  addEventListener('resize', () => { if (S.pos) place(S.pos.x, S.pos.y); });
  if (S.pos) place(S.pos.x, S.pos.y); else placeDefault();
  setTab(S.tab || 'sig');
}
load().then(() => { p2pEnsureId(); detectBrokerTz(); if (S.ab) atSessionStart(); build(); updateTzOpt(); draw(); chart(cur() ? closed(cur(), S.tf) : []); p2pDraw(); ui(); setInterval(ui, 500); const wake = () => { try { ui(); } catch (e) { } }; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); }); window.addEventListener('focus', wake); window.addEventListener('pageshow', wake); });
