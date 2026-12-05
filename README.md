# Goshen Signal Bot Monorepo

Monorepo for the Goshen Signal Bot ecosystem:

- `apps/app` — React Native + Expo consumer app
- `apps/server` — Node.js + Express API backend
- `packages/extension` — Chrome Manifest V3 extension (load-unpacked or Chrome Web Store)

## Structure

```
goshen-bot-monorepo/
├── package.json            # root workspace + devDeps (turbo)
├── turbo.json              # turbo pipeline
├── README.md               # this file
├── LICENSE                 # MIT
├── privacy-policy.md       # privacy policy (also for Chrome Web Store)
├── logo.svg                # repo / store icon
├── screenshots/
│   └── panel.png           # screenshot of the panel in a broker tab
├── apps/app/               # React Native + Expo app
├── apps/server/            # API backend
└── packages/extension/     # Chrome extension (Manifest V3)
```

## Install

```bash
npm install
```

## Run

```bash
# app (Expo)
npm run start --workspace @goshen/app

# API server
npm run dev --workspace @goshen/server
```

## Open Feed (peer-assisted market data)

Open Feed lets opted-in Chrome extensions share the broker data they already receive (live ticks + OHLC candle history) through the API server, so other extensions and the mobile app can read an accurate, broker-isolated feed without running a browser extension.

- Extension: Settings → **Open Feed** → turn on *Share broker data* and set the relay URL (default `http://localhost:3001`). Off by default.
- App: Settings → **Open Feed (peer-shared data)**. When on, `GET /api/candles` is requested with `p2p=1` and blends shared candles; off uses demo data.
- Endpoints:
  - `POST /api/p2p/ticks` — `{ broker, extId, ticks:[{symbol, ts, price}] }`
  - `POST /api/p2p/bars` — `{ broker, extId, bars:[{symbol, period, t, o, h, l, c, v}] }`
  - `GET /api/p2p/feed?broker=&symbol=&since=&excludeExtId=` — live ticks from peers
  - `GET /api/p2p/status?broker=&symbol=` — contributor/tick/bar counts
  - `GET /api/candles/:symbol?timeframe=1min&limit=300&broker=Pocket%20Option&p2p=1` — merged feed
- Data is keyed per broker (`(broker, symbol)`), validated for recency, price conflicts and rate limits, and expires automatically (ticks ~60 s, bars ~12 h). No personal data is shared.

## Extension

The Chrome extension lives in `packages/extension/` and is built with no external dependencies (inline vanilla JS).

**Load unpacked (development):**
1. `chrome://extensions` → Developer mode → Load unpacked → choose `packages/extension/`
2. Open your broker tab and reload it so the hook captures the live socket.
3. After editing, click the reload icon on `chrome://extensions`, then reload the broker tab.

**Publish (Chrome Web Store):**
- Zip `packages/extension/` and upload as a new item in the Chrome Web Store developer dashboard.
- Requires store icon (≥128×128), ≥1 screenshot, privacy policy URL, and permissions justification for `storage` and `clipboardWrite`.

## Version & changelog (do not break)

- Every release: bump `packages/extension/manifest.json` `version` and `packages/extension/README.txt` together.
- Add a new `## [x.y.z]` section to `packages/extension/CHANGELOG.md` under Added / Changed / Fixed / Removed / Docs, with diff snippets for every edited file. Never rewrite or reorder released entries — append a new section.

## Risk

The extension reads broker frames and can send `openOrder` when Auto-bet is enabled. Chrome Web Store review may scrutinize trading-site interaction. Fallback if rejected: keep load-unpacked distribution via GitHub Release.
