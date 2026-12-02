const { Router } = require('express');
const router = Router();

// GET /api/candles/:symbol - proxy candle data (demo fallback)
router.get('/:symbol', (req, res) => {
  const { symbol } = req.params;
  const { timeframe = '1m', limit = 60 } = req.query;

  const now = Date.now();
  const step = 60000; // 1 minute
  const candles = [];
  let price = 1.0850 + (Math.random() * 0.01 - 0.005);

  for (let i = limit - 1; i >= 0; i--) {
    const t = new Date(now - i * step).toISOString();
    const o = price;
    const change = (Math.random() - 0.5) * 0.001;
    const c = o + change;
    const h = Math.max(o, c) + Math.random() * 0.0005;
    const l = Math.min(o, c) - Math.random() * 0.0005;
    price = c;
    candles.push({ t, o, h, l, c, v: Math.floor(100 + Math.random() * 900) });
  }

  res.json({
    symbol,
    timeframe,
    count: candles.length,
    candles,
    source: 'demo',
    note: 'Demo data. Connect a real feed via POST /api/signals.',
  });
});

module.exports = router;
