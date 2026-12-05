const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001';

const qs = (params) =>
  Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&');

export const api = {
  async health() {
    const r = await fetch(`${BASE_URL}/health`);
    return r.json();
  },
  async analyze({ asset, timeframe, candles }) {
    const r = await fetch(`${BASE_URL}/api/signals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asset, timeframe, candles }),
    });
    if (!r.ok) throw new Error(`API error ${r.status}`);
    return r.json();
  },
  async candles(symbol, timeframe = '1m', limit = 60, opts = {}) {
    const query = qs({ timeframe, limit, p2p: opts.p2p ? '1' : '', broker: opts.broker });
    const r = await fetch(`${BASE_URL}/api/candles/${encodeURIComponent(symbol)}?${query}`);
    if (!r.ok) throw new Error(`Candles error ${r.status}`);
    return r.json();
  },
  async p2pStatus(symbol, broker) {
    const query = qs({ symbol, broker });
    const r = await fetch(`${BASE_URL}/api/p2p/status?${query}`);
    if (!r.ok) throw new Error(`P2P status error ${r.status}`);
    return r.json();
  },
};
