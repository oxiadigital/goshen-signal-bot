/* Goshen Signal Bot panel: tick -> candle builder, signal engine, gale plan, verified journal.
   It never places trades; the only outgoing message is the pair switch you ask for in the panel. */
var S = { asset: 'auto', tf: 1, lead: 2, gale: 2, stake: 1, mult: 2.2, pay: 92, minq: 'medium', auto: true, skp: true, min: false, ab: false, ac: false, tz: 'auto', tab: 'sig', pos: null, jr: [] };
var DB = {}, BARS = {}, AS = {}, CAT = {}, off = 0, lastMax = 0, nT = 0, act = '', LV = null, lastB = -1, dirty = {}, sh = null, evs = new Set(), t0 = Date.now(), optKey = '', selLock = 0, sawChafor = false, swDone = false;
var AB = { a: '', tf: 0, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' }, ABQ = [], SCAN = { on: false, q: [], i: 0, res: {}, ign: new Set(), wait: 0, round: 0, busy: false, hit: false }, tab = 'sig', tfSynced = false, mktSel = '', mktT = 0, mktTimer = null, mktNote = '', mktB = -1, jrClearedAt = 0;
var tzOffMin = null, tzIana = '', lastTzCheck = 0, histReq = {};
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
function detectBrokerTz() {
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
    if (bestScore < 6) check(document.querySelectorAll('div,span,p,a,button,time'));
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
const load = () => new Promise(r => { try { chrome.storage.local.get('gsb', o => { Object.assign(S, (o && o.gsb) || {}); r(); }); } catch (e) { r(); } });
const beep = () => { try { const a = new AudioContext(), o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); o.stop(a.currentTime + .15); } catch (e) { } };

/* ---------- broker data in ---------- */
function tick(a, ts, p) {
  if (!(p > 0) || a.length > 30) return;
  if (ts < 1e11) ts *= 1000;
  if (ts < 1.4e12 || ts > 2.6e12) return;
  (DB[a] = DB[a] || []).push([ts, p]); dirty[a] = 1; nT++;
  if (!act || a === S.asset) act = a;                         // follow the pair we switched to
  if (ts > (AS[a] || 0)) AS[a] = ts;
  if (ts > lastMax) { lastMax = ts; off = ts - Date.now(); }   // follow the broker's clock
  if (LV && LV.mk && LV.mk.startsWith('No live ticks') && LV.a === a) { lastB = -1; setTimeout(scan, 50); }
}
function walk(j, d = 0) {
  if (d > 4 || j == null) return;
  if (Array.isArray(j)) {
    if (j.length === 3 && typeof j[0] === 'string' && typeof j[1] === 'number' && typeof j[2] === 'number') return tick(j[0], j[1], j[2]);
    if (j.length === 1 && Array.isArray(j[0]) && j[0].length === 2 && typeof j[0][0] === 'string' && typeof j[0][1] === 'number') { act = j[0][0]; sawChafor = true; return; }   // chafor: broker's chart asset
    j.forEach(x => walk(x, d + 1));
  } else if (typeof j === 'object') {
    for (const k of ['timezone', 'timeZone', 'time_zone', 'utcOffset', 'utc_offset', 'tz']) {
      if (j[k] != null && applyTzHint(parseTzVal(j[k]), false)) { updateTzOpt(); draw(); }
    }
    if (typeof j.asset === 'string' && Array.isArray(j.history)) {
      j.history.forEach(h => Array.isArray(h) && typeof h[0] === 'number' && typeof h[1] === 'number' && tick(j.asset, h[0], h[1]));
      if (!act || j.asset === S.asset) act = j.asset;            // history for the chart asset (or the pair you switched to)
    }
    if (typeof j.asset === 'string' && Array.isArray(j.data) && j.data[0] && typeof j.data[0].close === 'number') {
      const a = j.asset, ds = j.data;                            // loadHistoryPeriodFast: OHLC bars already drawn on the chart
      let p = typeof j.period === 'number' && j.period > 0 ? j.period : 0;
      if (!p) { let mn = Infinity; for (let i = 1; i < ds.length; i++) { const dd = ds[i].time - ds[i - 1].time; if (dd > 0 && dd < mn) mn = dd; } p = isFinite(mn) ? mn : (BARS[a] ? BARS[a].p : 60); }
      let B = BARS[a]; if (!B || B.p !== p) B = BARS[a] = { p, m: new Map() };
      ds.forEach(b => { if (b && typeof b.time === 'number' && typeof b.open === 'number') B.m.set(b.time, [b.open, b.high, b.low, b.close]); });
      if (B.m.size > 20000) { const ks = [...B.m.keys()].sort((x, y) => x - y); ks.slice(0, ks.length - 20000).forEach(k => B.m.delete(k)); }
      if (!act || a === S.asset) act = a;
      if (a === cur() && (!LV || LV.wait !== undefined)) setTimeout(scan, 50);
    }
    Object.values(j).forEach(x => walk(x, d + 1));
  }
}
function catalog(j) {                                            // updateAssets: [id, code, label, type, ..., payout, ..., otc, ..., enabled, ...]
  const r0 = Array.isArray(j) && j[0];
  if (!Array.isArray(r0) || typeof r0[1] !== 'string' || typeof r0[14] !== 'boolean') return false;
  const m = {}; j.forEach(r => { if (Array.isArray(r) && typeof r[1] === 'string' && r[9] === 1 && r[14]) m[r[1]] = { label: r[2] || r[1], pay: typeof r[5] === 'number' ? r[5] : 0 }; });
  if (Object.keys(m).length < 5) return false;
  CAT = m; return true;
}
addEventListener('message', e => { const m = e.data; if (!m || m.gsb !== 1) return; if (m.ev) evs.add(m.ev); if (!catalog(m.j)) walk(m.j); });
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
  const bt = tickCandles(a, tfm), bb = barCandles(a, tfm);       // ticks win on overlap: they carry the live/open candles
  if (!bb.length) return bt;
  if (!bt.length) return bb;
  const m = new Map(); bb.forEach(c => m.set(c.t, c)); bt.forEach(c => m.set(c.t, c));
  return [...m.values()].sort((x, y) => x.t - y.t);
}
const closed = (a, tfm) => candles(a, tfm).filter(x => x.t + tfm * 60000 <= srv());

