## [1.13.12] - 2026-12-08

### Added
- **Pair blacklist.** Settings → Advanced options has an **Enable blacklist** toggle; when on, a collapsible **Blacklist** card (same `<details>` style as Advanced options) appears after it. Add a pair from the dropdown (plus button), remove one with the trash button, or **Clear blacklist**. **Auto blacklist** adds a pair after 3 consecutive net losses within the **Losses window (min)** (default 60 min). Blacklisted pairs are skipped by the Signal scan, the Market scan list, auto-trade signals and resolution of new entries; existing journal entries still settle.
- Missing `i-plus` / `i-trash` SVG icons.

### Fixed
- **Side menu did not switch views.** The nav handler was bound to a global `onclick` instead of each button (`b.onclick`), so only the first/current view opened.
- **Remove / Clear blacklist seemed to do nothing.** `analyzeBlacklist()` re-added a pair immediately because it still had ≥3 losses in its history. Manual removals and Clear now set `S.blMute[code]`, which suppresses auto re-add until the pair posts a win (trailing loss run resets to 0); a new losing streak after that can blacklist it again.

### Code changes
```diff
+ S.blacklist = []; S.autoBlacklist = true; S.blacklistWindow = 60; S.showBlacklist = true;
+ const isBlacklisted = code => S.blacklist && S.blacklist.includes(code);
+ const addBlacklist = code => { if (code && !S.blacklist.includes(code)) { S.blacklist.push(code); save(); } };
+ const removeBlacklist = code => { const i = S.blacklist.indexOf(code); if (i >= 0) { S.blacklist.splice(i, 1); save(); } };
+ const clearBlacklist = () => { S.blacklist = []; save(); };
+ function analyzeBlacklist() { /* trailing run of 'L' per pair >= 3 in window -> addBlacklist */ }
+ function drawBlacklist() { /* toggle #blcard on S.showBlacklist; render #blst + #bldrop */ }
  // resolveAll
+ if (ch) { save(); analyzeBlacklist(); }
  // scanList / scanScore / drawMkt / autoTradeSignal / scan
+ ... filter(c => payOk(c) && !isBlacklisted(c)) ...
  // settings markup: Advanced options -> Blacklist card (<details id=bl>)
  // handlers
+ sh.querySelectorAll('#nv button').forEach(b => b.onclick = () => setTab(b.dataset.v));
+ $('#blst').onclick = ev => { const btn = ev.target.closest('[data-a=blrem]'); if (btn) { removeBlacklist(btn.dataset.c); drawBlacklist(); } };
```

## [1.13.11] - 2026-12-08

### Fixed
- **Journal gale resolution.** Broker frames now settle the entry level of journal entries with `r='W'` and capture candle event data; unresolved entries show `Entry at ${time} · waiting for candle` instead of the generic "waiting for the entry candle to close" message.
- **Market scan payout filter.** Pairs with payout <92% are correctly excluded from auto-scanning (using `>=` not `>` comparison).
- **Null entry guard in resolveAll().** Added `if (!e || ...)` to skip null/undefined journal entries.

## [1.13.10] - 2026-12-08

### Added
- **Market scan Min backtest filter.** Settings → Broker → **Min backtest %** (default `50`, `0` = off) filters Market scan rows and blocks auto-trade signals for pairs whose backtest entry win rate is below the threshold. The backtest is computed over the last 300 candles, capped to keep responsiveness. Each pair's win rate is cached and refreshed once per new closed candle or settings change; the cache key includes settings that affect the simulation (`tf`, `lead`, `gale`, `minq`, `xst`, `x7`, `x20`, `sg`, `stake`, `mult`, `pay`).
- The filter applies to `autoTradeSignal()` (market scanner), `drawMkt()` (rows), and `mktAct('add')` (Add signal) — pairs failing the filter are not listed and never auto-traded.
- Each Market scan row now shows `· BT 62%` next to the score; the status line (`#mi`) shows `BT ≥ X%` reflecting the Settings threshold.

### Code changes
```diff
+ const BT_CANDLES = 300, BT_MIN_BARS = 90;
+ function backtestStats(c, lead = S.lead || 1, sm = !!S.sg) { ... }
+ const btSig = () => [S.tf, S.lead, S.gale, ...].join('|');
+ function btPct(code) { ... }
+ const btOk = r => { ... };
+ S.btMin = 50;
+ function bt() { ... uses backtestStats ... }
- function scanScore(code, tg) {
+ function scanScore(code, tg) {
+   r.bt = btPct(code);
+   if (r.v && r.v.d) r.btOk = btOk(r);
    autoTradeSignal(code, r);
  }
- function autoTradeSignal(code, sc) {
+ function autoTradeSignal(code, sc) {
+   if (sc.btOk === false) return false;
    ...
  }
  // drawMkt
- const rows = ...filter(([c, r]) => payOk(c) && ... && r && ...).map...
+ const rows = ...filter(([c, r]) => payOk(c) && btOk(r) && ...).map...
+ const bt = r.bt && r.bt.winPct != null ? ` · BT ${r.bt.winPct}%` : '';
  const line = ...{cm.label} · ${cm.pay}% · ${r.n} bars · ...${bt}...
- $('#mi').textContent = ...;
+ $('#mi').textContent = ... + (S.btMin ? ` · BT ≥ ${S.btMin}%` : '');
+ function resolveAll() { S.jr.forEach(e => { if (!e || e.r || e.broker) return; ...
```

### Settings change
- `S.btMin` (default `50`) added to Settings → Broker (next to Payout %). Changing it clears the per-pair backtest cache.

### Tests
- Updated: C2 now passes after adding `if (!e || ...)` guard to `resolveAll()`.

## [1.13.9] - 2026-12-07

### Removed
- **Broker-deal judging (reverted).** The v1.13.7 broker-result path was removed: `parseDeals()`, `isDeal`, the `DEALIDS` dedupe set, the `requestId` on `placeOrder`, `b.res`/`b.rid`, `je.rid`/`je.broker`/`je.bpl`, and the `resolveAll()` broker skip are gone. Trades are judged by candles again. The broker can flag a tab that issues too many socket commands and blacklist the account; the broker-judge path is removed to keep the request surface minimal.

### Added
- **Request pressure guard.** Background subscriptions are now bounded: `SUB_CAP = 12` concurrent off-chart pairs and `SUB_GAP = 1500 ms` between new subscriptions (`ensureSub`). A placed trade with no candle asks for history **once per cycle** (`b.hr`) instead of on every 500 ms tick, on top of `reqHist`'s existing ≥ 900 ms / 5-per-30 s throttle.

### Code changes
```diff
- function parseDeals(j) { ... b.res = ... je.broker = ... }
- addEventListener('message', ... if (!catalog(m.j) && !parseDeals(m.j)) walk(m.j));
+ addEventListener('message', ... if (!catalog(m.j)) walk(m.j));
- function placeOrder(...) { const id = ...; ...; return id; }
+ function placeOrder(...) { ... postMessage({ gsbCmd: 'order', ..., id: Date.now() % 100000000 }); }
- if (b.res) { /* broker win/loss -> gale */ }
- if (e.r || e.broker) return;
+ if (e.r) return;
+ const SUB_CAP = 12, SUB_GAP = 1500; let subAt = 0;
  function ensureSub(code) {
    if (!code || code === act || code === S.asset || SUBS.has(code)) return;
    if (!lastMax) return;
+   if (SUBS.size >= SUB_CAP) return;
+   if (Date.now() - subAt < SUB_GAP) return;
+   subAt = Date.now();
    subMsg(code); SUBS.add(code);
  }
  // stepTrade placed branch
-   reqHist(b.a, true);
+   if (!b.hr) { b.hr = 1; reqHist(b.a, true); }
```

---

## [1.13.7] - 2026-12-07

### Added
- **Broker deal results now judge auto-trade cycles.** Auto trade used to rely solely on candles to decide "won/lost" and arm the next gale. A market-scanned pair that was not the chart asset could be traded while it had no live stream, so its entry candle never formed and the cycle was abandoned ("no candle") instead of gale-ing. Closed deal frames are now parsed (`parseDeals`) and matched to the live cycle by the `requestId` echoed back from `openOrder` (fallback: asset + `openTimestamp`), then `stepTrade()` trusts that outcome: loss → next gale (capped by the signal), win → cycle done. Candle judging remains the fallback when no broker result arrives. Broker-owned journal entries are marked `broker:1` and `resolveAll()` never overrides them. Closed deals are de-duplicated by deal id (`DEALIDS`) so a repeated frame cannot double-count the net P/L.
- **Traded market pairs are subscribed off-chart.** `ensureSub()` posts `{gsbCmd:'scan'}` (subfor + history) for a pair that is not the chart asset whenever it is armed/placed, and `dropSub()` posts `{gsbCmd:'unscan'}` in `cycleDone()` once no cycle or unresolved journal entry needs it. `subsCleanup()` (run from `ui()`) releases leftovers. The chart asset is never unsubscribed. Restored cycles re-subscribe on the next `autoTrade()` tick.
- **Bar-first candle judging.** `judgeCandle()` prefers the broker's OHLC bar (`BARS[a].m`) over the tick-merged candle, so the outcome is judged from authoritative data when ticks are sparse; a missing candle re-requests history and is abandoned after close + 45 s (was +20 s).

