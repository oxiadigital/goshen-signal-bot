# Changelog

All notable changes to this extension are documented here.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).
Version numbers match `manifest.json` and `README.txt`.

## [1.6.0] - 2026-12-01

### Changed
- Panel visual overhaul to match the new template: card-based dark UI, vertical side menu with **Signal / Market / Journal / Settings** views, SVG icons, draggable title bar with minimize and "Reset panel position", and a side that flips to the left when the panel sits on the left half of the screen.
- Signal view now shows a conic-gradient score ring, a signal pill, asset/tf/payout meta, timeframe chips (1/2/3/5 min), a countdown card with a progress bar and broker clock, and the entry/gale and patterns cards.
- Added a live candle chart on the signal view (`chart()` on `#cv`): last 60 closed candles, FVG bands and the EMA 9 line, drawn with the same colours as the app.
- Settings moved into their own tab (entry candle, gale, stake, multiplier, payout, min quality, timezone, skip-in-gale, auto-bet + live-account warning); tab choice persists in `S.tab` and panel position in `S.pos`.
- Settings: the separate **Behavior** card was removed; "Skip signals during a gale cycle" and "Auto-bet on signal (real orders)" now sit inside the **Entry and gale** card.
- Signal view: the chart card now sits right after the timeframe chips, and a **10 min** timeframe button was added. `chartTf()` now also switches the broker chart to its **M10** timeframe (the broker offers M1–M5 and M10); if the link is missing it hides the picker instead of leaving it open.
- Pattern chips are now colour-coded by direction: bullish factors (e.g. *Sell-side liquidity sweep*, *Inside bullish FVG*, *At bullish order block*, *Discount zone*) render green with a ▲, bearish factors (e.g. *EMA 9 below 21*, *SMA7 Sell*) render red with a ▼ and a tinted border/background.
- The panel now has a fixed height (`min(760px, 100vh - 80px)`) so it no longer grows/shrinks per tab; the body (`.c`) scrolls internally, and minimize (`#p.min`) collapses to the header.
- The timeframe chip row (`#tfs`) scrolls horizontally with the scrollbar hidden (`scrollbar-width:none`, `::-webkit-scrollbar{display:none}`) instead of wrapping.
- Custom vertical scrollbar on the panel body: track uses the nav colour (`var(--card)`), thumb uses the content background (`var(--bg)`).
- Market: new **Auto catch** checkbox under the signal list. When ticked, every signal the scan finds is logged to the journal exactly like **Add signal** (same entry-time calculation) but without switching the chart or arming auto-bet; at most one live (unresolved) entry per pair at a time. The checkbox reads just **Auto catch signals**; the "logs every market signal like Add" explanation is in the Market description text below the list.
- Journal: **Clear** now clears only the list on the current screen (`jrClearedAt`); all saved entries in `S.jr` are kept. A new **JBook** button opens the full saved journal grouped by broker-account date with a date filter.
- Signal view: a **copy** icon now sits right after the trade badge (`#cp`, in a `sigrow` wrapper with `#sig`). It is shown only for a live signal and copies `pair · payout% · tf`, `🟢/🔴 BUY/SELL · Quality`, `Score x/100 · agreement a/b`, a blank line, then `Entry: HH:MM` and one `Gk: HH:MM` per gale step, all in the broker timezone.
- Market: every signal row now has its own copy icon (`button.mcopy[data-a=cp]`) in the line, so its signal can be copied without opening the detail. Both buttons share `sigText()` / `copyText()`; the row copy computes its entry time the same way as Add.

### Code changes

`manifest.json` / `README.txt` — version bump:
```diff
-  "version": "1.5.0",
+  "version": "1.6.0",
-  "permissions": ["storage"],
+  "permissions": ["storage", "clipboardWrite"],
```

`panel.js` — state and layout:
```diff
-var S = { ..., ab: false, tz: 'auto', jr: [] };
+var S = { ..., ab: false, tz: 'auto', tab: 'sig', pos: null, jr: [] };
+function chart(c) { /* candles + FVG + EMA 9 on #cv */ }
+function place(x, y) { /* clamp + flip nav side */ }
+function placeDefault() { ... }
-function setTab(t){ /* two tabs vs/vm */ }
+function setTab(t){ /* four views + nav state */ }
-function draw(){ /* text-only score line */ }
+function draw(){ /* score ring #sc + pill #sig + chart() */ }
```

`panel.js` — auto catch + saved journal:
```diff
+function autoCatch(code, sc) { /* log like Add, no chart switch, one live per pair */ }
+function copySig() { /* clipboard text: pair/tf, side/quality, score/agreement, entry + G times */ }
+function sigText(code, v, tg) { ... }  +function copyText(txt, btn) { ... }  +function copyMkt(code, btn) { ... }
+function jrRow(e) { ... }  +function dayKey(ms) { ... }  +function drawJBook() { ... }
+SCAN.res[code] = scorePair(c); autoCatch(code, SCAN.res[code]);
+const vis = S.jr.filter(e => !jrClearedAt || (e.lg || 0) > jrClearedAt);
-$('#cl').onclick = () => { S.jr = []; save(); draw(); };
+$('#cl').onclick = () => { jrClearedAt = Date.now(); draw(); };
+$('#jb').onclick = () => { /* toggle #jbk + drawJBook() */ };
```