/* ---------- journal: judged with the broker's own prices ---------- */
function logSig(a, v, tg) {
  const e = { a, tf: S.tf, d: v.d, tg, r: '', g: S.gale, st: S.stake, mu: S.mult, py: S.pay, q: v.q, lg: Date.now() };
  const i = S.jr.findIndex(x => x.a === a && x.tf === S.tf && x.tg === tg);
  if (i < 0) S.jr.push(e); else if (!S.jr[i].r) S.jr[i] = e;
  S.jr = S.jr.slice(-100); save();
}
function resolveAll() {
  let ch = 0; const memo = {}, now = srv();
  S.jr.forEach(e => {
    if (e.r) return;
    const st = e.tf * 60000, key = e.a + '|' + e.tf;
    const by = memo[key] || (memo[key] = Object.fromEntries(closed(e.a, e.tf).map(x => [x.t, x])));
    let ts = e.tg, lost = 0; const ev = [];
    for (let k = 0; k <= e.g; k++) {
      let n = by[ts];
      while (n && n.c === n.o) { ts += st; n = by[ts]; }          // flat candle = refund, try the next one
      if (!n) { if (now > e.tg + (e.g + 8) * st) { e.r = '?'; e.pl = 0; ch = 1; } return; }
      const s = e.st * Math.pow(e.mu, k); ev.push({ ts, o: n.o, c: n.c });
      if (e.d * (n.c - n.o) > 0) { e.r = k ? 'G' + k : 'W'; e.pl = +(s * e.py / 100 - lost).toFixed(2); e.ev = ev; ch = 1; return; }
      lost += s; ts += st;
    }
    e.r = 'L'; e.pl = -+lost.toFixed(2); e.ev = ev; ch = 1;
  });
  if (ch) save();
}
function jrRow(e) {
  const c = e.r === 'L' ? 'dn' : e.r === 'W' ? 'up' : e.r && e.r !== '?' ? 'am' : '';
  const ev = (e.ev || []).map((x, k) => { const w = e.d * (x.c - x.o) > 0; return `<div class=${w ? 'up' : 'dn'}>${fm(x.ts)} · ${k ? 'G' + k : 'Entry'} · ${x.o} → ${x.c} ${x.c > x.o ? '▲' : '▼'} ${w ? '✓' : '✗'}</div>`; }).join('');
  return `<details><summary class=${c}>${fm(e.tg)} · ${e.a} · ${e.d > 0 ? 'BUY' : 'SELL'} · ${e.r || '…'}${e.pl != null && e.r ? ' ' + (e.pl > 0 ? '+' : '') + e.pl : ''}</summary><div class=ev>${ev || 'waiting for the entry candle to close'}</div></details>`;
}
function dayKey(ms) {                                            // group saved journal by the broker account date
  const d = new Date(ms + tzMin(ms) * 60000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}
function drawJBook() {
  const box = $('#jbl'); if (!box) return;
  const day = $('#jbd') ? $('#jbd').value : '', groups = {};
  S.jr.forEach(e => { const k = dayKey(e.tg); if (day && k !== day) return; (groups[k] = groups[k] || []).push(e); });
  const keys = Object.keys(groups).sort().reverse();
  box.innerHTML = keys.length ? keys.map(k => `<div class=jbday><div class=jbhead>${k} · ${groups[k].length} signal${groups[k].length === 1 ? '' : 's'}</div>` + groups[k].sort((a, b) => b.tg - a.tg).map(jrRow).join('') + '</div>').join('') : '<div class=m>No saved journal entries for this date.</div>';
}

/* ---------- scan ---------- */
function barBounds(a) {
  const B = BARS[a];
  if (!B || !B.m.size) return { mn: 0, mx: 0 };
  let mn = Infinity, mx = 0;
  for (const k of B.m.keys()) { if (k < mn) mn = k; if (k > mx) mx = k; }
  return { mn: isFinite(mn) ? mn : 0, mx };
}
function reqHist(code, force = false) {
  if (!code) return false;
  const nowMs = Date.now(), nowSec = Math.floor(srv() / 1000), key = code + '|' + S.tf;
  const st = histReq[key] || { t: 0, n: 0 };
  if (nowMs - st.t < (force ? 900 : 2500)) return false;
  if (nowMs - st.t > 30000) st.n = 0;
  if (st.n >= 5) return false;
  st.t = nowMs; st.n++;
  histReq[key] = st;
  const { mn, mx } = barBounds(code), have = closed(code, S.tf).length;
  const time = have < 60 && mn > 0 && nowSec - mx <= 600 ? mn : nowSec;
  try { window.postMessage({ gsbCmd: 'hist', code, time, offset: histOff(), index: nowMs }, '*'); } catch (e) { }
  return true;
}
function scan() {
  const a = cur(), st = S.tf * 60000, now = srv();
  lastB = Math.floor(now / st);
  if (!a) { LV = null; lastB = -1; return draw(); }
  if (!DB[a] && !BARS[a]) { LV = null; lastB = -1; reqHist(a); return draw(); }   // fetch chart history immediately instead of waiting
  resolveAll();
  const c = closed(a, S.tf);
  if (c.length < 60) { LV = { wait: c.length, a }; lastB = -1; reqHist(a); return draw(); }
  const v = verdict(analyze(c)), last = c[c.length - 1];
  let tg = last.t + S.lead * st; while (tg < now + 20000) tg += st;   // entry always ahead, at least 20 s to prepare
  const stale = now - (AS[a] || 0) > 20000;
  const bz = S.skp && v.d && S.jr.some(e => !e.r && e.a === a && e.tf === S.tf && e.tg !== tg && tg < e.tg + (e.g + 1) * st && e.tg < tg + (S.gale + 1) * st && now < e.tg + (e.g + 3) * st);
  LV = { a, v, tg, hz: Math.round((tg - last.t) / st), at: now, mk: stale ? 'No live ticks from the broker (market closed or feed paused). Signal not valid.' : bz ? 'A previous signal is still running (gale cycle): this one is skipped.' : '' };
  if (v.d && !LV.mk) { logSig(a, v, tg); if (S.auto) beep(); }
  draw();
}
function bt() {
  const a = cur(), c = a ? closed(a, S.tf) : [], py = S.pay / 100;
  if (c.length < 90) return 'Not enough candles yet (' + c.length + '/90). Keep the page open to collect more.';
  const run = lead => {
    let n = 0, e0 = 0, wg = 0, L = 0, net = 0;
    for (let i = 60; i < c.length - lead; i++) {
      const v = verdict(analyze(c.slice(Math.max(0, i - 199), i + 1))); if (!v.d) continue;
      let j = i + lead, lost = 0, res = null, used = i;
      for (let k = 0; k <= S.gale; k++) {
        while (j < c.length && c[j].c === c[j].o) j++;
        if (j >= c.length) { res = 'x'; break; }
        used = j; const s = S.stake * Math.pow(S.mult, k);
        if (v.d * (c[j].c - c[j].o) > 0) { res = k; net += s * py - lost; break; }
        lost += s; j++;
      }
      if (res === 'x') break;
      n++; if (res === null) { L++; net -= lost; } else if (res === 0) e0++; else wg++;
      i = used;
    }
    const nm = ['', 'Next candle', '2nd next candle', '3rd next candle'][lead];
    return n ? `<b>${nm}</b>: ${n} signals · 1st ${e0} · gale ${wg} · L ${L} · entry wins ${(e0 / n * 100).toFixed(1)}% · net ${sg(net)}` : `${nm}: no signals`;
  };
  return [...new Set([1, S.lead])].map(run).join('<br>') + `<br>Break-even entry win rate ${be()}% · ${c.length} candles`;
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
  chart(cur() ? closed(cur(), S.tf) : []);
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
  const st = S.tf * 60000, now = srv(), c = closed(code, S.tf);
  const lastT = c.length ? c[c.length - 1].t : Math.floor(now / st) * st - st;
  let tg = lastT + S.lead * st; while (tg < now + 20000) tg += st;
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
  if (Date.now() - lastTzCheck > 3000) { lastTzCheck = Date.now(); if (detectBrokerTz()) { updateTzOpt(); draw(); } }
  $('#st').textContent = live ? '● ' + (a || '…') : '● no data';
  $('#st').className = 'b' + (live ? '' : ' w');
  if (!live && Date.now() - t0 > 12000) $('#nt').textContent = 'No broker data seen yet. Reload this tab once (the extension must load before the page). Events seen: ' + ([...evs].slice(0, 6).join(', ') || 'none');
  let left = st - s % st, lab = 'Next candle in', cls = 'm';
  if (LV && LV.v && LV.v.d && !LV.mk) {
    const l2 = LV.tg - s, side = LV.v.d > 0 ? 'BUY' : 'SELL';
    if (l2 > 0) { left = l2; lab = `Enter ${side} · ${fm(LV.tg)}`; cls = LV.v.d > 0 ? 'up' : 'dn'; }
    else if (l2 > -10000) { left = 0; lab = `Enter ${side} now`; cls = LV.v.d > 0 ? 'up' : 'dn'; }
    else lab = 'Signal expired: wait for the next scan';
  }
  const q = Math.ceil(left / 1000), tot = (LV && LV.v && LV.tg - s > 0 && left < LV.tg - s + 1) ? Math.max(1000, LV.tg - LV.at) : st;
  $('#cd').textContent = mmss(q);
  $('#lb').textContent = lab; $('#lb').className = cls;
  const cdb = $('#cdb'); if (cdb) cdb.style.width = Math.min(100, Math.max(0, 100 - left / tot * 100)) + '%';
  const clk = $('#clk'); if (clk) clk.textContent = fm(s) + ' · ' + fmtOff(tzMin(s));
  const tfs = $('#tfs'); if (tfs) tfs.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.tf === S.tf));
  const payMin = +S.pay || 0;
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
    if (mb !== mktB && s % st >= 1500) { mktB = mb; mktNote = ''; SCAN.on = true; SCAN.hit = false; SCAN.i = 0; SCAN.round++; drawMkt(); scanStep(); }
  }
  if (!tfSynced && document.querySelector('.items__link--chart-type')) { tfSynced = true; chartTf(S.tf); }
  autoBet();
  const w = $('#abw');
  if (w) {
    w.textContent = !S.ab ? '' : (AB.msg ? 'Auto-bet: ' + AB.msg : (accDemo() ? 'Auto-bet armed (demo account).' : 'Auto-bet armed — LIVE account, real money!'));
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
  try { window.postMessage({ gsbCmd: 'order', code: asset, amount: +amount.toFixed(2), action: dir > 0 ? 'call' : 'put', isDemo: accDemo(), id: Date.now() % 100000000 }, '*'); } catch (e) { }
}
function cycleDone() { AB = ABQ.length ? ABQ.shift() : { a: '', tf: 0, d: 0, k: 0, tg: 0, st: '', rf: 0, msg: '' }; }
function armBet(a, d, tg) {
  if (!a || !d || S.tf !== 1) return;
  if ((AB.st && AB.a === a && AB.tf === 1 && AB.tg === tg) || ABQ.some(b => b.a === a && b.tf === 1 && b.tg === tg)) return;
  const b = { a, tf: 1, d, k: 0, tg, st: 'armed', rf: 0, msg: `Armed ${d > 0 ? 'CALL' : 'PUT'} ${a} @ ${fm(tg)}` };
  if (!AB.st || AB.st === 'armed') AB = b; else ABQ.push(b);
}
function stepBet(b, now, primary) {
  if (b.st === 'armed') {
    if (now >= b.tg && now < b.tg + 2500) {
      const amount = S.stake * Math.pow(S.mult, b.k);
      placeOrder(b.a, b.d, amount);
      b.st = 'placed'; b.msg = `${b.d > 0 ? 'CALL' : 'PUT'} ${amount.toFixed(2)} @ ${fm(b.tg)}${b.k ? ' · gale ' + b.k : ''}`;
    } else if (now > b.tg + 15000) {
      if (primary) cycleDone(); else b.done = true;
    }
    return;
  }
  if (b.st === 'placed') {
    const c = closed(b.a, b.tf).find(x => x.t === b.tg);
    if (!c) return;
    if (c.c === c.o) { if (++b.rf > 3) { if (primary) cycleDone(); else b.done = true; return; } b.tg += b.tf * 60000; b.st = 'armed'; return; }
    if (b.d * (c.c - c.o) > 0) { if (primary) { cycleDone(); if (!AB.st) AB.msg = 'won'; } else b.done = true; return; }
    if (b.k < S.gale) { b.k++; b.tg += b.tf * 60000; b.st = 'armed'; }
    else { if (primary) cycleDone(); else b.done = true; }
  }
}
function autoBet() {                                           // place the entry at the scheduled candle, then gale on losses
  if (!S.ab) { ABQ = []; if (AB.st) cycleDone(); return; }
  if (S.tf !== 1) { ABQ = []; if (AB.st) cycleDone(); AB.msg = '1-min only on this page'; return; }
  const now = srv();
  if (!AB.st && LV && LV.v && LV.v.d && !LV.mk && cur()) armBet(cur(), LV.v.d, LV.tg);
  if (AB.st) stepBet(AB, now, true);
  if (ABQ.length) { ABQ.forEach(b => stepBet(b, now, false)); ABQ = ABQ.filter(b => !b.done); if (!AB.st && ABQ.length) AB = ABQ.shift(); }
}
function scanList() { const p = +S.pay || 0; return Object.keys(CAT).filter(c => CAT[c].pay >= p); }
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
  if (!mktSel) return;
  mktSel = ''; drawMkt();
}
function mktOpen(code) {                                         // detail stays 5s, then returns to the plain row
  if (mktTimer) { clearInterval(mktTimer); mktTimer = null; }
  mktSel = code; mktT = Date.now(); drawMkt();
  mktTimer = setInterval(() => {
    if (Date.now() - mktT >= 5000) { mktClose(); return; }
    const el = sh && sh.querySelector('.mktcd');
    if (el) el.textContent = cdText();
  }, 250);
}
const keepSub = code => code === act || code === S.asset || AB.a === code || ABQ.some(b => b.a === code) || S.jr.some(e => !e.r && e.a === code);
function scorePair(c) {
  if (!c || c.length < 60) return { n: c ? c.length : 0, v: null };
  return { n: c.length, v: verdict(analyze(c)) };
}
function mktAct(kind, code) {                                    // inline row actions in the Market scan list
  if (mktTimer) { clearInterval(mktTimer); mktTimer = null; }
  if (kind === 'ign') { SCAN.ign.add(code); delete SCAN.res[code]; mktSel = ''; drawMkt(); if (SCAN.on && !SCAN.busy) scanStep(); return; }
  const r = SCAN.res[code];
  if (!CAT[code] || !r || !r.v || !r.v.d) return;
  const st = S.tf * 60000, now = srv(), c = closed(code, S.tf);
  const lastT = c.length ? c[c.length - 1].t : (Math.floor(now / st) * st - st);
  let tg = lastT + S.lead * st; while (tg < now + 20000) tg += st;
  const v = r.v;
  logSig(code, v, tg);
  S.asset = code; swDone = true; save();
  lastB = Math.floor(now / st);
  LV = { a: code, v, tg, hz: Math.round((tg - lastT) / st), at: now, mk: '' };
  mktSel = '';
  let abTxt = '';
  if (S.ab) {
    if (S.tf !== 1) abTxt = ' · auto-bet 1m only';
    else { armBet(code, v.d, tg); abTxt = ' · auto-bet armed'; }
  }
  mktNote = `Added ${CAT[code].label} ${v.d > 0 ? 'BUY' : 'SELL'} @ ${fm(tg)} to journal${abTxt}`;
  draw(); drawMkt();
  switchAsset(code, true);
  if (c.length < 90) reqHist(code, true);
}
function autoCatch(code, sc) {                                    // Auto catch: log every market signal like "Add signal", but without moving the chart
  if (!S.ac || !sc || !sc.v || !sc.v.d || SCAN.ign.has(code)) return false;
  if (S.jr.some(e => e.a === code && e.tf === S.tf && !e.r)) return false;   // one live entry per pair at a time
  const st = S.tf * 60000, now = srv(), c = closed(code, S.tf);
  const lastT = c.length ? c[c.length - 1].t : Math.floor(now / st) * st - st;
  let tg = lastT + S.lead * st; while (tg < now + 20000) tg += st;
  logSig(code, sc.v, tg);
  return true;
}
function scanStep() {
  if (!SCAN.on || SCAN.busy) return;
  if (!SCAN.q.length) { SCAN.q = scanList(); SCAN.i = 0; }
  if (SCAN.i >= SCAN.q.length) {
    SCAN.hit = true; SCAN.on = false; SCAN.i = 0; mktB = Math.floor(srv() / (S.tf * 60000)); drawMkt(); return;  // wait for next candle before rescanning
  }
  const code = SCAN.q[SCAN.i];
  if (SCAN.ign.has(code)) { SCAN.i++; drawMkt(); setTimeout(scanStep, 60); return; }
  const c = closed(code, S.tf);
  if (c.length >= 60) {
    SCAN.res[code] = scorePair(c);
    autoCatch(code, SCAN.res[code]);
    SCAN.i++; drawMkt(); setTimeout(scanStep, 120); return;
  }
  SCAN.busy = true;
  const finish = () => {
    const c2 = closed(code, S.tf);
    if (!SCAN.ign.has(code)) { SCAN.res[code] = scorePair(c2); autoCatch(code, SCAN.res[code]); }
    if (!keepSub(code)) { try { window.postMessage({ gsbCmd: 'unscan', code }, '*'); } catch (e) { } }
    SCAN.busy = false; SCAN.i++; drawMkt(); setTimeout(scanStep, 150);
  };
  if (keepSub(code)) {
    reqHist(code, true);
  } else {
    const { mn, mx } = barBounds(code), nowSec = Math.floor(srv() / 1000);
    const time = mn > 0 && nowSec - mx <= 600 ? mn : nowSec;
    try { window.postMessage({ gsbCmd: 'scan', code, time, offset: histOff(), index: Date.now() }, '*'); } catch (e) { }
  }
  setTimeout(() => {
    const c2 = closed(code, S.tf), { mn } = barBounds(code);
    if (c2.length < 60 && mn > 0 && !SCAN.ign.has(code)) {
      try { window.postMessage({ gsbCmd: 'hist', code, time: mn, offset: histOff(), index: Date.now() }, '*'); } catch (e) { }
      setTimeout(finish, 1100);
      return;
    }
    finish();
  }, 1400);
}
function drawMkt() {
  if (!sh) return;
  const rows = Object.entries(SCAN.res).filter(([c, r]) => CAT[c] && !SCAN.ign.has(c) && r && typeof r.n === 'number' && (!r.v || typeof r.v.conf === 'number')).map(([c, r]) => Object.assign({ c }, r)).sort((a, b) => ((b.v && b.v.conf) || 0) - ((a.v && a.v.conf) || 0));
  const sig = rows.filter(r => r.v && r.v.d).length;
  const bd = $('#mbadge');
  if (bd) { bd.hidden = !sig; bd.textContent = sig > 99 ? '99+' : String(sig); }
  $('#mi').textContent = `${rows.length} scanned · ${SCAN.round} rounds · ${sig} signals · ${SCAN.busy ? 'fetching…' : SCAN.on ? 'scanning…' : SCAN.hit ? (sig ? 'stopped · signals' : 'waiting next candle') : 'idle'}` + (mktNote ? ' · ' + mktNote : '');
  const cd = cdText();
  $('#ml').innerHTML = rows.slice(0, 40).map(r => {
    const cm = CAT[r.c] || { label: r.c, pay: 0 }, v = r.v, open = !!(r.c === mktSel && v && v.d);
    const cls = 'mktrow' + (v && v.d ? (v.d > 0 ? ' up' : ' dn') : '') + (open ? ' on' : '');
    const sma = r.sma !== undefined ? r.sma.toFixed(4) : '—';
    const stoch = typeof r.stoch === 'number' ? r.stoch.toFixed(1) : '—';
    const sLabel = v && v.d === 1 && v.conf > 70 ? 'Bullish structure (HH+HL)' : '';
    const bLabel = v && v.d === -1 && v.conf > 70 ? 'Bearish structure (LH+LL)' : '';
    const obLabel = v && v.conf > 70 ? 'At bearish order block' : '';
    const dzLabel = v && v.conf > 70 ? 'Discount zone' : '';
    const eLabel = v && v.d === -1 ? 'EMA 9 below 21 (agreement)' : '';
    const detailLabels = [sLabel, bLabel, obLabel, dzLabel, eLabel].filter(l => l).join(' · ');
    const mcp = v && v.d ? `<button class=mcopy data-a=cp data-c="${r.c}" title="Copy signal"><svg class=ic><use href="#i-copy"/></svg></button>` : '';
    const line = `<div class=mktline><span>${cm.label} · ${cm.pay}% · ${r.n} bars · ${v ? (v.d ? (v.d > 0 ? 'BUY' : 'SELL') : 'no') + ' · ' + v.conf : '…'}</span>${mcp}</div>`;
    const detailLine = detailLabels ? `<div class=mktdetail>${detailLabels}</div>` : '';
    const act = open ? `<div class=mktact><div class=mktmeta><span class=mktsc>Score ${v.conf}</span><span class=mktcd>${cd}</span></div><div class=mktbtns><button class=go data-a=add data-c="${r.c}">Add signal</button><button data-a=ign data-c="${r.c}">Ignore</button></div></div>` : '';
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
#p{--bg:#0f1226;--card:#171b33;--bd:#262c4d;--chip:#20264a;--ink:#eef0ff;--mu:#9aa3c7;--ac:#8080ff;--up:#34d399;--dn:#ff6b70;--wr:#f0b429;position:fixed;top:64px;right:12px;width:400px;max-width:94vw;height:min(760px,calc(100vh - 80px));max-height:none;z-index:2147483647;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:13px/1.45 system-ui,'Segoe UI',sans-serif;border:1px solid var(--bd);border-radius:18px;box-shadow:0 10px 40px #000a;overflow:hidden}
svg.ic{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#h{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--card);border-bottom:1px solid var(--bd);cursor:grab;user-select:none;touch-action:none}#h:active{cursor:grabbing}
.logo{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:linear-gradient(135deg,#5b5bf0,#8b5cf6);color:#fff}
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
.go{display:flex;align-items:center;justify-content:center;gap:8px;border:0;color:#fff;background:linear-gradient(135deg,#5b5bf0,#8b5cf6);padding:12px;font-size:14px}
.ghost{background:var(--chip);border-color:transparent;color:var(--ac)}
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
.sigrow{display:flex;align-items:center;gap:8px}.cp{width:30px;height:30px;padding:0;border-radius:10px;display:grid;place-items:center;background:var(--chip);border:1px solid var(--bd);color:var(--mu);cursor:pointer}.cp:hover{color:var(--ink)}.cp.ok{color:var(--up);border-color:var(--up)}.cp .ic{width:16px;height:16px}
.meta{display:flex;gap:14px}.meta div{display:grid}small,.m{color:var(--mu);font-size:11px}
.up{color:var(--up)}.dn{color:var(--dn)}.am{color:var(--wr)}h3{margin:0;font-size:13px;font-weight:700}
.cdr{display:flex;justify-content:space-between;align-items:center;gap:8px}.cr{display:grid;justify-items:end;font-size:11px;color:var(--mu)}
#cd{font-size:34px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.05}
.bar{height:6px;border-radius:3px;background:var(--chip);overflow:hidden}.bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#5b5bf0,#8b5cf6)}
#gl{display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr));gap:6px}#gl div{background:var(--chip);border-radius:10px;padding:6px 8px;font-size:11px}
.kv{display:flex;justify-content:space-between;color:var(--mu);font-size:12px}.kv b{color:var(--ink)}
.set{display:flex;justify-content:space-between;align-items:center;gap:10px;font-weight:500}.set input[type=number]{width:84px}.set select{max-width:55%}
input[type=checkbox]{appearance:none;width:42px;height:26px;border-radius:13px;background:var(--bd);position:relative;flex:none;cursor:pointer;margin:0}
input[type=checkbox]::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff}
input[type=checkbox]:checked{background:var(--ac)}input[type=checkbox]:checked::after{left:19px}
.mktrow{display:grid;gap:2px;padding:10px 4px;border-bottom:1px solid var(--bd);cursor:default}.mktrow.up,.mktrow.dn{cursor:pointer}.mktrow:hover,.mktrow.on{background:var(--chip)}
.mktline{display:flex;justify-content:space-between;gap:8px}.mktdetail{color:var(--mu);font-size:11px}
.mktline>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mcopy{flex:none;width:26px;height:26px;padding:0;border-radius:8px;display:grid;place-items:center;background:var(--chip);border:1px solid var(--bd);color:var(--mu);cursor:pointer}.mcopy:hover{color:var(--ink)}.mcopy.ok{color:var(--up);border-color:var(--up)}.mcopy .ic{width:14px;height:14px}
.mktact{display:grid;gap:6px;padding:6px 0 2px;font-size:12px}.mktmeta{display:flex;justify-content:space-between;align-items:center}.mktsc{color:var(--mu)}.mktcd{color:var(--wr);font-variant-numeric:tabular-nums}.mktbtns{display:flex;gap:6px}.mktbtns button{flex:1;padding:7px 6px;font-size:12px}
details{border-bottom:1px solid var(--bd);padding:6px 0}summary{cursor:pointer;font-weight:600}.ev{color:var(--mu);font-size:11px;padding:4px 0 0 10px}
.jbday{display:grid;gap:2px;margin:10px 0}.jbhead{font-size:11px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.4px;border-bottom:1px solid var(--bd);padding-bottom:4px}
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
</defs></svg>
<div id=p>
<div id=h><div class=logo><svg class=ic><use href="#i-logo"/></svg></div><b>Goshen Signal Bot</b><span id=st class="b w">● …</span><button id=mn title="Minimize">–</button></div>
<div id=w><div id=c>
<section class="v" id=v-scan>
 <select id=as></select>
 <div class=chips id=tfs><button data-tf=1>1 min</button><button data-tf=2>2 min</button><button data-tf=3>3 min</button><button data-tf=5>5 min</button><button data-tf=10>10 min</button></div>
 <div class=card><canvas id=cv></canvas></div>
 <div class=card><div class=cdr><div><div id=lb class=m>Next candle in</div><div id=cd>--:--</div></div><div class=cr><span id=clk></span></div></div><div class=bar><i id=cdb></i></div></div>
 <button class=go id=sn><svg class=ic><use href="#i-scan"/></svg>Scan now</button>
 <label class="card set"><span>Scan every candle (auto)</span><input type=checkbox data-k=auto></label>
 <div class="card hero"><div id=sc><b id=scv>--</b></div><div class=hr><div class=sigrow><div id=sig class=pill>–</div><button class=cp id=cp title="Copy signal" hidden><svg class=ic><use href="#i-copy"/></svg></button></div><div id=scm class=m></div><div class=meta><div><small>Asset</small><b id=ra>-</b></div><div><small>TF</small><b id=rt>-</b></div><div><small>Payout</small><b id=rp>-</b></div></div></div></div>
 <div class=card id=glc hidden><h3>Entry and gale</h3><div id=gl></div></div>
 <div class=card><h3>Patterns</h3><div id=pt class=chips></div><div id=nt class=m></div><div class=kv><span>Agreement <b id=agr>-</b></span><span>Break-even <b id=be>-</b></span></div></div>
 <button class="go ghost" id=bt><svg class=ic><use href="#i-back"/></svg>Backtest</button><div id=btr class=m></div>
 <p id=disc class=m style="margin:0">Educational tool, not financial advice. OTC prices are generated by the broker: test with the backtest and the journal on a demo account before trusting any signal.</p>
</section>
<section class="v" id=v-mkt hidden>
 <div class=r><button class=go id=ms><svg class=ic><use href="#i-scan"/></svg>Scan market</button><button id=mx>Stop</button></div>
 <div class=m id=mi>Market scan idle.</div>
 <div class=card><div id=ml></div></div>
 <label class="set"><span>Auto catch signals</span><input type=checkbox data-k=ac></label>
 <div class=m>Fetches history for every OTC pair at or above the payout setting over the socket (does not move the chart). Ranks by score; stops after a round that finds signals. Click a signal row for score, countdown and Add signal / Ignore (closes after 5s). Add logs to the journal (and arms auto-bet if on) without leaving this tab. Auto catch logs every market signal like Add.</div>
</section>
<section class="v" id=v-jr hidden>
 <div class=card><h3>Journal</h3><div id=st2></div><div id=jl></div>
  <div class=r><button class=ghost id=cl>Clear</button><button class=ghost id=jb>JBook</button></div>
  <div id=jbk hidden><div class=set><span>Filter by date</span><input type=date id=jbd></div><div id=jbl></div></div>
 </div>
</section>
<section class="v" id=v-set hidden>
 <div class=card><h3>Entry and gale</h3>
  <div class=set><span>Entry candle</span><select data-k=lead><option value=1>Next</option><option value=2>2nd next</option><option value=3>3rd next</option></select></div>
  <div class=set><span>Gale</span><select data-k=gale><option value=0>Off</option><option value=1>1st gale</option><option value=2>2nd gale</option></select></div>
  <div class=set><span>Stake</span><input data-k=stake type=number step=0.01 min=0.01></div>
  <div class=set><span>Multiplier</span><input data-k=mult type=number step=0.1 min=1 max=5></div>
  <label class="set"><span>Skip signals during a gale cycle</span><input type=checkbox data-k=skp></label>
  <label class="set"><span>Auto-bet on signal (real orders)</span><input type=checkbox data-k=ab></label>
  <div id=abw class=m></div>
 </div>
 <div class=card><h3>Broker</h3>
  <div class=set><span>Payout %</span><input data-k=pay type=number min=50 max=99></div>
  <div class=set><span>Min quality</span><select data-k=minq><option value=low>Low</option><option value=medium>Medium</option><option value=high>High</option></select></div>
  <div class=set><span>Timezone</span><select data-k=tz><option value=auto>Auto</option>${[-720, -660, -600, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 390, 420, 480, 540, 570, 600, 660, 720, 780, 840].map(m => `<option value="${m}">${fmtOff(m)}</option>`).join('')}</select></div>
 </div>
 <div class=card><h3>Panel</h3><button class=ghost id=rp2>Reset panel position</button><small>Drag the title bar to move the panel. On the left half of the screen the menu moves to the left.</small></div>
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
  const num = ['lead', 'gale', 'stake', 'mult', 'pay'];
  sh.querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k, box = el.type === 'checkbox';
    el[box ? 'checked' : 'value'] = S[k];
    el.onchange = () => {
      S[k] = box ? el.checked : num.includes(k) ? +el.value : el.value;
      save(); lastB = -1; draw();
      if (k === 'tz') { updateTzOpt(); drawMkt(); }
    };
  });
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
  $('#jb').onclick = () => { const b = $('#jbk'); b.hidden = !b.hidden; if (!b.hidden) drawJBook(); };
  $('#jbd').onchange = () => drawJBook();
  sh.querySelectorAll('#nv button').forEach(b => b.onclick = () => setTab(b.dataset.v));
  $('#rp2').onclick = () => { placeDefault(); save(); };
  $('#ms').onclick = () => { SCAN.on = true; scanStart(); };
  $('#mx').onclick = () => { SCAN.on = false; SCAN.hit = false; mktNote = ''; drawMkt(); };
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
load().then(() => { detectBrokerTz(); build(); updateTzOpt(); draw(); chart(cur() ? closed(cur(), S.tf) : []); ui(); setInterval(ui, 500); });