### Code changes
```diff
  var DB = {}, BARS = {}, ..., sawChafor = false, swDone = false, SUBS = new Set();
+ function ensureSub(code) {
+   if (!code || code === act || code === S.asset || SUBS.has(code)) return;
+   if (!lastMax) return;
+   subMsg(code); SUBS.add(code);
+ }
+ function dropSub(code) {
+   if (!code || !SUBS.has(code)) return;
+   if (code === act || code === S.asset) return;
+   if (AT.a === code || ATQ.some(b => b.a === code)) return;
+   if (S.jr.some(e => !e.r && e.a === code)) return;
+   SUBS.delete(code);
+   try { window.postMessage({ gsbCmd: 'unscan', code }, '*'); } catch (e) { }
+ }
+ function judgeCandle(a, tf, tg) {
+   const B = BARS[a], bar = B && B.p === tf * 60 ? B.m.get(tg / 1000) : null;
+   if (bar) return { t: tg, o: bar[0], h: bar[1], l: bar[2], c: bar[3] };
+   return closed(a, tf).find(x => x.t === tg) || null;
+ }
+ function parseDeals(j) { ... b.res = { win: profit > 0, pl: profit, rid } ... je.bpl += profit ... }
  function placeOrder(asset, dir, amount) {
+   const id = Date.now() % 100000000;
-   ... { gsbCmd: 'order', ..., id: Date.now() % 100000000 }
+   ... { gsbCmd: 'order', ..., id }
+   return id;
  }
  function cycleDone() {
+   const done = AT && AT.a;
    AT = ATQ.length ? ATQ.shift() : { ... };
+   if (done) dropSub(done);
  }
  // stepTrade placed branch
+   const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0);
+   if (b.res) { /* broker settled this order: win -> done, loss -> gale */ }
-   const cs = closed(b.a, b.tf), c = cs.find(x => x.t === b.tg);
+   const c = judgeCandle(b.a, b.tf, b.tg);
+   if (!c) { reqHist(b.a, true); if (now > b.tg + b.tf * 60000 + 45000) { ... } }
  // message handler
-   if (!catalog(m.j)) walk(m.j);
+   if (!catalog(m.j) && !parseDeals(m.j)) walk(m.j);
  // autoTrade / ui
+   if (AT.st) ensureSub(AT.a); ATQ.forEach(b => ensureSub(b.a));
+   subsCleanup();
```

### Fixed
- Auto trade on a Market-scanned pair no longer stalls when the pair is not the visible chart: it is streamed, its candles form off-chart, and the broker's own deal result drives the gale even if no candle is ever parsed. The "no candle for the placed trade" early-out now only fires after close + 45 s and after a forced history request.

---

## [1.13.6] - 2026-12-06

### Fixed
- **Skip rule held a pair after a trade was over.** With "Skip signals during a gale cycle" (`S.skp`) on, `signalBlocked()` blocked a pair for a fixed `(gale + 3)` candles from the entry, regardless of the trade's outcome. A placed entry whose candle never forms (an unstreamed Market pair) therefore kept the pair skipped until that tail expired, even after the trade had effectively finished — so the pair missed the next signal. The rule now blocks only while a genuinely pending option candle is open: a pending gale's candle from the journal (`e.nx.ts`) or the live `AT`/`ATQ` cycle's current candle. A settled, won, or unjudged entry is released as soon as its own candle closes, and the pair can take the next signal immediately.

### Code changes
```diff
  function signalBlocked(a, tf, tg, now) {
    if (!S.skp) return false;
    const st = tf * 60000;
    if (S.jr.some(e => !e.r && e.a === a && e.tf === tf && e.tg !== tg
      && tg < e.tg + (e.g + 1) * st && e.tg < tg + (S.gale + 1) * st
-     && now < e.tg + (e.g + 3) * st)) return true;
-   if (AT.st && AT.a === a && AT.tf === tf && AT.tg !== tg && now < AT.tg + (AT.g + 3) * st) return true;
-   return ATQ.some(b => b.a === a && b.tf === tf && b.tg !== tg && now < b.tg + (b.g + 3) * st);
+     && e.nx && e.nx.k > 0 && now < e.nx.ts + st)) return true;      // only a gale that is actually pending, never the settled entry candle
+   if (AT.st && AT.a === a && AT.tf === tf && AT.tg !== tg && now < AT.tg + st) return true;   // block only while the candle being traded is open
+   return ATQ.some(b => b.a === a && b.tf === tf && b.tg !== tg && now < b.tg + st);
  }
```

### Tests
- Added G1–G3 to `tests/extension/browser.test.mjs`: a missing-candle entry releases the pair after its candle closes; a confirmed loss still holds the pair through the pending gale candle; a winning entry releases the pair for the next signal.

## [1.13.5] - 2026-12-06

### Added
- **Entry timing from scan time.** The "Entry candle" setting (Next / 2nd next / 3rd next) now counts from the scan time: the order is sent ~1 s before that candle's opening, regardless of which candle was the signal. This removes the extra-minute delay that late-scanned Market pairs suffered when the old 20 s look-ahead pushed them to the following boundary.
- **Batched Market scan.** The scanner now fetches up to 8 pair histories in parallel and scores them in a single 1.6 s wait, so a full round finishes inside one candle instead of spilling into the next minute.
- **Per-row Market list actionability.** Rows show their own "Enter at hh:mm (in Ns)" countdown; "Expired" and "Add disabled" apply only after the row's own entry window closes (5 s after the entry candle opens), not when the scan round stops. Manual Add works while the window is open, even after the round stops.

### Fixed
- **Auto trade was one minute late for late-scanned pairs.** The old `while (tg < now + 20000) tg += st` forced every scan within 20 s of a boundary to the following candle. Late Market pairs (scanned after ~:40 in the minute) got pushed to the *following* boundary. Now `tg = (floor(now/st) + lead) * st` targets the `lead`-th opening after the scan, never skipping the intended candle.
- **Signal tab "Expired" flashed instantly.** The countdown now stays positive ("Enter …") until the entry window closes.
- **Market list "Expired" cleared actionable rows.** Rows stay actionable for their own 5 s entry window; a new round only clears rows whose window has already closed.
- **Backtest alignment.** The Backtest now enters `signalCandle + lead + 1` so its "Next" matches the live "next opening after the scan time" (one candle later than the old simulation), keeping stats comparable.

### Code changes
```diff
+const ENTRY_PRE = 1000, ENTRY_WIN = 5000;                          // entry: send 1 s before the opening, still valid 5 s after
+function entryTg(now) {                                           // the entry candle counts from the scan time: Next = the next opening
+  const st = (S.tf || 1) * 60000;
+  return (Math.floor(now / st) + (S.lead || 1)) * st;
+}
 
  // scan(): entry candle counted from the scan time
- let tg = last.t + S.lead * st; while (tg < now + 20000) tg += st;
+ const tg = entryTg(now);

  // copyMkt(), mktAct(), autoTradeSignal(): use the stored r.tg / sc.tg, no 20 s buffer

  // stepTrade(): entry window starts 1 s before the open
  const win = b.k > 0 ? 10000 : ENTRY_WIN;
  const pre = b.k > 0 ? 0 : ENTRY_PRE;
- if (now >= b.tg && now < b.tg + win) ...
+ if (now >= b.tg - pre && now < b.tg + win) ...

  // drawMkt(): per-row expiry from r.tg, not SCAN.on
  const exp = !v || !r.tg || now > r.tg + ENTRY_WIN;
  const cd = ... `Enter in ${left}s · ${fm(r.tg)}` ...

  // mktOpen(): per-row countdown to r.tg; no SCAN.on gate

  // scanStep(): batch up to 8 pairs, score cached instantly, wait 1.6 s once for the rest
  const SCAN_BATCH = 8;
  // ... batch scoring with shared tg = entryTg(now) ...

  // bt(): entry candle shifted by +1 to match live "next from scan time"
- for (let i = 60; i < c.length - lead; i++) { let j = i + lead; ... }
+ for (let i = 60; i < c.length - lead - 1; i++) { let j = i + lead + 1; ... }

  // Settings: Entry candle description updated
```

New files:
- None (tests updated in place: `tests/extension/browser.test.mjs`).

### Docs
- `AGENTS.md`: added entry-timing note; clarified `entryTg()` rule and the `S.lead` setting meaning.
- `manifest.json` / `package.json` / `README.txt` bumped to **1.13.5**.

---


### Added
- **Browser regression harness.** `tests/extension/browser.test.mjs` (run from the repo root with `npm run test:extension`) copies the extension to a temp dir, loads the real unpacked content script in Playwright Chromium, and drives `stepTrade` / `resolveAll` / `drawGD` / `autoTradeSignal` over CDP. 11 cases cover feed-health gating, the `pk` journal cap, the Gale card, and Market-scan entry + gale placement on a pair that is not on the chart. `AGENTS.md` now requires a `RESULT PASS` run before any fix is reported as done.