`README.txt` — docs:
```diff
- builds 1/2/3/5-minute candles
+ builds 1/2/3/5/10-minute candles
+ MARKET SCAN: tick Auto catch to log every found signal into the journal
+ JOURNAL: Clear clears only the screen; JBook views all saved entries by date
```

### Added
- `#cv` canvas chart, `#sc`/`#scv` score ring, `#scm` meta, `#clk` clock, `#cdb` countdown bar, `#rp2` reset button, nav `#nv` and `#tfs` timeframe chips.
- Market nav badge (`#mbadge`): a green count above the **Market** icon showing the number of signals from the latest market scan (`drawMkt()` sets it from `SCAN.res`, hidden at 0, capped at `99+`).
- Auto catch (`data-k=ac`, persisted `S.ac`) and the JBook panel (`#jb`, `#jbk`, `#jbd`, `#jbl`) plus `jrRow()` / `dayKey()` / `drawJBook()` helpers; journal entries now store `lg` (logged-at ms) so Clear can hide entries logged before the click.
- Copy signal button (`#cp`, `copySig()`, `i-copy` icon) after the trade badge, plus a per-row copy button in the Market list (`copyMkt()`); `clipboardWrite` permission added to `manifest.json`.

## [1.5.0] - 2026-12-01

### Changed
- Stochastic (14, 3) weight doubled in `engine.js` `analyze(c)`: oversold (`< 20`) now adds `+1` and overbought (`> 80`) adds `-1` to the score (previously `±0.5`), giving it the same weight as the other full-strength signals.

### Removed
- Dead `computeSMA()` and `computeStochastic()` helpers in `panel.js` (defined but never called; SMA/Stochastic scoring lives in `engine.js` `analyze(c)`).

### Code changes

`engine.js` — Stochastic score weight:
```diff
-  const st=stoch(c,14,3);if(st<20)add('Stoch '+st.toFixed(0),.5);else if(st>80)add('Stoch '+st.toFixed(0),-.5);
+  const st=stoch(c,14,3);if(st<20)add('Stoch '+st.toFixed(0),1);else if(st>80)add('Stoch '+st.toFixed(0),-1);
```

`panel.js` — removed unused helpers:
```diff
-function computeSMA(candles, period = 7) { ... }
-function computeStochastic(candles, period = 14, kSmooth = 3) { ... }
 function mktClose() {
```

## [1.4.0] - 2026-11-30

### Added
- Broker account timezone support (`S.tz = 'auto'` default + manual offset selector in Settings): `detectBrokerTz()` reads the active broker account timezone from the page's visible `UTC±H` / `GMT±H` clock indicator, Socket.IO timezone fields, or `localStorage`, and `fm()` formats entry times, gale plan times, auto-bet status, and journal timestamps in that timezone.
- `hist` socket command in `hook.js` (`loadHistoryPeriod` with validated `offset` 3600–86400s) and `reqHist()` / `histOff()` in `panel.js` (`Math.max(9000, S.tf * 60 * 120)`), plus automatic back-paging from the earliest loaded bar when `< 60` closed candles exist.
- `ABQ` queue + `armBet()` / `stepBet()` helpers in `panel.js` so multiple signals added from Market scan execute `openOrder` once at their entry times when Auto-bet (`S.ab`, 1m only) is active, without dropping an active gale cycle.

### Changed
- Market scan **Add signal** (`mktAct('add', code)`) no longer switches away from the Market scan tab (`setTab('sig')` removed). It logs the signal immediately into `S.jr`, sets `S.asset` and `LV` (preserving `LV` across `switchAsset(code, true)`), arms Auto-bet if enabled (`1m`), switches the chart, requests chart history if `< 90` candles exist, and displays confirmation in `#mi`.
- `switchAsset()`, timeframe changes (`tf`), `scan()`, and `scanStep()` now request `loadHistoryPeriod` via `reqHist()` / `histOff()` so switching pairs or using 2m/3m/5m timeframes loads >= 60–120 candles immediately instead of waiting for live ticks.
- `scanStep()` shares `scorePair(c)` across all branches (including async fetches) and uses `keepSub(code)` so `act`, `S.asset`, active `AB`/`ABQ`, and unresolved `S.jr` pairs are never unsubscribed (`unscan`).
- Removed the `"Entry moved to a later candle (not enough time to prepare)."` notice in `draw()` (`#nt` now shows `L.mk || ''`), since the exact entry time is already shown on the signal countdown and gale table.
- Signal score line (`#sc`) now displays the catalog label (e.g. `KES/USD OTC`) instead of the raw asset code (`KESUSD_otc`).
- Market scan inline row detail (`.mktact`) now shows Score and countdown on the first line and the two action buttons (**Add signal** / **Ignore**) inline underneath, with `SMA7 / Stoch` removed.
- Double-clicking a row in Market scan (`#ml.ondblclick`) switches the broker's visible chart to that pair (`switchAsset`) while staying on the Market scan tab.
- Market scan automatically refreshes (`SCAN.on = true`, `SCAN.i = 0`, `SCAN.round++`) when the `S.tf` candle timer expires after a `SCAN.hit` pause (unless manually stopped).
- Market scan now runs one round per candle and pauses (`waiting next candle` / `stopped · signals`) until the next `S.tf` candle opens, avoiding redundant rescans on unchanged closed candles.
- Wired directional **SMA 7 / 20 / 50** (`SMA7 Buy` / `SMA7 Sell`) and **Stochastic (14, 3)** (`Stoch <value>` when `< 20` or `> 80`) into `engine.js` `analyze(c)` so they appear as Signal tab agreement chips, run in Backtest, and score consistently in Market scan.
- `manifest.json`, `README.txt`, and `AGENTS.md` updated and bumped to `1.4.0`.

