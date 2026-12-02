const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001';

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
  async candles(symbol, timeframe = '1m', limit = 60) {
    const r = await fetch(`${BASE_URL}/api/candles/${symbol}?timeframe=${timeframe}&limit=${limit}`);
    if (!r.ok) throw new Error(`Candles error ${r.status}`);
    return r.json();
  },
};