### Fixed
- **Auto trade placed nothing after v1.13.3 ("entry not placed — feed paused").** The stale-feed guard added in 1.13.3 required the **traded pair** to have ticked in the last 20 s. In multi-pair auto trade most cycles trade a pair the chart is not showing, so `AS[pair]` was always old and every entry/gale was skipped (`? 0` rows). Feed health is now "the broker socket ticked recently **or** this pair did": a live feed may trade any pair, while a genuinely paused feed is still refused.

### Code changes
```diff
+function feedLive(a) {                                           // broker feed is healthy if the socket or this pair ticked recently
+  const t = srv();
+  return t - lastMax <= 20000 || (!!a && t - (AS[a] || 0) <= 20000);
+}

 // stepTrade(): use the shared feed-health check
-  const live = now - (AS[b.a] || 0) <= 20000;
+  const live = feedLive(b.a);

 // drawGD(): the card uses the same rule
+  const tick = AS[e.a] ? now - AS[e.a] : null, fed = feedLive(e.a);
```
New files:
- `tests/extension/browser.test.mjs` - Playwright Chromium harness for the extension content script (11 cases).
Root `package.json`: `"test:extension": "node tests/extension/browser.test.mjs"` and devDependency `playwright-core@1.65.2`.

## [1.13.3] - 2026-12-06

### Fixed
- **Gale decision card promised a gale that was never placed.** `drawGD()` showed the journal's simulated `e.nx` even when no live auto-trade cycle existed, the entry was resolved/hidden, the pair had no live ticks, or a stop was latched. It now follows the live `AT`/`ATQ` cycle (multi-pair aware, pair label shown), hides resolved/hidden entries, and shows "NO ORDER — feed paused" or "plan only (Auto trade off)" instead of an actionable call.
- **Journal outran the live trader and blocked real gales.** `resolveAll()` judged the whole gale chain from closed candles, including levels auto trade had not placed; `stepTrade()` then refused the order because the level was already in `e.ev`. `resolveAll()` now judges only levels actually placed (`e.pk`), computing `e.nx` for the next one without judging it. Journal-only entries (`pk == null`) keep the full simulation, so stats/Backtest are unchanged.
- **An order could be sent on a paused feed.** `stepTrade()` now places only when the pair ticked within 20 s. If the window plus its 5 s grace ends with no tick, the gale is marked missed with `je.mr = 'feed paused'` and the status bar/card says so; the journal row reads "G1 not placed (feed paused)".
- **"smart gale is off" while the checkbox was on.** The card now states when the running cycle was armed with a different Smart gale setting than the current checkbox (`cycle armed with Smart gale ON/OFF`), instead of implying the live setting.

### Code changes
```diff
 // logSig(): record which level was really placed
-  const e = { ..., sm: S.sg ? 1 : 0, pk: 0 };
+  const e = { ..., sm: S.sg ? 1 : 0, pk: null };
-  if (i < 0) S.jr.push(e); else if (!S.jr[i].r) S.jr[i] = { ...e, sent: !!S.jr[i].sent };
+  if (i < 0) S.jr.push(e); else if (!S.jr[i].r) { const o = S.jr[i]; S.jr[i] = { ...e, sent: !!o.sent, pk: o.pk, ev: o.ev, nx: o.nx, miss: o.miss, mr: o.mr, sk: o.sk }; }

 // resolveAll(): never judge a gale that was not placed
+  const cap = e.pk == null ? null : +e.pk;
+  // ... after e.nx / skip / miss handling:
+  if (cap != null && k > cap) return;

 // stepTrade(): no order on a stale feed, and record why a gale was missed
+  const live = now - (AS[b.a] || 0) <= 20000;
+  if (!live) { if (primary && b.k > 0) AT.msg = `waiting for live ticks (G${b.k})`; return; }
+  if (b.k === 0 && je.pk == null) { je.ev = []; je.nx = undefined; }
+  je.mr = stale ? 'feed paused' : 'window missed';

 // drawGD(): follow the live cycle, hide stale/resolved, show the pair and feed state
```
New files: none.

## [1.13.2] - 2026-12-06

### Fixed
- **Auto trade lost its schedule across a reload or tab wake.** `AT`/`ATQ` lived only in memory, so reloading the extension or broker tab near a scheduled candle dropped the armed entry/gale and the order was never placed. The schedule is now persisted to `chrome.storage` (`gsbAT`/`gsbATQ`) whenever it changes and restored in `load()` when auto trade is on.
- **Slow catch-up after a hidden/occluded tab.** Chrome throttles timers while a tab is hidden, so `ui()` could resume up to a minute after the tab was shown again and a window was already gone. `visibilitychange`, `focus` and `pageshow` now run `ui()` immediately, so a missed window is detected and resolved as soon as the tab is visible again.

### Code changes
```diff
+const saveAT = () => { const sig = JSON.stringify([AT, ATQ]); if (sig === atSig) return; atSig = sig; try { chrome.storage.local.set({ gsbAT: AT, gsbATQ: ATQ }); } catch (e) { } };
-const load = () => new Promise(r => { try { chrome.storage.local.get('gsb', o => {
+const load = () => new Promise(r => { try { chrome.storage.local.get(['gsb', 'gsbAT', 'gsbATQ'], o => {
   Object.assign(S, (o && o.gsb) || {});
+  if (S.ab) { if (o && o.gsbAT && typeof o.gsbAT === 'object' && typeof o.gsbAT.a === 'string' && o.gsbAT.st) AT = o.gsbAT; if (o && Array.isArray(o.gsbATQ)) ATQ = o.gsbATQ.filter(b => b && typeof b.a === 'string' && typeof b.tg === 'number' && b.st); }
+  atSig = JSON.stringify([AT, ATQ]);

 // autoTrade(): persist the schedule
+  saveAT();

 // init
+const wake = () => { try { ui(); } catch (e) { } };
+document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
+window.addEventListener('focus', wake);
+window.addEventListener('pageshow', wake);
```
New files: none.

## [1.13.1] - 2026-12-06

### Fixed
- **Auto trade resumed only "after a while" following a missed gale window.** `stepTrade()` recorded `je.miss` but left the journal entry unresolved, so `signalBlocked()` kept treating the missed cycle as still running and skipped that pair's signals for up to `(gale + 3)` minutes. The miss now calls `resolveAll()` immediately, closing the entry as the loss on the stakes actually placed; the next window trades normally.
- **A placed trade could wedge the queue forever.** If the closed candle for a placed order never showed up in `closed()`, `stepTrade()` returned without advancing `AT`, so no new trade could arm. It now gives up after the candle's close + 20 s, marks the entry `?` and moves on.
- A missed **entry** (not only a gale) is now marked `sent` / `? 0` instead of being re-armed repeatedly until the 60 s cutoff.

### Code changes
```diff
 // stepTrade(): missed window
-      if (je && b.k > 0) { je.miss = b.k; save(); }
+      if (je) {
+        if (b.k > 0) { je.miss = b.k; save(); resolveAll(); }
+        else { je.sent = true; je.r = '?'; je.pl = 0; save(); }
+      }

 // stepTrade(): placed but the candle is missing
-    const cs = closed(b.a, b.tf), c = cs.find(x => x.t === b.tg);
-    if (!c) return;
+    const cs = closed(b.a, b.tf), c = cs.find(x => x.t === b.tg);
+    if (!c) {
+      if (now > b.tg + b.tf * 60000 + 20000) {
+        const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0 && !x.r);
+        if (je) { je.r = '?'; je.pl = 0; save(); }
+        if (primary) { cycleDone(); AT.msg = 'no candle for the placed trade · continuing'; } else b.done = true;
+      }
+      return;
+    }
```
New files: none.

## [1.13.0] - 2026-12-05

### Changed
- **Open Feed relay default is now the hosted relay** `https://openfeed.oxia.digital` (was `http://localhost:3001`). A bare host typed in the Relay URL field is normalised to `https://…`, trailing slashes are stripped, and an empty value falls back to the default. A stored value of the old default (`http://localhost:3001`) is migrated to the new one on load.
- **Default trading settings**: Entry candle `S.lead` is now `1` (next candle), Gale `S.gale` is `0` (off) and Skip gale `S.skp` is `false` (off). These are defaults only; an existing saved `S` still overrides them.
- **Auto-trade limit labels** no longer carry the `(0 = n/a)` suffix — the description already explains that `0` disables the limit.

### Fixed
- **Open Feed shared 0 live ticks.** The panel now extracts ticks from more broker shapes and, when the broker stops streaming ticks, shares the latest bar close as a fresh tick so peers keep a live price. The Open Feed line also shows `N seen` (ticks parsed) and any relay `accepted / rejected (reasons)` so the cause is visible.

