'use strict';

const { Router } = require('express');
const p2p = require('../lib/p2p');

const router = Router();

function tfMinutes(tf) {
  const m = String(tf || '1m').match(/(\d+)/);
  const n = m ? Number(m[1]) : 1;
  return Math.max(1, n || 1);
}

function demoCandles(limit, periodMs) {
  const now = Date.now();
  const candles = [];
  let price = 1.085 + (Math.random() * 0.01 - 0.005);
  for (let i = limit - 1; i >= 0; i--) {
    const t = new Date(now - i * periodMs).toISOString();
    const o = price;
    const change = (Math.random() - 0.5) * 0.001;
    const c = o + change;
    const h = Math.max(o, c) + Math.random() * 0.0005;
    const l = Math.min(o, c) - Math.random() * 0.0005;
    price = c;
    candles.push({ t, o, h, l, c, v: Math.floor(100 + Math.random() * 900) });
  }
  return candles;
}

// GET /api/candles/:symbol?timeframe=1m&limit=60&broker=&p2p=1
// With p2p=1 the peer-assisted Open Feed is blended in: real broker ticks
// shared by opted-in extensions replace the simulated demo series.
router.get('/:symbol', async (req, res) => {
  const { symbol } = req.params;
  const { timeframe = '1m', limit = 60, broker = 'Pocket Option', p2p: p2pFlag } = req.query;

  const periodSec = tfMinutes(timeframe) * 60;
  const n = Math.max(1, Math.min(2000, Number(limit) || 60));
  const wantP2p = String(p2pFlag) === '1' || String(p2pFlag) === 'true';

  const p2pCandles = wantP2p
    ? await p2p.candlesFor({ broker, symbol, periodSec, limit: n })
    : [];
  const stats = p2p.status({ broker, symbol });
  const persistent = p2p.persistent();

  if (p2pCandles.length >= 2) {
    return res.json({
      symbol: p2p.normSymbol(symbol),
      timeframe,
      count: p2pCandles.length,
      candles: p2pCandles,
      source: 'p2p',
      p2p: { contributors: stats.contributors, tickCount: stats.ticks, barCount: stats.bars, lastTs: stats.lastTs, persistent },
      note: `Open Feed: real broker candles shared by ${stats.contributors} Goshen peer${stats.contributors === 1 ? '' : 's'}.`,
    });
  }

  const candles = demoCandles(n, periodSec * 1000);

  res.json({
    symbol,
    timeframe,
    count: candles.length,
    candles,
    source: 'demo',
    p2p: { contributors: stats.contributors, tickCount: stats.ticks, barCount: stats.bars, lastTs: stats.lastTs, requested: wantP2p, persistent },
    note: wantP2p
      ? stats.contributors
        ? `Open Feed has ${stats.bars} shared candles and ${stats.ticks} live ticks; need more history. Showing demo data.`
        : 'Open Feed has no shared data yet; showing demo data. Run the Goshen extension with Open Feed enabled.'
      : 'Demo data. Enable Open Feed (p2p=1) or connect a real feed.',
  });
});

module.exports = router;
