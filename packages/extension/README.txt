GOSHEN SIGNAL BOT - Chrome extension (v1.13.12)

INSTALL
1. Unzip this folder.
2. Chrome: open chrome://extensions, turn on "Developer mode" (top right).
3. Click "Load unpacked" and choose the unzipped folder.
4. Open your broker (pocketoption.com) and RELOAD the tab once. The extension must load before the page opens its connection.
5. The Goshen panel appears at the top right with a vertical menu (Signal, Market, Journal, Settings) and a live candle chart.
   Drag the title bar to move it anywhere; the menu moves to the left when the panel is on the left half of the screen.
   The - button minimises it. Settings > Reset panel position puts it back.

HOW IT WORKS
- It listens (read-only) to the price ticks the broker already sends to your browser, reads the candle history already loaded
  on the chart, builds 1/2/3/5/10-minute candles from them, and runs the same analysis as the Goshen web app and APK.
- OTC pairs work any time, because the ticks come from the broker, not from a forex data provider.
- Every signal is later judged against the broker's own result and prices (the broker's closed-deal frame settles a live order immediately; candles and up to 3 minutes of bounded history refreshes are the fallback), and the journal shows the open and close of each candle (tap a line).
- The copy icon next to the trade badge copies the current signal as text: pair, payout and timeframe, side and quality,
  score and agreement, then the entry and gale (G1/G2) times.
- Choosing an OTC pair in the panel clicks the broker's own asset picker, so the chart moves to that pair as well.
  The list only shows pairs whose broker payout is at least the "Payout %" setting (the pair you already selected stays
  visible even if its payout drops). Nothing is sent off your device; settings and journal stay in your browser.
- The bot's timeframe (1/2/3/5/10 min) also selects the broker chart's timeframe (M1/M2/M3/M5/M10), once on load and whenever
  you change it, so the chart you see matches the candles the bot analyses.

AUTO TRADE (off by default)
- Settings -> "Auto trade on signal" places the broker's own 60-second order on the CURRENT account (demo or live).
  It opens stake x multiplier at the signal's scheduled entry candle and follows the gale plan on losses.
  Multiple waiting journal signals are queued: each places its own order at its own entry candle, and already-placed
  entries are not repeated after a reload. It is 1-minute only; the panel shows a red warning when the account is live. Leave it off until the backtest and
  journal look good on a demo account.

MARKET SCAN
- The "Market scan" tab fetches history over the socket for every OTC pair at or above your payout setting without
  moving your chart, scores each one, and lists the best first. Changing Payout immediately removes rows below the
   new setting. While scanning, the button reads "Scanning..." with animated dots and is disabled; Stop is disabled when
   no scan is running. Stopping clears the signal badge and marks saved rows as Expired. It also stops by itself after a
   round that found at least one signal; press Scan market again to run another round.
- Click a signal row to expand it in place with the score, a countdown to the next candle close, and "Add signal" /
  "Ignore". When the scan is stopped the countdown is replaced by "Expired" and Add signal is disabled. The detail closes
  by itself after 5 seconds. Add stays on the Market scan tab, logs the signal straight into the journal, switches the
  chart and loads candle history, and arms Auto trade for the entry candle if enabled. Ignore removes the pair from the
  list; when Auto trade signals is on it also removes that pair's unplaced journal entry and pending gale.
- Each signal row also has a small copy icon in its line, so you can copy that pair's signal text without opening the detail.
- Tick "Auto trade signals" under the list to log every signal the scan finds straight into the journal, like
  "Add signal", but without moving your chart. With "Skip signals during a gale cycle" on, a pair whose gale
  chain is still running is skipped by both Market paths, exactly like the Signal tab. With Auto trade enabled on a
  1-minute chart, it also arms a real order at the scheduled entry candle.
- Timestamps in the panel (entry time, gale plan, journal) follow your broker account's timezone automatically (or can be
  chosen in Settings -> Timezone).

JOURNAL
- The Journal screen has two cards. "Recent" shows the newest signals and stats; "Clear" only hides older rows from this
  screen, nothing is deleted. "Records" shows the full saved journal grouped by date with a date filter (dates use the
  broker account timezone). Tap a line to see its entry and gale candles.

OPEN FEED (optional, off by default)
- Settings > Open Feed lets you share the broker ticks and candle history this extension already receives with the Goshen
  relay, so other Goshen extensions and the mobile app can read the same broker's feed. The primary goal is to give the
  phone app real market data even though it cannot run a browser extension.
- Turn on "Share broker data with other Goshen users". The Relay URL defaults to https://openfeed.oxia.digital (set a
  different one only if you run your own relay). Off by default: nothing leaves your device until you turn it on. Turn it
  off to stop sharing immediately.
- Only market data is shared (broker, pair, timestamps, prices, OHLC) plus a random extension id. No personal data, no
  account or order information. Data is kept per broker, checked for price conflicts against other peers, and expires
  automatically. The panel line under the switch shows sent ticks/bars, peers seen and shared ticks received.

ADVANCED OPTIONS (Settings)
- Settings > Advanced options (tap to open) holds four switches:
  * Stochastic (14,3) in the score: on by default.
  * SMA 7 (M7) in the score: on by default.
  * SMA 20/50 (M20) trend in the score: off by default. When on, the score gets +1 when price is above both averages and
    SMA 20 is above SMA 50 (and -1 for the opposite).
  * Smart gale: off by default. After a lost entry the bot compares the trend with the trend at your first entry before
    each gale: trend still backs the trade = gale as planned; trend turned against it = rollover (gale on the other side);
    trend faded or price is running away = insurance (the gale is skipped, no doubled stake).
  The Signal tab shows the call in the "Gale decision" card. With Auto trade on, the same decision is applied to the real
  gale orders (it is saved with each signal, like the stake). A skipped cycle is recorded as a loss ("L") in the journal so
  the daily stats stay honest; the Backtest shows Smart gale ON and OFF lines so you can compare.
- The gale never goes beyond the "Gale" setting (entry + 1st gale + 2nd gale = 3 orders at most). A gale order may be placed
  up to 10 seconds after the losing candle closes; an entry only within 2.5 seconds of its candle.

FIRST MINUTES
- Signals need 60 closed candles. The panel reads the candle history the broker already sends for the chart, so most
  assets show a signal right away; live ticks keep the newest candle updated. If the chart has little history loaded,
  pan the chart left once to load more.
- Pick any OTC pair in the panel (or leave "Auto" to follow the broker's chart asset). Switching moves the broker's
  chart and data feed to your pair; the saved pair is re-applied when you reload the page.

IF THE PANEL SAYS "no data"
- Reload the broker tab. If it still says no data, the panel lists the event names it saw: send them to your developer.
  The broker can change its message format at any time.

OTHER BROKER DOMAINS
- Edit manifest.json, add the domain to both "matches" lists, then click the reload icon on chrome://extensions.

ABOUT
- Goshen Signal Bot is free. Created by OXiA Digital. Developer contact: dev@oxia.digital. Website: http://oxia.digital/agency.
  The Settings tab has an About card with a Donate button.

IMPORTANT
- Educational tool, not financial advice. OTC prices are generated by the broker. Use the Backtest button and the journal
  on a DEMO account first. Auto trade can place real orders on a live account: keep it off until you understand the gale
  plan. Check your broker's terms: some restrict third-party tools.