### Code changes
```diff
-var S = { ..., lead: 2, gale: 2, ..., skp: true, ..., p2pUrl: '', ... };
+var S = { ..., lead: 1, gale: 0, ..., skp: false, ..., p2pUrl: 'https://openfeed.oxia.digital', ... };

+const DEF_RELAY = 'https://openfeed.oxia.digital';
+const p2pNorm = u => { let s = (u == null ? '' : String(u)).trim().replace(/\/+$/, ''); if (!s) return DEF_RELAY; if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, ''); return s; };
+const p2pBase = () => p2pNorm(S.p2pUrl);
-const p2pBase = () => ((S.p2pUrl || 'http://localhost:3001') + '').trim().replace(/\/+$/, '');

-Object.assign(S, (o && o.gsb) || {});
+Object.assign(S, (o && o.gsb) || {}); if (!S.p2pMig) { if (!S.p2pUrl || S.p2pUrl === 'http://localhost:3001') S.p2pUrl = DEF_RELAY; S.p2pMig = true; }

+function p2pShareBarTick() {                                    // fallback: keep a fresh tick flowing from the latest bar when live ticks are absent
+  if (!S.shareP2p || !S.extId) return;
+  const a = cur(); if (!a) return;
+  const now = srv(); if (now - p2pBarTickAt < 3000) return; p2pBarTickAt = now;
+  if (now - (AS[a] || 0) < 4000) return;
+  const B = BARS[a]; if (!B || !B.m.size) return;
+  const ks = [...B.m.keys()].sort((x, y) => x - y), sec = ks[ks.length - 1], nowS = Math.floor(now / 1000);
+  if (!sec || nowS - sec > 180) return;
+  const b = B.m.get(sec); if (!b || !(b[3] > 0)) return;
+  if (P2POUT.length < 500) P2POUT.push({ symbol: a, ts: nowS, price: b[3] });
+}
-function p2pTick() { if (!S.shareP2p) return; p2pFlushTicks(); p2pShareBars(); p2pShareCatalog(); p2pPull(); }
+function p2pTick() { if (!S.shareP2p) return; p2pFlushTicks(); p2pShareBars(); p2pShareBarTick(); p2pShareCatalog(); p2pPull(); }

 // walk(): extra tick shapes + numeric-string coercion
-    if (j.length === 3 && typeof j[0] === 'string' && typeof j[1] === 'number' && typeof j[2] === 'number') return tick(j[0], j[1], j[2]);
+    if (j.length === 3 && typeof j[0] === 'string' && isFinite(+j[1]) && isFinite(+j[2])) return tick(j[0], +j[1], +j[2]);
-      j.history.forEach(h => Array.isArray(h) && typeof h[0] === 'number' && typeof h[1] === 'number' && tick(j.asset, h[0], h[1]));
+      j.history.forEach(h => Array.isArray(h) && isFinite(+h[0]) && isFinite(+h[1]) && tick(j.asset, +h[0], +h[1]));
+    if (typeof j.asset === 'string' && Array.isArray(j.data) && j.data[0] && typeof j.data[0].close !== 'number' && Array.isArray(j.data[0]) && isFinite(+j.data[0][0]) && isFinite(+j.data[0][1])) {
+      j.data.forEach(h => Array.isArray(h) && isFinite(+h[0]) && isFinite(+h[1]) && tick(j.asset, +h[0], +h[1]));
+    }
+    if (typeof j.asset === 'string') {
+      for (const k of ['ticks', 'stream', 'quotes', 'prices', 'values']) {
+        if (Array.isArray(j[k])) j[k].forEach(h => Array.isArray(h) && isFinite(+h[0]) && isFinite(+h[1]) && tick(j.asset, +h[0], +h[1]));
+      }
+      if (isFinite(+j.time) && isFinite(+j.price)) tick(j.asset, +j.time, +j.price);
+    }
+    if (typeof j.active === 'string' && isFinite(+j.time) && isFinite(+j.price)) tick(j.active, +j.time, +j.price);
+    if (typeof j.asset !== 'string') {
+      for (const k of Object.keys(j)) {
+        const v = j[k];
+        if (k.length <= 20 && Array.isArray(v) && v.length && Array.isArray(v[0]) && v[0].length === 2 && isFinite(+v[0][0]) && isFinite(+v[0][1])) v.forEach(h => Array.isArray(h) && h.length === 2 && isFinite(+h[0]) && isFinite(+h[1]) && tick(k, +h[0], +h[1]));
+      }
+    }

 // relay diagnostics
-    .then(r => { if (r && typeof r.accepted === 'number') p2pSent += r.accepted; else if (r && r.error) p2pNote = 'relay: ' + r.error; })
+    .then(r => {
+      if (r && typeof r.accepted === 'number') {
+        p2pSent += r.accepted;
+        if (r.rejected) p2pNote = 'relay: ' + r.accepted + ' ok / ' + r.rejected + ' rejected' + (r.reasons ? ' (' + Object.keys(r.reasons).join(', ') + ')' : '');
+        else if (p2pNote.indexOf('relay:') === 0) p2pNote = '';
+      } else if (r && r.error) p2pNote = 'relay: ' + r.error;
+    })
-  el.textContent = `Open Feed on · ${p2pSent} ticks + ${p2pBarsSent} bars shared · ${p2pPeers} peer(s) · ${p2pIn} shared ticks received` + ...
+  el.textContent = `Open Feed on · ${p2pSent} ticks + ${p2pBarsSent} bars shared · ${p2pPeers} peer(s) · ${p2pIn} shared ticks received · ${nT} seen` + ...

 // labels + placeholder
-    <div class=set><span>Stop on loss (0 = n/a)</span>...
+    <div class=set><span>Stop on loss</span>...
-<input data-k=p2pUrl type=text placeholder="http://localhost:3001" ...>
+<input data-k=p2pUrl type=text placeholder="https://openfeed.oxia.digital" ...>

 // manifest
-"version": "1.12.0",
-"host_permissions": ["http://localhost/*", "http://127.0.0.1/*"],
+"version": "1.13.0",
+"host_permissions": ["http://localhost/*", "http://127.0.0.1/*", "https://openfeed.oxia.digital/*"],
```
New files: none.

## [1.12.0] - 2026-12-05

### Added
- **Auto trade limits (shown when Auto trade is on).** Three new settings under Entry and gale: **Stop on loss** (`S.slLoss`), **Stop on profit** (`S.slProfit`) and **Max trades** (`S.maxTrade`); `0` disables each. Loss/profit are measured on the net P/L of the auto-trade session (entries resolved since Auto trade was switched on), and Max trades caps how many trades can be armed or queued at once even when the Market scan finds many high-score signals.
- **Session P/L tracker.** `ATRUN = { base, baseN, stopped, why }` snapshots the resolved-journal net when Auto trade is enabled; `atNet()` returns the running session P/L and `atLimit()` latches a stop. The Auto-trade status line (`#abw`) now shows `· P/L <value>` and, once a target is hit, `Auto trade stopped: <reason> · P/L <value>`.

### Changed
- **Settings order** is now **Open Feed → Broker → Entry and gale → Advanced options → Panel → About**. The **Open Feed** card is now collapsible, matching **Advanced options** (`<div class=card><details id=ofeed><summary><b>Open Feed</b></summary>…`).
- The stop fields are hidden unless Auto trade is on (`#atlim` toggled on the `ab` change and on build).
- When a stop target is hit, queued-but-unarmed cycles are dropped and an armed entry is not placed; an already-placed order is allowed to resolve, but the cycle never doubles down into a gale.

