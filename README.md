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
