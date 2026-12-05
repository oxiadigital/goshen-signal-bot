# Goshen Signal Bot — Privacy Policy

Goshen Signal Bot is a Chrome extension that reads price ticks the broker already sends to your browser. It does not collect, transmit, or store any personal data off your device, except when you explicitly turn on the optional Open Feed (see below).

## Data collected
None. The extension does not collect personal data.

## Data shared
Nothing is sent off-device unless you turn on **Open Feed** in Settings. Open Feed is off by default.

## Open Feed (opt-in, off by default)
When you enable Open Feed, the extension shares the market data it already receives from your broker — price ticks and candle history for the pairs you are watching or scanning — with the Goshen relay so that other Goshen extensions and the Goshen mobile app can read the same broker's feed. The shared payload contains only `broker`, `symbol`, timestamps, prices and OHLC values plus a random extension identifier. It never contains your name, email, account number, login, password, or any other personal data, and it never contains order or account information. Shared data is keyed per broker, validated for price conflicts, expires automatically, and can be stopped at any time by turning Open Feed off. This app (the mobile client) only reads shared data; it does not upload any.

## Local storage
Settings and journal entries are kept only in your browser's `chrome.storage.local` under the key `gsb`. This data never leaves your device.

## Account data
The extension never requests or handles your broker login, password, or funds.

## Auto-bet
Off by default. When you enable it, the extension only places the broker's own 60-second order on your current account, on the 1-minute timeframe, at the scheduled entry candle. It never deposits, withdraws, or changes account settings.

## Contacts
Questions or concerns: dev@oxia.digital

Last updated: December 2026