### Code changes
```diff
 // 1) state + session tracker
-var S = { ..., ab: false, ac: false, xst: true, ... };
-var AT = { ... }, ATQ = [], SCAN = { ... }, ...
+var S = { ..., ab: false, ac: false, slLoss: 0, slProfit: 0, maxTrade: 0, xst: true, ... };
+var AT = { ... }, ATQ = [], ATRUN = { base: 0, baseN: 0, stopped: false, why: '' }, SCAN = { ... }, ...

 // 2) auto-trade helpers + guards
+function jrNet() { return S.jr.reduce((a, e) => a + (e.r && e.r !== '?' ? (e.pl || 0) : 0), 0); }
+function atNet() { return jrNet() - ATRUN.base; }
+function atSessionStart() { const R = S.jr.filter(e => e.r && e.r !== '?'); ATRUN.base = R.reduce((a, e) => a + (e.pl || 0), 0); ATRUN.baseN = R.length; ATRUN.stopped = false; ATRUN.why = ''; }
+function atLimit() {
+  if (!S.ab) return false;
+  const pl = atNet(), loss = +S.slLoss || 0, profit = +S.slProfit || 0;
+  if (loss > 0 && pl <= -loss) { ATRUN.stopped = true; ATRUN.why = 'loss limit ' + loss.toFixed(2) + ' hit'; }
+  else if (profit > 0 && pl >= profit) { ATRUN.stopped = true; ATRUN.why = 'profit target ' + profit.toFixed(2) + ' hit'; }
+  return ATRUN.stopped;
+}
 function armTrade(a, d, tg, g = S.gale, stake = S.stake, mult = S.mult, sm = S.sg ? 1 : 0) {
   if (!a || !d || S.tf !== 1) return;
+  if (ATRUN.stopped || atLimit()) return;
+  if ((+S.maxTrade || 0) > 0 && (AT.st ? 1 : 0) + ATQ.length >= +S.maxTrade) return;
   if ((AT.st && AT.a === a && ...) || ATQ.some(...)) return;
 ...
     if (b.k < b.g) {
+      if (ATRUN.stopped) { if (primary) { cycleDone(); if (!AT.st) AT.msg = 'stopped: ' + ATRUN.why; } else b.done = true; return; }
       const nextTs = b.tg + b.tf * 60000;

 // 3) autoTrade enforces the stop before arming
-  armPending(now);
-  if (!AT.st && LV && LV.v && LV.v.d && !LV.mk && cur()) armTrade(cur(), LV.v.d, LV.tg);
+  if (atLimit()) {
+    ATQ = [];
+    if (AT.st === 'armed') cycleDone();
+  } else {
+    armPending(now);
+    if (!AT.st && LV && LV.v && LV.v.d && !LV.mk && cur()) armTrade(cur(), LV.v.d, LV.tg);
+  }

 // 4) status line
-    w.textContent = !S.ab ? '' : (AT.msg ? 'Auto trade: ' + AT.msg : (...));
+    w.textContent = ATRUN.stopped ? 'Auto trade stopped: ' + ATRUN.why + ' · P/L ' + sg(atNet())
+      : (AT.msg ? 'Auto trade: ' + AT.msg : (...)) + ' · P/L ' + sg(atNet());

 // 5) settings markup: Open Feed first + collapsible, Entry and gale limits, Broker after Open Feed
- <div class=card><h3>Entry and gale</h3> ... </div>
- <div class=card><h3>Broker</h3> ... </div>
- <div class=card><h3>Open Feed</h3> ... </div>
+ <div class=card><details id=ofeed><summary><b>Open Feed</b></summary> ... </details></div>
+ <div class=card><h3>Broker</h3> ... </div>
+ <div class=card><h3>Entry and gale</h3> ...
+   <div id=atlim hidden>
+    <div class=set><span>Stop on loss (0 = n/a)</span><input data-k=slLoss type=number step=0.01 min=0></div>
+    <div class=set><span>Stop on profit (0 = n/a)</span><input data-k=slProfit type=number step=0.01 min=0></div>
+    <div class=set><span>Max trades (0 = n/a)</span><input data-k=maxTrade type=number step=1 min=0></div>
+   </div>
+   <div id=abw class=m></div>
+ </div>

 // 6) change handler: numeric keys, clamps, ab reset + atlim visibility
-  const num = ['lead', 'gale', 'stake', 'mult', 'pay'];
+  const num = ['lead', 'gale', 'stake', 'mult', 'pay', 'slLoss', 'slProfit', 'maxTrade'];
     S[k] = box ? el.checked : num.includes(k) ? +el.value : el.value;
+    if (k === 'maxTrade') S.maxTrade = Math.max(0, Math.floor(+S.maxTrade || 0));
+    if (k === 'slLoss' || k === 'slProfit') S[k] = Math.max(0, +S[k] || 0);
+    if (k === 'ab') { if (S.ab) atSessionStart(); else { ATQ = []; if (AT.st) cycleDone(); } const lim = $('#atlim'); if (lim) lim.hidden = !S.ab; draw(); }
 ...
+  { const lim = $('#atlim'); if (lim) lim.hidden = !S.ab; }

 // 7) reset the session window when the panel loads with Auto trade already on
-load().then(() => { p2pEnsureId(); detectBrokerTz(); build(); ... });
+load().then(() => { p2pEnsureId(); detectBrokerTz(); if (S.ab) atSessionStart(); build(); ... });
```

## [1.11.0] - 2026-12-04

### Added
- **Open Feed (opt-in, off by default).** Settings → Open Feed shares the broker ticks and candle history the extension already receives with the Goshen relay, so other Goshen extensions and the mobile app can read the same broker's feed. The phone app cannot run a browser extension, so the relay is its path to real market data. New globals: `P2POUT`, `p2pSinceBy`, `p2pIn`, `p2pPeers`, `p2pSent`, `p2pBarsSent`; new state `S.shareP2p` and `S.p2pUrl`; `S.extId` generated once on load.
- **Conflict handling.** Incoming peer ticks are dropped when the local broker feed has a tick within 2 s whose price differs by more than 0.5% (the extension prefers its own broker). Peer ticks never move the broker clock (`off`). The relay rejects stale ticks, > 5% jumps, duplicate bars and conflicting bar closes per `(broker, symbol)`.

### Changed
- `tick(a, ts, p, src)` now takes a source: `p2p` ticks are validated against the local feed and counted, other ticks are buffered for sharing when Open Feed is on. Only `src !== 'p2p'` ticks update `off`.
- The Settings screen gains an **Open Feed** card: a share toggle, a relay URL input (`#p2pw` shows sent ticks/bars, peers and received ticks).
- The "never transmit data off-device" invariant is now "except the opt-in Open Feed, market data only"; the privacy policy documents the opt-in sharing.

### Code changes
```diff
# panel.js
-var S = { ..., tab: 'sig', pos: null, jr: [] };
+var S = { ..., tab: 'sig', pos: null, shareP2p: false, p2pUrl: '', extId: '', jr: [] };
+var P2POUT = [], p2pBusy = false, ..., p2pSinceBy = {}, p2pIn = 0, p2pPeers = 0, ...
+function brokerId() { ... }
+function p2pPost(path, body) { ... }
+function p2pEnsureId() { ... }
+function p2pFlushTicks() { ... POST /api/p2p/ticks ... }
+function p2pShareBars() { ... POST /api/p2p/bars ... }
+function p2pPull() { ... GET /api/p2p/feed ... tick(t.symbol, t.ts, t.price, 'p2p') ... }
+function p2pDraw() { ... }   function p2pTick() { ... }
+function p2pFetchJson(url, opts) { ... chrome.runtime.sendMessage({gsbP2pFetch:1, url, opts}) ... }
-function tick(a, ts, p) {
+function tick(a, ts, p, src) {
+  if (src === 'p2p') { ...drop on local conflict...; p2pIn++; }
+  else if (S.shareP2p && S.extId && P2POUT.length < 500) { P2POUT.push({ symbol: a, ts: Math.floor(ts / 1000), price: p }); }
-  if (ts > lastMax) { lastMax = ts; off = ts - Date.now(); }
+  if (src !== 'p2p' && ts > lastMax) { lastMax = ts; off = ts - Date.now(); }
@@ Settings HTML
+  <div class=card><h3>Open Feed</h3>
+   <label class="set"><span>Share broker data with other Goshen users</span><input type=checkbox data-k=shareP2p></label>
+   <div class=set><span>Relay URL</span><input data-k=p2pUrl type=text placeholder="http://localhost:3001"></div>
+   <div class=m id=p2pw>Open Feed off: nothing leaves this device.</div>
@@ [data-k] onchange
+      if (k === 'shareP2p') { P2POUT = []; p2pBarIdx = 0; p2pNote = ''; if (S.shareP2p) p2pEnsureId(); p2pDraw(); }
+      if (k === 'p2pUrl') { p2pNote = ''; p2pDraw(); }
@@ ui()
+  p2pTick();
@@ boot
-load().then(() => { detectBrokerTz(); build(); ... });
+load().then(() => { p2pEnsureId(); detectBrokerTz(); build(); ... p2pDraw(); ui(); ... });
```

```diff
# manifest.json
+  "host_permissions": ["http://localhost/*", "http://127.0.0.1/*"],
+  "background": { "service_worker": "background.js" },
```