### Fixed
- Market scan **Add signal** previously failed to log to the journal or arm Auto-bet when `AS[code]` had no recent live tick (`stale`), and previously wiped `LV` via `switchAsset()` and `setTab('sig')`.
- `tick()` and `walk()` immediately re-run `scan()` when missing ticks or `loadHistoryPeriodFast` bars arrive for a waiting/switched pair, and `ui()` periodically runs `resolveAll()` while pending journal entries exist.
- Market scan async fetch branch now computes `sma`, `stoch`, and confidence adjustments uniformly via `scorePair()`.

### Code changes

`hook.js` — `hist` command and configurable `offset`:
```diff
+  const offOk = v => typeof v === 'number' && isFinite(v) && v >= 3600 && v <= 86400 ? Math.floor(v) : 9000;
   ...
-      write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: 9000, period: 60 });
+      write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: off, period: 60 });
+  } else if (m.gsbCmd === 'hist' && clean(m.code)) {
+    write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: off, period: 60 });
```

`panel.js` — broker timezone formatting, `reqHist`, Market scan Add signal, and `ABQ`:
```diff
-var S = { ..., ab: false, jr: [] };
+var S = { ..., ab: false, tz: 'auto', jr: [] };
+const histOff = () => Math.max(9000, (+S.tf || 1) * 60 * 120);
+function detectBrokerTz() { ... }
+const fm = ms => { const d = new Date(ms + tzMin(ms) * 60000); return ...; };
...
+function reqHist(code, force = false) { ... postMessage({ gsbCmd: 'hist', code, time, offset: histOff(), ... }) ... }
...
 function mktAct(kind, code) {
   ...
-  S.asset = code; save(); LV = null; lastB = -1; mktSel = ''; drawMkt();
-  switchAsset(code); setTab('sig'); scan();
+  logSig(code, v, tg);
+  S.asset = code; swDone = true; save(); lastB = Math.floor(now / st);
+  LV = { a: code, v, tg, hz: ..., at: now, mk: '' };
+  if (S.ab && S.tf === 1) armBet(code, v.d, tg);
+  draw(); drawMkt(); switchAsset(code, true); if (c.length < 90) reqHist(code, true);
 }
```

`manifest.json` / `README.txt` / `AGENTS.md`:
```diff
-  "version": "1.3.0",
+  "version": "1.4.0",
```

New files: none.

## [1.3.0] - 2026-11-30

### Added
- Payout filter: the pair dropdown lists only enabled OTC pairs whose broker payout is at least the panel's Payout % (`S.pay`); the currently selected pair stays visible even if its payout drops.
- Click switching: `switchAsset()` opens the broker's asset picker, searches by the label **without** the trailing "OTC" (a trailing "OTC" returns zero rows), clicks `a.alist__link`, and hides the picker wrapper. The visible chart now moves; the socket `switch` remains the fallback.
- Chart timeframe sync: changing the bot timeframe (1/2/3/5 min) clicks the broker's own `M1/M2/M3/M5` menu item, so the chart matches the analysis. It also syncs once on load and after a pair switch; the broker keeps sending 1m bars, so `BARS` is unaffected.
- Auto-bet (`S.ab`, off by default): `AB` places the broker's 60-second `openOrder` on the current account at `LV.tg` and follows the gale plan on closed-candle losses. 1-minute only, with a red live-account warning; never fed by the scanner.
- "Market scan" tab: `SCAN` loops over payout-matching pairs, fetches missing history with background `subfor` + `loadHistoryPeriod`, scores `closed(code, tf)`, and ranks the results without moving the chart or unsubscribing `act`.
- Market scan row actions: only signal rows are clickable; clicking one expands an inline detail inside the row (score, countdown to the next candle close, **Add signal / Ignore**) that auto-closes after 5 s. Add sets `S.asset` + `switchAsset` and opens the Signal tab; Ignore adds the code to the session `SCAN.ign`. The scanner stops at the end of a round that found signals (`stopped · signals`).

### Changed
- `CAT[code]` is now `{label, pay}` instead of a plain label; the dropdown rebuild key includes `S.pay`.
- `hook.js` accepts `switch`, `scan`, `unscan` and `order` commands and validates every field.
- The per-candle scan trigger is now `if ((S.auto || S.ab) && ...)`, so Auto-bet keeps getting fresh signals even when "Scan every candle" is off.
- `README.txt`, `AGENTS.md` and the description document the picker click, auto-bet and scanner; version bumped to 1.3.0.

### Changed
- SMA7 and 80/20 stochastic oscillator integrated into signal scoring; confidence adjusted ±5 when price > SMA7 and stochastic > 80, or price < SMA7 and stochastic < 20 (capped 0‑100); values stored in `SCAN.res` and rendered alongside the detail as `"SMA7: XXX / Stoch YY"`.

