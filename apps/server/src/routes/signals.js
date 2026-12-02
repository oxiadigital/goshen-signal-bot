const { Router } = require('express');
const router = Router();

// GET /api/signals - latest signal state
router.get('/', (_req, res) => {
  res.json({
    signal: null,
    message: 'Use POST /api/signals to submit a signal for evaluation',
  });
});

// POST /api/signals - submit candle data for analysis
router.post('/', (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { asset, timeframe, candles } = req.body;

  if (!Array.isArray(candles) || candles.length === 0) {
    return res.status(400).json({ error: 'candles array is required' });
  }

  // Simple trend heuristic mirroring the extension logic
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const close = Number(last.close);
  const open = Number(last.open);
  const direction = close > open ? 1 : close < open ? -1 : 0;

  const score = Math.min(100, Math.max(0, 50 + direction * 20));
  const side = direction > 0 ? 'BUY' : direction < 0 ? 'SELL' : 'NEUTRAL';

  res.json({
    asset,
    timeframe,
    side,
    score,
    quality: score >= 70 ? 'high' : score >= 50 ? 'medium' : 'low',
    agreement: `${Math.round(score / 10)}/${Math.round(score / 10) + 1}`,
    entry: last.close,
    candles: candles.slice(-5),
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