New files: `packages/extension/background.js` (MV3 service worker that proxies Open Feed relay requests so the broker page's CSP cannot block them; allows only `http(s)://`). Server-side relay lives in `apps/server/src/lib/p2p.js` and `apps/server/src/routes/p2p.js`.

## [1.10.3] - 2026-12-03

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Fixed
- **Auto trade: a gale shown in the journal but never placed.** `stepTrade()` blocked every gale once the journal entry had *any* result, so an entry already judged `L` could stop a gale that was still due. The guard now blocks only when the gale was genuinely already recorded: the entry is unresolved (`je.r === '?'`), was skipped (`je.sk`), or its candle is already in the journal (`je.ev` contains `k + 1`). A plain entry loss no longer pre-empts the next gale.
- **Auto trade: journal recorded gales that were never sent.** If a gale's 10 s placement window was missed (background tab throttling, a socket reconnect, a slow frame), `stepTrade()` cancelled the cycle but `resolveAll()` still judged that gale from the candles. A missed gale is now recorded on the entry (`je.miss = k`) and `resolveAll()` stops at it (`k >= e.miss`), so the journal keeps only the gales that were actually placed.
- **Auto trade: gale placed count tracked.** `logSig()` stores `pk: 0`; when an order is sent, `stepTrade()` finds the entry by its first candle (`tg0`, not the gale candle) and stores `je.pk = b.k`. This is the placed-gale index the guard and journal can rely on.

### Journal / UI
- The entry summary shows `· G<n> not placed (window missed)` when a gale window was missed, so it is clear why the broker has no order for a gale.

### Code changes
```diff
# panel.js
-  const e = { ..., sm: S.sg ? 1 : 0 };
+  const e = { ..., sm: S.sg ? 1 : 0, pk: 0 };
@@ resolveAll
+        if (e.miss != null && k >= e.miss) { e.ev = ev; e.r = 'L'; e.pl = -+lost.toFixed(2); ch = 1; return; }
@@ stepTrade (armed)
-      const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg && !x.r && !x.sent);
-      if (je) { je.sent = true; save(); }
+      const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0 && !x.r);
+      if (je) { je.sent = true; je.pk = b.k; save(); }
@@ stepTrade (armed, missed window)
+      const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0 && !x.r);
+      if (je && b.k > 0) { je.miss = b.k; save(); }
@@ stepTrade (placed, lost)
-      if (je && je.r) { ... return; }
+      if (je && (je.r === '?' || je.sk || (je.ev || []).some(x => x.k === b.k + 1))) { ... return; }
@@ jrRow
+  ${e.miss != null ? ' · G' + e.miss + ' not placed (window missed)' : ''}
```

New files: none.

## [1.10.2] - 2026-12-03

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Changed
- **Market scan rows wrap instead of scrolling sideways.** A long signal line (pair, payout, bars, side, confidence, and the `skipped (gale running)` tag) now wraps to a second line (`white-space:normal; overflow-wrap:anywhere; flex:1 1 auto`) instead of being clipped with an ellipsis, so no horizontal scrollbar appears. The copy button stays pinned top-right (`align-items:flex-start`).
- **Less space before the copy buttons.** The gap in the Signal-tab signal row (`.sigrow`) and the Market row (`.mktline`) is reduced from 8px to 4px.

### Code changes
```diff
# panel.js
-.sigrow{display:flex;align-items:center;gap:8px}
+.sigrow{display:flex;align-items:center;gap:4px}
-.mktline{display:flex;justify-content:space-between;gap:8px}
+.mktline{display:flex;justify-content:space-between;align-items:flex-start;gap:4px}
-.mktline>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
+.mktline>span{min-width:0;flex:1 1 auto;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
```

New files: none.

## [1.10.1] - 2026-12-03

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`. First release of the 1.10 line to the two roots; it also fixes the 1.10.0 bugs reported from the update build.

### Fixed
- **Market scan: signals shown but not placed / placed at the wrong entry.** A round kept `SCAN.res` after it auto-stopped, so a stale signal could be shown and "Add" placed it at a later candle. The round now clears `SCAN.res` on restart, and a blocked pair is tagged (`SCAN.res[c].blk = 1`) and labelled `· skipped (gale running)` instead of silently missing.
- **Market scan: expired rows / Add during the wait.** `drawMkt()` now expires rows and disables Add whenever the scanner is not actively scanning (`exp = !SCAN.on`), while the button and badge still show "Scanning" until Stop (`scanning = SCAN.on || SCAN.hit`).
- **Smart gale: a skipped gale was not marked lost.** `resolveAll()` set `e.r = 'S'`; it now sets `e.r = 'L'` with `e.sk = 1`, so the skipped stake counts as a loss and the day stats/Recent/Records stay honest. The `· S n` field was dropped from the stats lines.
- **Smart gale: g2 shown as "skip" but an order still placed (at the g1 amount).** `stepTrade()` and the journal resolved the gale independently. `autoTrade()` now calls `resolveAll()` before `stepTrade()` and `stepTrade()` reads the journal's snapshotted decision (`je.nx`, matched on `je.nx.k === b.k + 1`), falling back to `galeDecision()` only when the journal has none; if the journal already resolved the entry (`je.r`) the trade is stopped. Orders and the record now always agree.

### Added
- **Settings > Advanced options** (collapsed card): Stochastic (14,3) `xst` (default on), SMA 7 / M7 `x7` (default on), SMA 20/50 / M20 `x20` (default off, +/-1 when price is beyond both averages and they are in order), Smart gale `sg` (default off). Changes rescore immediately.
- **Smart gale** (`smartGale()`, `trendScore()` in `engine.js`; `galeDecision()` in `panel.js`): after a lost entry, before each gale, compares the trend with the trend before the first entry and how far price moved against the entry. Trend backs the trade = gale as planned; trend strongly against / price running away = rollover; faded or unclear = insurance (skip). Snapshotted with the signal (`sm`).
- **Gale decision card** in the Signal tab: direction, stake, time and reason for the newest gale call.
- Journal: flipped steps show a rollover arrow, skipped steps show a shield; a skipped cycle is recorded as `L`.
- Backtest: each line tagged Smart gale ON/OFF plus a comparison line.

### Changed
- `engine.js`: SMA 7 and Stochastic votes are gated by `S.x7` / `S.xst`; `verdict()` divides by 9 instead of 8 (scaling the thresholds) only when M20 is on.
- `logSig()` stores `sm`; `armTrade()` stores `sm` and `tg0`; `armPending()` passes `e.sm`.
- Gale cap is `b.k < b.g` (entry + 2 gales for cap 2); a gale may be placed up to 10 s after the losing candle, an entry only within 2.5 s.
- Performance: debounced rescan (`rescanSoon`), cached `candles()` (`CC`/`DBV`/`BV`), throttled timezone probe (`tzEvery`), backtest analyses each candle once over the last 800.

### Code changes (key hunks)
```diff
# panel.js
-  if (LV && LV.mk && LV.mk.startsWith('No live ticks') && LV.a === a) { lastB = -1; setTimeout(scan, 50); }
+  if (LV && LV.mk && LV.mk.startsWith('No live ticks') && LV.a === a) { lastB = -1; rescanSoon(); }
+function rescanSoon(ms = 80) { if (rescanT) return; rescanT = setTimeout(() => { rescanT = 0; scan(); }, ms); }
@@ resolveAll
-        if (dec.act === 'skip') { ev.push({ ts, skip: 1 }); e.ev = ev; e.r = 'S'; ... }
+        if (dec.act === 'skip') { ev.push({ ts, skip: 1 }); e.ev = ev; e.r = 'L'; e.sk = 1; e.pl = -+lost.toFixed(2); ch = 1; return; }
@@ dayStats / #st2
-    `... W ${n('W')} · G1 ${n('G1')} · G2 ${n('G2')} · S ${n('S')} · L ${n('L')} ...`
+    `... W ${n('W')} · G1 ${n('G1')} · G2 ${n('G2')} · L ${n('L')} ...`
@@ stepTrade
+      const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg0);
+      if (je && je.r) { if (primary) cycleDone(); else b.done = true; return; }
+      if (b.sm) dec = (je && je.nx && je.nx.k === b.k + 1) ? { act: je.nx.act, d: je.nx.d } : galeDecision(cs, b.d, b.tg0, nextTs);
@@ autoTrade
+  if (AT.st || ATQ.length) resolveAll();
   armPending(now);