### Fixed
- The picker search no longer types the trailing "OTC" (the broker's filter strips it to `audcad otc` and matches nothing).
- Market scan ignores result entries that lack a catalog pair or valid bar/score fields (previously showed undefined rows).
- `pickerShow/Hide` now target the pair picker's own `.drop-down-modal-wrap` (`closest`), so hiding one picker cannot hide the chart-type modal now that both exist.
- The scanner skips `act` and the selected `S.asset`, so scanning never sends `unsubfor` for the live chart or selected pair.

### Code changes

`hook.js` — command dispatcher instead of a single switch handler:
```diff
-  if (!m || m.gsbCmd !== 'switch' || !IO || IO.readyState !== 1) return;
-  ... write changeSymbol / unsubfor / subfor / loadHistoryPeriod ...
+  if (m.gsbCmd === 'switch' && clean(m.code)) {
+    write('changeSymbol', { asset: m.code, period: 60 });
+    if (clean(m.old) && m.old !== m.code) write('unsubfor', m.old);
+    write('subfor', m.code);
+    write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: 9000, period: 60 });
+  } else if (m.gsbCmd === 'scan' && clean(m.code)) {
+    write('subfor', m.code);
+    write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: 9000, period: 60 });
+  } else if (m.gsbCmd === 'unscan' && clean(m.code)) {
+    write('unsubfor', m.code);
+  } else if (m.gsbCmd === 'order' && clean(m.code) && amtOk(m.amount) && (m.action === 'call' || m.action === 'put')) {
+    write('openOrder', { asset: m.code, amount: +m.amount, action: m.action, isDemo: m.isDemo ? 1 : 0, requestId: ..., optionType: 100, time: 60 });
+  }
```

`panel.js` — catalog, payout filter:
```diff
-  const m = {}; ... m[r[1]] = r[2] || r[1];
+  const m = {}; ... m[r[1]] = { label: r[2] || r[1], pay: typeof r[5] === 'number' ? r[5] : 0 };
...
-  const codes = Object.keys(CAT).sort((x, y) => (CAT[x] || x).localeCompare(CAT[y] || y));
+  const payMin = +S.pay || 0;
+  let codes = Object.keys(CAT).filter(c => CAT[c].pay >= payMin);
+  if (S.asset !== 'auto' && S.asset in CAT && !codes.includes(S.asset)) codes.push(S.asset);
+  codes.sort((x, y) => CAT[x].label.localeCompare(CAT[y].label));
+  const ck = codes.join() + '|' + payMin;
```

`panel.js` — click switching with picker hide + fallback:
```diff
-function switchAsset(code) {
-  try { window.postMessage({ gsbCmd: 'switch', code, ... }, '*'); } catch (e) {}
-  LV = null; draw();
-}
+function switchAsset(code) {
+  LV = null; lastB = -1; draw(); pickerShow();
+  const label = CAT[code] && CAT[code].label;
+  if (!label) { switchSocket(code); return; }
+  if (tryClick(label)) return;
+  const root = document.querySelector('a.pair-number-wrap');
+  if (!document.querySelector('.drop-down-modal--quotes-list')) root.click();
+  let n = 0;
+  const step = () => { if (tryClick(label)) return; if (++n >= 30) { switchSocket(code); return; } setTimeout(step, 120); };
+  setTimeout(step, 250);
+}
+function tryClick(label) {
+  const a = findRow(label);
+  if (a) { a.click(); setTimeout(pickerHide, 40); return true; }
+  const inp = ...;
+  const q = label.replace(/\s+OTC$/i, '').trim() || label;   // trailing "OTC" breaks the broker filter
+  if (inp && inp.dataset.gsb !== q) { setNative(inp, q); inp.dispatchEvent(new Event('input', { bubbles: true })); ... }
+}
```

`panel.js` — chart timeframe follows the bot:
```diff
+function chartTf(tf) {
+  const link = document.querySelector('.items__link--chart-type');
+  const label = 'M' + tf, cur = link && link.querySelector('.counter__icon');
+  if (!link || (cur && cur.textContent.trim() === label)) return;   // already in step
+  tfShow();
+  const pick = () => { const a = [...document.querySelectorAll('.drop-down-modal--chart-type .time-frames-block a')].find(x => x.textContent.trim() === label); if (a) { a.click(); setTimeout(tfHide, 40); return true; } };
+  if (!pick() && !link.classList.contains('active')) link.click();
+  ... retry pick() every 120 ms ...
+}
+el.onchange = () => { ...; if (k === 'tf') chartTf(S.tf); };
+  if (!tfSynced && document.querySelector('.items__link--chart-type')) { tfSynced = true; chartTf(S.tf); }  // once on load
```

`panel.js` — auto-bet state machine:
```diff
+  if ((S.auto || S.ab) && (nT || hasBar) && a) { const b = Math.floor(s / st); if (b !== lastB && s % st >= 1500) scan(); }
+function autoBet() {
+  if (!S.ab) { if (AB.st) cycleDone(); return; }
+  if (S.tf !== 1) { if (AB.st) cycleDone(); AB.msg = '1-min only on this page'; return; }
+  if (!AB.st && LV && LV.v && LV.v.d && !LV.mk && cur()) AB = { a: cur(), tf: S.tf, d: LV.v.d, k: 0, tg: LV.tg, st: 'armed', rf: 0, msg: '' };
+  if (AB.st === 'armed' && now >= AB.tg && now < AB.tg + 2500) {
+    const amount = S.stake * Math.pow(S.mult, AB.k);
+    placeOrder(AB.a, AB.d, amount); AB.st = 'placed';
+  }
+  if (AB.st === 'placed') { const c = closed(AB.a, AB.tf).find(x => x.t === AB.tg); ... gale / win / reset ... }
+}
+function placeOrder(asset, dir, amount) {
+  window.postMessage({ gsbCmd: 'order', code: asset, amount: +amount.toFixed(2), action: dir > 0 ? 'call' : 'put', isDemo: accDemo(), id: Date.now() % 100000000 }, '*');
+}
```

`panel.js` — Market scan tab:
```diff
+<div class=r><button class=go id=t1>Signal</button><button id=t2>Market scan</button></div><div id=vs>
...
+<div id=vm style="display:none"><div class=r><button class=go id=ms>Scan market</button><button id=mx>Stop</button></div><div class=m id=mi></div><div id=ml></div></div>
+function scanStep() {
+  if (!SCAN.on || SCAN.busy) return;
+  const code = SCAN.q[SCAN.i];
+  if (code === act || code === S.asset) { ...score only, no unsubfor... }   // keep the live chart feed
+  ...
+  window.postMessage({ gsbCmd: 'scan', code, time: Math.floor(srv() / 1000), index: Date.now() }, '*');
+  ... 1.4s later: score, postMessage({ gsbCmd: 'unscan', code }), next
+}
```

`panel.js` — inline scan-row detail:
```diff
+function cdText() { const p = Math.max(1, +S.tf || 1) * 60; let s = Math.ceil(p - (srv() / 1000) % p); ... }
+function mktClose() { ...; mktSel = ''; drawMkt(); }
+function mktOpen(code) { mktSel = code; mktT = Date.now(); drawMkt(); mktTimer = setInterval(() => { ... 5000 ... }, 250); }
...
+  if (SCAN.i >= SCAN.q.length) {
+    const any = Object.keys(SCAN.res).some(c => !SCAN.ign.has(c) && SCAN.res[c].v && SCAN.res[c].v.d);
+    if (any) { SCAN.hit = true; SCAN.on = false; SCAN.i = 0; drawMkt(); return; }   // no next round
+    SCAN.i = 0; SCAN.round++;
+  }
...
+    const act = open ? `<div class=mktact><span class=mktsc>Score ${v.conf}</span><span class=mktcd>${cd}</span><button ...>Add signal</button><button ...>Ignore</button></div>` : '';
+    return `<div class="${cls}" data-c="${r.c}">${line}${act}</div>`;
...
+  $('#ml').onclick = e => {
+    const b = e.target.closest('button[data-a]');
+    if (b) { mktAct(b.dataset.a, b.dataset.c); return; }
+    const r = e.target.closest('.mktrow');
+    if (!r || (!r.classList.contains('up') && !r.classList.contains('dn'))) return;
+    if (r.dataset.c === mktSel) mktClose(); else mktOpen(r.dataset.c);
+  };
```

`manifest.json` / `README.txt` — version and copy:
```diff
-  "version": "1.2.0",
+  "version": "1.3.0",
- The broker's chart drawing may keep the previous symbol; the bot follows the pair you chose. It never places trades,
+ Choosing an OTC pair clicks the broker's own asset picker, so the chart moves to that pair as well.
+ AUTO-BET (off by default): ... places the broker's own 60-second order on the CURRENT account ...
```

`AGENTS.md` — invariants and formats:
```diff
-- Read-only except the pair switch ... Never send order/trade/click events, never drive the broker UI ...
+- Allowed broker actions are limited to: (1) the pair switch ... (2) scanner subscriptions ... (3) openOrder only when Auto-bet is enabled ...
+- Auto-bet defaults to off, must stay gated to `S.tf === 1`, and must show the live-account warning.
```

New files: none.

## [1.2.0] - 2026-11-30

### Added
- Pair switching from the panel: the asset dropdown lists every **enabled OTC** asset from the broker's `updateAssets` catalog, and selecting one sends the broker's own sequence on the live socket (`changeSymbol` → `unsubfor <old>` → `subfor <new>` → `loadHistoryPeriod`).
- The chosen OTC pair is saved and re-applied once per page load, after `chafor` reveals the broker's current chart asset.
- `switchAsset(code)` posts `{gsbCmd:'switch', code, old, time, index}` to `hook.js`; the hook validates the code and writes the frames. No order/trade events are ever sent.

### Changed
- `hook.js` keeps the Socket.IO socket (`IO`) and accepts the switch command; incoming frames are still forwarded untouched.
- `act` follows `chafor` (`[["GBPJPY_otc",100]]`); history/ticks only set it when empty or when they belong to the selected pair, so a multi-asset `updateStream` no longer makes `act` rotate.
- The asset dropdown rebuilds only when the catalog changes; a `selLock` guard stops programmatic rebuilds from firing a real switch.
- `scan()` resets `lastB` while the selected pair has no data, so it retries and shows a signal as soon as bars/ticks arrive instead of waiting for the next candle.
- `manifest.json` and `README.txt` bumped to 1.2.0.

### Fixed
- A saved pair was reset to `auto` on load because the self-heal ran before `updateAssets`; it now waits for `chafor` + a non-empty catalog.
- Switching now unsubscribes the real chart asset (`chafor`), not a stale `act`, and a switch mid-candle no longer locks out the scan until the next minute.

### Docs
- `AGENTS.md`: documents the outgoing switch exception, `updateAssets`/`chafor`/`updateStream` shapes, and that the broker's visible chart does not follow a socket-only switch.
- `README.txt`: explains OTC-only pair switching and the visible-chart caveat.

### Code changes

Exact edits in this release, so a contributor agent does not need to diff every file. Paths are relative to repo root. **New files: none.**

#### `hook.js`

The patch now captures the Socket.IO socket and writes the switch sequence:

```diff
-  function P(u, p) {
-    const ws = p === undefined ? new W(u) : new W(u, p);
-    ws.addEventListener('message', e => parse(e.data));
-    return ws;
-  }
+  let IO = null;                                      // the socket that carries Socket.IO traffic
+  function P(u, p) {
+    const ws = p === undefined ? new W(u) : new W(u, p);
+    ws.addEventListener('message', e => { parse(e.data).then(ok => { if (ok) IO = ws; }); });
+    return ws;
+  }
...
+  const clean = s => typeof s === 'string' && /^[A-Za-z0-9#._-]{1,40}$/.test(s);
+  addEventListener('message', ev => {
+    const m = ev.data;
+    if (!m || m.gsbCmd !== 'switch' || !IO || IO.readyState !== 1) return;
+    if (!clean(m.code)) return;
+    const out = [
+      ['changeSymbol', { asset: m.code, period: 60 }],
+      ...(clean(m.old) && m.old !== m.code ? [['unsubfor', m.old]] : []),
+      ['subfor', m.code],
+      ['loadHistoryPeriod', { asset: m.code, index: m.index, time: m.time, offset: 9000, period: 60 }]
+    ];
+    out.forEach(([n, d]) => { try { IO.send('42' + JSON.stringify([n, d])); } catch (e) {} });
+  });
```

#### `panel.js`

1. OTC catalog + globals:

```diff
-var DB = {}, BARS = {}, AS = {}, off = 0, ...
+var DB = {}, BARS = {}, AS = {}, CAT = {}, off = 0, ..., selLock = 0, sawChafor = false, swDone = false;
...
-addEventListener('message', e => { ...; walk(m.j); });
+function catalog(j) {                                  // updateAssets rows: ..., otc@9, ..., enabled@14
+  const r0 = Array.isArray(j) && j[0];
+  if (!Array.isArray(r0) || typeof r0[1] !== 'string' || typeof r0[14] !== 'boolean') return false;
+  const m = {}; j.forEach(r => { if (Array.isArray(r) && typeof r[1] === 'string' && r[9] === 1 && r[14]) m[r[1]] = r[2] || r[1]; });
+  if (Object.keys(m).length < 5) return false;
+  CAT = m; return true;
+}
+addEventListener('message', e => { ...; if (!catalog(m.j)) walk(m.j); });
```

2. `chafor` sets `act`; history/ticks do not steal it:

```diff
     if (j.length === 3 && ...) return tick(j[0], j[1], j[2]);
+    if (j.length === 1 && Array.isArray(j[0]) && j[0].length === 2 && ...) { act = j[0][0]; sawChafor = true; return; }   // chafor
...
-      act = j.asset;
+      if (!act || j.asset === S.asset) act = j.asset;
-      act = a;
+      if (!act || a === S.asset) act = a;
-  if (!act) act = a;
+  if (!act || a === S.asset) act = a;
```

3. `scan()` retries while the new pair has no data:

```diff
-  if (!a || (!DB[a] && !BARS[a])) { LV = null; return draw(); }
+  if (!a || (!DB[a] && !BARS[a])) { LV = null; lastB = -1; return draw(); }
```

4. Dropdown rebuild guard (OTC codes, no switch on programmatic updates):

```diff
-  const key = act + '|' + Object.keys(AS).sort().join();
-  if (key !== optKey) { ...innerHTML...; sel.value = ...; }
+  const codes = Object.keys(CAT).sort(...), ck = codes.join(), sel = $('#as');
+  if (ck !== optKey) { optKey = ck; selLock++; sel.innerHTML = '<option value=auto>Auto · ' + (act || '…') + '</option>' + codes.map(c => `<option value="${c}">${CAT[c]}</option>`).join(''); selLock--; }
+  else if (sel.options[0]) sel.options[0].textContent = 'Auto · ' + (act || '…');
+  if (sel.value !== want) { selLock++; sel.value = want; selLock--; }
```

5. Switch on user change, plus one-time re-apply on load:

```diff
-  $('#as').onchange = e => { S.asset = e.target.value; save(); lastB = -1; };
+  $('#as').onchange = e => { if (selLock) return; const v = e.target.value; if (v === S.asset) return;
+    S.asset = v; save(); lastB = -1; if (v !== 'auto' && v !== act) switchAsset(v); draw(); };
...
+function switchAsset(code) {
+  const old = act;
+  window.postMessage({ gsbCmd: 'switch', code, old: old && old !== code ? old : '', time: Math.floor(srv() / 1000), index: Date.now() }, '*');
+  LV = null; draw();
+}
...
+  if (!swDone && sawChafor && S.asset !== 'auto' && act) {
+    if (S.asset === act) swDone = true;
+    else if (S.asset in CAT) { swDone = true; switchAsset(S.asset); }
+  }
```

#### `manifest.json`

```diff
-  "version": "1.1.0",
+  "version": "1.2.0",
```

#### `README.txt`

```diff
-GOSHEN SIGNAL BOT - Chrome extension (v1.1.0)
+GOSHEN SIGNAL BOT - Chrome extension (v1.2.0)
...
-- It never clicks, never places trades and never sends anything anywhere. Settings and journal stay in your browser (chrome.storage.local).
+- Choosing an OTC pair in the panel switches the broker's data feed to that pair, using the broker's own switch messages.
+  The broker's chart drawing may keep the previous symbol; the bot follows the pair you chose. It never places trades,
+  never sends data off your device; settings and journal stay in your browser (chrome.storage.local).
...
-- Pick the asset in the panel (or leave "Auto" to follow the chart asset).
+- Pick any OTC pair in the panel (or leave "Auto" to follow the broker's chart asset). Switching moves the broker's
+  data feed to your pair; the saved pair is re-applied when you reload the page.
```

#### `AGENTS.md`

```diff
-- `hook.js` ... It is read-only: only attaches a `message` listener and re-posts parsed frames ...
+- `hook.js` ... re-posts parsed frames ... and remembers the socket that carries Socket.IO traffic (`IO`).
+  It can write the **pair-switch sequence** on `IO` when the panel asks ...
...
+- Extra shapes: `updateAssets` (binary) is an array of rows `[id, code, label, type, …, payout@5, …, otcFlag@9, …, enabled@14, …]`
+- A socket-only switch changes the server feed (`chafor` updates, history/ticks for the new pair arrive) but **not** the broker's visible chart drawing
...
-- The extension is strictly **read-only**: never send on the socket, never click, never place trades, never transmit data off-device. Keep it that way.
+- Read-only **except the pair switch**: ... `hook.js` writes only `changeSymbol` / `unsubfor` / `subfor` / `loadHistoryPeriod` ...
```

## [1.1.0] - 2026-11-30

### Added
- Read OHLC candle history from the broker's `loadHistoryPeriodFast` binary frames and keep it in the in-memory `BARS` map, so signals and backtests run immediately instead of waiting ~60 min of live ticks.
- `barCandles()` aggregates 60s bars to the selected 1/2/3/5-min timeframe; `candles()` merges bar and tick candles (ticks win on overlap for the live/open candle).

### Changed
- `walk()` now recognizes `asset` + `data: [{time, open, high, low, close, volume}, ...]` bar objects, in addition to `[asset, ts, price]` tick triplets and `asset` + `history` tick backfill.
- Panel status and auto-scan treat loaded bars as data; `scan()` no longer requires live ticks for an asset to be analyzed.
- `manifest.json` and `README.txt` bumped to 1.1.0.

### Fixed
- A persisted `S.asset` that the broker no longer streams now falls back to `auto` instead of leaving the panel with no data.

### Docs
- `AGENTS.md`: documented binary Socket.IO frame encoding (UTF-8 JSON in binary attachments) and the `BARS` / `barCandles` merge path.

### Code changes

Exact edits in this release, so a contributor agent does not need to diff every file. Paths are relative to repo root.

#### `panel.js`

1. New `BARS` store (line 4):
```diff
-var DB = {}, AS = {}, off = 0, ...
+var DB = {}, BARS = {}, AS = {}, off = 0, ...
```

2. `walk()` — parse `loadHistoryPeriodFast` OHLC bars (inserted after the `asset` + `history` block, inside the object branch):
```diff
     if (typeof j.asset === 'string' && Array.isArray(j.history)) {
       j.history.forEach(...);                 // existing tick backfill
       act = j.asset;
     }
+    if (typeof j.asset === 'string' && Array.isArray(j.data) && j.data[0] && typeof j.data[0].close === 'number') {
+      const a = j.asset, ds = j.data;         // loadHistoryPeriodFast: OHLC bars already drawn on the chart
+      let p = typeof j.period === 'number' && j.period > 0 ? j.period : 0;
+      if (!p) { let mn = Infinity; for (let i = 1; i < ds.length; i++) { const dd = ds[i].time - ds[i - 1].time; if (dd > 0 && dd < mn) mn = dd; } p = isFinite(mn) ? mn : (BARS[a] ? BARS[a].p : 60); }
+      let B = BARS[a]; if (!B || B.p !== p) B = BARS[a] = { p, m: new Map() };
+      ds.forEach(b => { if (b && typeof b.time === 'number' && typeof b.open === 'number') B.m.set(b.time, [b.open, b.high, b.low, b.close]); });
+      if (B.m.size > 20000) { const ks = [...B.m.keys()].sort((x, y) => x - y); ks.slice(0, ks.length - 20000).forEach(k => B.m.delete(k)); }
+      act = a;
+    }
     Object.values(j).forEach(x => walk(x, d + 1));
```

3. Candle construction — old `candles()` renamed `tickCandles()`, plus `barCandles()` and the merge:
```diff
-function candles(a, tfm) {
+function tickCandles(a, tfm) {
   const st = tfm * 60000, t = DB[a]; if (!t) return [];
   ...                                      // tick->candle body unchanged
   return out;
 }
+function barCandles(a, tfm) {
+  const B = BARS[a]; if (!B) return [];
+  const st = tfm * 60000, pms = B.p * 1000;
+  if (st % pms) return [];                 // e.g. 5m tf from 5m bars ok; 1m tf from 5m bars not
+  const out = []; let c = null;
+  for (const sec of [...B.m.keys()].sort((x, y) => x - y)) {
+    const b = B.m.get(sec), t = Math.floor(sec * 1000 / st) * st;
+    if (!c || c.t !== t) { c = { t, o: b[0], h: b[1], l: b[2], c: b[3] }; out.push(c); }
+    else { if (b[1] > c.h) c.h = b[1]; if (b[2] < c.l) c.l = b[2]; c.c = b[3]; }
+  }
+  return out;
+}
+function candles(a, tfm) {
+  const bt = tickCandles(a, tfm), bb = barCandles(a, tfm);   // ticks win on overlap: live/open candles
+  if (!bb.length) return bt;
+  if (!bt.length) return bb;
+  const m = new Map(); bb.forEach(c => m.set(c.t, c)); bt.forEach(c => m.set(c.t, c));
+  return [...m.values()].sort((x, y) => x.t - y.t);
+}
```

4. `scan()` accepts bars-only assets:
```diff
-  if (!a || !DB[a]) { LV = null; return draw(); }
+  if (!a || (!DB[a] && !BARS[a])) { LV = null; return draw(); }
```

5. `ui()` — bars count as data; auto-scan and no-data hint use them:
```diff
-  const s = srv(), st = S.tf * 60000, a = cur();
-  $('#st').innerHTML = nT ? `<span class=up>●</span> ${a || '…'}` : '<span class=dn>●</span> no data';
-  if (!nT && Date.now() - t0 > 12000) $('#nt').textContent = 'No broker data seen yet. ...';
+  const s = srv(), st = S.tf * 60000, a = cur(), hasBar = !!BARS[a] && BARS[a].m.size > 0;
+  $('#st').innerHTML = (nT || hasBar) ? `<span class=up>●</span> ${a || '…'}` : '<span class=dn>●</span> no data';
+  if (!nT && !hasBar && Date.now() - t0 > 12000) $('#nt').textContent = 'No broker data seen yet. ...';
...
-  if (S.auto && nT && a) { const b = Math.floor(s / st); if (b !== lastB && s % st >= 1500) scan(); }
+  if (S.auto && (nT || hasBar) && a) { const b = Math.floor(s / st); if (b !== lastB && s % st >= 1500) scan(); }
```

6. `ui()` — self-heal a persisted asset the broker no longer streams:
```diff
   if (key !== optKey) {
-    optKey = key; const sel = $('#as');
+    optKey = key; if (S.asset !== 'auto' && !(S.asset in AS) && !(S.asset in BARS)) { S.asset = 'auto'; save(); }
+    const sel = $('#as');
```

#### `manifest.json`
```diff
-  "version": "1.0.0",
+  "version": "1.1.0",
```

#### `README.txt`
```diff
-GOSHEN SIGNAL BOT - Chrome extension (v1.0.0)
+GOSHEN SIGNAL BOT - Chrome extension (v1.1.0)
@@
-- It listens (read-only) to the price ticks the broker already sends to your browser, builds 1/2/3/5-minute candles from them,
--   and runs the same analysis as the Goshen web app and APK.
+- It listens (read-only) to the price ticks the broker already sends to your browser, reads the candle history already loaded
+  on the chart, builds 1/2/3/5-minute candles from them, and runs the same analysis as the Goshen web app and APK.
@@
-- On a fresh start the panel says "Collecting broker data". It needs 60 closed candles (about 1 hour of ticks).
--   If the broker sends history when you open an asset, this is instant.
+- Signals need 60 closed candles. The panel reads the candle history the broker already sends for the chart, so most
+  assets show a signal right away; live ticks keep the newest candle updated. If the chart has little history loaded,
+  pan the chart left once to load more.
```

#### `AGENTS.md`
```diff
-- Incoming frames are Socket.IO text; `hook.js` strips the prefix by slicing from the first `[` or `{`.
+- Frames are Socket.IO: text events (`42[...]`) and binary attachments (a `451-[...]` header, then a binary frame whose
+  bytes are UTF-8 JSON, e.g. `updateStream`, `loadHistoryPeriodFast`). `hook.js` decodes `Blob`/`ArrayBuffer` to text ...
@@  (added OHLC-bar branch + `BARS`/`barCandles` merge bullets)
+## Changelog (required)
+- Every change must add an entry to `CHANGELOG.md`, including the actual diff/code snippet and any new file.
```

### New files
- `CHANGELOG.md` — this changelog (new in 1.1.0). Stands as the single, diff-level record of changes so agents do not need to open every file to see what changed.

## [1.0.0]

### Added
- Initial read-only extension: MAIN-world WebSocket hook, tick→candle builder, signal engine, gale plan, verified journal, backtest.