@@ drawMkt
-  const exp = !(SCAN.on || SCAN.hit);
+  const exp = !SCAN.on;
+  ... ${r.blk && v && v.d ? ' · skipped (gale running)' : ''}
@@ scanStep (round restart)
+  SCAN.res = {};
@@ autoTradeSignal
+  if (signalBlocked(...)) { sc.blk = 1; return false; }
```

```diff
# engine.js
- const s7=sma(c,7),s20=sma(c,20),s50=sma(c,50);
- if(px>s7&&s7>s20&&s20>s50)add('SMA7 Buy',1);...
+ if(S.x7!==false){ ...same SMA 7 votes... }
+ if(S.x20){ if(px>s20&&px>s50&&s20>s50)add('SMA 20/50 uptrend',1);else if(px<s20&&px<s50&&s20<s50)add('SMA 20/50 downtrend',-1) }
+ if(S.xst!==false){ ...same Stochastic votes... }
- function verdict(a){const s=a.score,conf=...,th=TH[S.minq],...
+ function verdict(a){const s=a.score,dv=S.x20?9:8,conf=Math.min(100,Math.round(Math.abs(s)/dv*100)),th=TH[S.minq]*dv/8,...
+ function trendScore(c){...}   function smartGale(c,dir,c0){...}
```

New files: none.

## [1.9.1] - 2026-12-03

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Added
- Timeframe buttons in Signal screen now show tooltips on hover with the exact timeframe.
- Records card in Journal now shows a summary row per day with win/gale/loss counts and net profit/loss with and without gale.

### Fixed
- Market scan button now correctly shows "Scan market" (not "Scanning...") when auto-stopped waiting for next candle; only shows "Scanning..." while actively scanning.

### Code changes

`panel.js`:
```diff
@@ Signal timeframe buttons
- <button data-tf=1>1 min</button>
+ <button data-tf=1 title="1 minute timeframe">1 min</button>
...
@@ drawJBook
+ function dayStats(entries) { ... }
+ ... + dayStats(groups[k]) + ...
@@ CSS
+ .jbstat{font-size:11px;color:var(--mu);margin-top:4px;padding-top:4px;border-top:1px dashed var(--bd)}
@@ drawMkt button state
+ ms.disabled = SCAN.on; msl.textContent = SCAN.on ? 'Scanning' : 'Scan market';
```

`CHANGELOG.md`: new section only.

New files: none.

## [1.9.0] - 2026-12-02

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Added
- Market scan button shows "Scanning..." with animated dots while running; Stop button disabled when idle.
- Scan stop clears signal badge and marks rows as Expired; Add signal disabled when stopped.
- Ignore now cancels caught journal/pending trades when Auto trade signals is on (via `cancelMarketTrade()`).
- Journal split into Recent (stats + newest) and Records (full grouped by date) cards; JBook toggle removed.
- Settings About card with creator OXiA Digital, contact dev@oxia.digital, website http://oxia.digital/agency, and Donate button.
- Solid/ghost buttons get gradient hover border; disabled buttons never get it.
- Scan button disabled while scanning; Stop disabled when idle; Add signal disabled when expired.

### Changed
- `signalBlocked()` used by both Signal scan and Market paths; Market paths call `resolveAll()` before gating.
- Market scan detail shows "Expired" instead of countdown when stopped; Add signal disabled.
- Ignore in Market now calls `cancelMarketTrade()` when `S.ac` or unresolved entry exists, removing `!e.r` journal entries, `AT`/`ATQ`, and `LV`.
- Journal screen split into Recent (newest 8) and Records (all, grouped by date) cards; JBook toggle removed.
- Solid/ghost buttons get gradient hover border; disabled buttons never get it.

### Code changes

`panel.js`:
```diff
+const ms = $('#ms'), msl = $('#msl'), msd = $('#msd'), mx = $('#mx');
+if (ms) { ms.disabled = SCAN.on; ms.setAttribute('aria-busy', SCAN.on ? 'true' : 'false'); }
+if (msl) msl.textContent = SCAN.on ? 'Scanning' : 'Scan market';
+if (msd) msd.hidden = !SCAN.on;
+if (mx) mx.disabled = !SCAN.on;
@@ drawMkt badge
-  bd.hidden = !sig;
+  bd.hidden = !sig || !SCAN.on;
@@ drawMkt rows
+  const exp = !SCAN.on;
+  cls += exp ? ' expired' : '';
+  <span class="mktcd${exp ? ' expired' : ''}">${exp ? 'Expired' : cd}</span>
+  <button class=go ...${exp ? ' disabled' : ''}>Add signal</button>
+  <button class=solid ...>Ignore</button>
@@ mktOpen interval
+  if (!SCAN.on) { if (el) el.textContent = 'Expired'; mktClose(); return; }
@@ mktAct ignore
+  if (S.ac || S.jr.some(e => e.a === code && !e.r)) { cancelMarketTrade(code); ... }
+  if (!SCAN.on) return;  // block Add when expired
@@ mktClose
-  if (!mktSel) return;
+  // always redraw
@@ scanStep auto-stop
-  drawMkt();
+  mktClose();
@@ UI handlers
-  $('#mx').onclick = () => { SCAN.on = false; SCAN.hit = false; mktNote = ''; drawMkt(); };
+  $('#mx').onclick = () => { SCAN.on = false; SCAN.hit = false; mktNote = ''; mktClose(); };
+  $('#ms').onclick = () => { if (SCAN.on) return; SCAN.on = true; scanStart(); };
+  $('#dn').onclick = () => { window.open('mailto:dev@oxia.digital?subject=Support%20Goshen%20Signal%20Bot', '_blank', 'noopener'); };
+  // removed #jb handler
@@ draw()
+  drawJBook();
@@ Journal HTML
-  JBook toggle + hidden #jbk
+  Recent card + Records card (always visible)
@@ Settings HTML
+  About card with creator/contact/website + Donate button
@@ CSS
+  :is(.solid,.ghost):hover:not(:disabled){border:1px solid transparent;background:linear-gradient(var(--chip),var(--chip)) padding-box,linear-gradient(135deg,var(--g1),var(--g2)) border-box}
+  :is(.go,.solid,.ghost):disabled{opacity:.45;cursor:not-allowed}
+  .dots animation with prefers-reduced-motion
+  .mktcd.expired{color:var(--dn)} .mktrow.expired{opacity:.72}
```

`AGENTS.md` / `README.txt` / `manifest.json` / `package.json` — version bump to 1.9.0 and docs updated.

`CHANGELOG.md`: new section only; no released entries rewritten.

New files: none.

## [1.8.1] - 2026-12-02

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Fixed
- Market Auto trade signals and manual **Add signal** now use the same gale-cycle skip rule as the Signal tab (`signalBlocked()`), so a pair is not re-armed every minute while its previous entry/gale chain is still running.
- Entry and gale amounts now use the stake/multiplier snapshot saved with the signal, matching the journal P/L even if Settings change mid-cycle.

### Changed
- Removed the Market-only `!e.r` pair guard; `signalBlocked()` is the single rule used by Signal scan and both Market arming paths.

### Code changes

`panel.js`:
```diff
+function signalBlocked(a, tf, tg, now) {                           // one gale rule for Signal scan and Market signals
+  if (!S.skp) return false;
+  const st = tf * 60000;
+  if (S.jr.some(e => !e.r && e.a === a && e.tf === tf && e.tg !== tg
+    && tg < e.tg + (e.g + 1) * st && e.tg < tg + (S.gale + 1) * st
+    && now < e.tg + (e.g + 3) * st)) return true;
+  if (AT.st && AT.a === a && AT.tf === tf && AT.tg !== tg && now < AT.tg + (AT.g + 3) * st) return true;
+  return ATQ.some(b => b.a === a && b.tf === tf && b.tg !== tg && now < b.tg + (b.g + 3) * st);
+}
@@ scan
-  const bz = S.skp && v.d && S.jr.some(e => !e.r && e.a === a && e.tf === S.tf && e.tg !== tg && tg < e.tg + (e.g + 1) * st && e.tg < tg + (S.gale + 1) * st && now < e.tg + (e.g + 3) * st);
+  const bz = signalBlocked(a, S.tf, tg, now);
@@ autoTradeSignal
-  if (S.jr.some(e => e.a === code && e.tf === S.tf && !e.r && !e.sent)) return false;   // one unplaced entry per pair at a time
+  if (signalBlocked(code, S.tf, tg, now)) return false;
@@ mktAct
+  resolveAll();
+  if (signalBlocked(code, S.tf, tg, now)) {
+    mktNote = `${CAT[code].label} skipped: gale cycle still running`;
+    mktSel = ''; drawMkt(); return;
+  }
@@ armTrade
-function armTrade(a, d, tg, g = S.gale) {
+function armTrade(a, d, tg, g = S.gale, stake = S.stake, mult = S.mult) {
-  const b = { a, tf: 1, d, k: 0, g: Math.max(0, Number(g) || 0), tg, st: 'armed', rf: 0, msg: ... };
+  const b = { a, tf: 1, d, k: 0, g: Math.max(0, Number(g) || 0), stake: Number(stake) || S.stake, mult: Number(mult) || S.mult, tg, st: 'armed', rf: 0, msg: ... };
@@ armPending
-    armTrade(e.a, e.d, e.tg, e.g);
+    armTrade(e.a, e.d, e.tg, e.g, e.st, e.mu);
@@ stepTrade
-      const amount = S.stake * Math.pow(S.mult, b.k);
+      const amount = b.stake * Math.pow(b.mult, b.k);
@@ scanStep
+  resolveAll();
```

`AGENTS.md` / `README.txt`:
```diff
- place `openOrder` (stake x mult^k) ...
+ place `openOrder` (entry stake x multiplier^k, snapshotted with the signal) ... `signalBlocked()` is the single skip rule shared by Signal scan and Market signals ...
- (one unplaced entry per pair at a time)
+ With "Skip signals during a gale cycle" on, a pair whose gale chain is still running is skipped by both Market paths, exactly like the Signal tab.
```

`manifest.json` / `README.txt` / monorepo-only `package.json`:
```diff
-  "version": "1.8.0",
+  "version": "1.8.1",
-GOSHEN SIGNAL BOT - Chrome extension (v1.8.0)
+GOSHEN SIGNAL BOT - Chrome extension (v1.8.1)
```

Verification: temporary Node harness drove the real placement functions with a fake clock. Before the fix: 15 orders with repeated same-pair cycles; after: 3 orders (`1`, `2.2`, `4.84`) with `S.skp` on, and repeats restored with `S.skp` off. Harness was not shipped.

New files: none.

## [1.8.0] - 2026-12-02

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Changed
- Renamed Auto-bet / Auto catch wording and identifiers to Auto trade equivalents in code, UI, and docs. Historical changelog entries keep their original wording.
- Auto trade now uses the gale cap saved on each armed entry instead of the live Settings value, so changing Gale after a signal is armed cannot change that signal's plan.

### Fixed
- A new signal can be logged for a pair once the previous entry has been placed: scanner/Add guards now reject only unplaced journal entries (`!e.r && !e.sent`) instead of every unresolved entry.

### Docs
- README, AGENTS, panel UI copy, and version strings now use Auto trade terminology; docs describe one unplaced entry per pair and the per-signal gale cap.

### Code changes

`panel.js`:
```diff
-function armBet(a, d, tg) {
+function armTrade(a, d, tg, g = S.gale) {
-  const b = { a, tf: 1, d, k: 0, tg, st: 'armed', rf: 0, msg: `Armed ${d > 0 ? 'CALL' : 'PUT'} ${a} @ ${fm(tg)}` };
+  const b = { a, tf: 1, d, k: 0, g: Math.max(0, Number(g) || 0), tg, st: 'armed', rf: 0, msg: `Armed ${d > 0 ? 'CALL' : 'PUT'} ${a} @ ${fm(tg)}` };
-    armBet(e.a, e.d, e.tg);
+    armTrade(e.a, e.d, e.tg, e.g);
-    if (b.k < S.gale) { b.k++; b.tg += b.tf * 60000; b.st = 'armed'; }
+    if (b.k < b.g) { b.k++; b.tg += b.tf * 60000; b.st = 'armed'; }
-  if (S.jr.some(e => e.a === code && e.tf === S.tf && !e.r)) return false;   // one live entry per pair at a time
+  if (S.jr.some(e => e.a === code && e.tf === S.tf && !e.r && !e.sent)) return false;   // one unplaced entry per pair at a time
@@ identifiers/labels
-autoBet / armBet / stepBet / autoCatch / AB / ABQ / abTxt / Auto-bet / Auto catch
+autoTrade / armTrade / stepTrade / autoTradeSignal / AT / ATQ / atTxt / Auto trade / Auto trade signal
```

`AGENTS.md` / `README.txt`:
```diff
- Auto-bet (`S.ab`, ...) (`AB` / `ABQ`)
+ Auto trade (`S.ab`, ...) (`AT` / `ATQ`) ... gale cap saved on that entry ...
- AUTO-BET (off by default)
+ AUTO TRADE (off by default)
- (one live entry per pair at a time)
+ (one unplaced entry per pair at a time)
```

`manifest.json` / `README.txt` / monorepo-only `package.json`:
```diff
-  "version": "1.7.1",
+  "version": "1.8.0",
-GOSHEN SIGNAL BOT - Chrome extension (v1.7.1)
+GOSHEN SIGNAL BOT - Chrome extension (v1.8.0)
-  "version": "1.6.0",
+  "version": "1.8.0",
```

`CHANGELOG.md`: new section only; no released entries rewritten.

New files: none.

## [1.7.1] - 2026-12-02

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Fixed
- Only one bet could be armed: `armBet()` replaced an already-armed `AB` instead of queuing it. A second waiting signal (Signal tab, Add signal, or Auto catch) now goes into `ABQ`, so every pending entry gets its own order at its own entry candle.
- All unresolved **future** journal entries are now reconciled into `AB`/`ABQ` on every tick (`armPending()`), so several waiting entries are handled even after a panel reload. Entries whose entry time has passed are marked `sent` instead of being placed late.
- Placed entries are marked `sent` in `S.jr`, so a reload cannot place the same order twice; `logSig()` preserves that marker when it replaces an unresolved duplicate.

### Code changes

`panel.js`:
```diff
  if (i < 0) S.jr.push(e); else if (!S.jr[i].r) S.jr[i] = e;
+ if (i < 0) S.jr.push(e); else if (!S.jr[i].r) S.jr[i] = { ...e, sent: !!S.jr[i].sent };
@@ armBet
- if (!AB.st || AB.st === 'armed') AB = b; else ABQ.push(b);
+ if (!AB.st) AB = b; else ABQ.push(b);
+ function armPending(now) {
+   if (!S.ab || S.tf !== 1) return;
+   S.jr.forEach(e => {
+     if (e.r || e.sent || e.tf !== 1 || !e.d) return;
+     if (e.tg < now - 60000) { e.sent = true; return; }
+     ...armBet(e.a, e.d, e.tg);
+   });
+ }
@@ stepBet
  placeOrder(b.a, b.d, amount);
+ const je = S.jr.find(x => x.a === b.a && x.tf === b.tf && x.tg === b.tg && !x.r && !x.sent);
+ if (je) { je.sent = true; save(); }
@@ autoBet
  const now = srv();
+ armPending(now);
```

`manifest.json` / `README.txt` — version bump and docs:
```diff
-  "version": "1.7.0",
+  "version": "1.7.1",
-GOSHEN SIGNAL BOT - Chrome extension (v1.7.0)
+GOSHEN SIGNAL BOT - Chrome extension (v1.7.1)
+ Multiple waiting journal signals are queued: each places its own order at its own entry candle, and already-placed entries are not repeated after a reload.
```

`AGENTS.md`:
```diff
- Auto-bet ... is a small state machine in `panel.js` (`AB`): arm at the signal's `LV.tg` ...
+ Auto-bet ... is a small state machine in `panel.js` (`AB` / `ABQ`): every unresolved future journal entry is armed into `AB` or queued in `ABQ` at its `tg` ... Entries already sent are marked `sent` so they are not placed twice.
```

## [1.7.0] - 2026-12-02

Applied to both `goshen-signal-bot-extension/` and `goshen-bot-monorepo/packages/extension/`.

### Added
- **Auto catch** (`S.ac`) now also arms a real Auto-bet order when Auto-bet (`S.ab`) is enabled on a 1-minute chart. It still logs the signal to `S.jr`, does not move the chart, and keeps the one-unresolved-entry-per-pair guard. Scanner rows alone still never place orders.

### Fixed
- **Market scan now honours the Payout % setting on every round.** The scan queue is cleared at the end of a round, rows are re-filtered by the live `CAT[code].pay`, `Add signal` rejects pairs below the setting, and changing Payout immediately drops stale low-payout rows and rebuilds the pending scan.
- Corrected the stale panel header that claimed the panel never places trades.

### Docs
- Updated `README.txt` and `AGENTS.md` for the payout filtering and Auto catch behaviour; verified both extension copies are byte-identical.

### Code changes

`panel.js`:
```diff
-/* ... It never places trades; the only outgoing message is the pair switch you ask for in the panel. */
+/* ... It sends broker orders only when Auto-bet is enabled by the user (Signal tab, Add signal, or Auto catch). */
@@
-function scanList() { const p = +S.pay || 0; return Object.keys(CAT).filter(c => CAT[c].pay >= p); }
+const payOk = c => !!(CAT[c] && CAT[c].pay >= (+S.pay || 0));
+function scanList() { return Object.keys(CAT).filter(payOk); }
@@ scanStep end of round
- SCAN.hit = true; SCAN.on = false; SCAN.i = 0; mktB = ...
+ SCAN.hit = true; SCAN.on = false; SCAN.i = 0; SCAN.q = []; mktB = ...
@@ autoCatch
+ if (!payOk(code)) return false;
  logSig(code, sc.v, tg);
+ if (S.ab && S.tf === 1) armBet(code, sc.v.d, tg);
@@ mktAct
- if (!CAT[code] || !r || !r.v || !r.v.d) return;
+ if (!payOk(code) || !r || !r.v || !r.v.d) return;
@@ drawMkt
- Object.entries(SCAN.res).filter(([c, r]) => CAT[c] && ...
+ Object.entries(SCAN.res).filter(([c, r]) => payOk(c) && ...
@@ [data-k] handler
+ if (k === 'pay') {
+   if (mktSel && !payOk(mktSel)) mktSel = '';
+   Object.keys(SCAN.res).forEach(c => { if (!payOk(c)) delete SCAN.res[c]; });
+   SCAN.q = []; drawMkt();
+   if (SCAN.on && !SCAN.busy) scanStep();
+ }
```

`manifest.json` / `README.txt` — version bump and docs:
```diff
-  "version": "1.6.0",
+  "version": "1.7.0",
-GOSHEN SIGNAL BOT - Chrome extension (v1.6.0)
+GOSHEN SIGNAL BOT - Chrome extension (v1.7.0)
+ Changing Payout immediately removes rows below the new setting.
+ With Auto-bet enabled on a 1-minute chart, Auto catch also arms a real order at the scheduled entry candle.
```

`AGENTS.md`:
```diff
- When **Auto catch** ... without moving the chart or arming auto-bet, and skips a pair that already has an unresolved `S.jr` entry.
+ When **Auto catch** ... without moving the chart, arms `AB`/`ABQ` when `S.ab && S.tf === 1`, and skips pairs below `S.pay` or with an unresolved `S.jr` entry.
- Auto-bet ... Never auto-bet passively from scanner results (only from Signal tab `LV` or an explicit **Add signal** click).
+ Auto-bet ... may be armed only from Signal tab `LV`, an explicit **Add signal** click, or **Auto catch** (`S.ac`) when the user has also enabled Auto-bet; scanner rows never place orders by themselves.
```

### New files
- `goshen-bot-monorepo/packages/extension/AGENTS.md` — mirrored from `goshen-signal-bot-extension/AGENTS.md` so both copies share the same invariants.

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
