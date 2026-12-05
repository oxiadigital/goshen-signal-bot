'use strict';

const { Router } = require('express');
const p2p = require('../lib/p2p');

const router = Router();

// POST /api/p2p/ticks
// Body: { broker, extId, ticks: [{ symbol, ts, price }] }
router.post('/ticks', (req, res) => {
  const out = p2p.ingestTicks(req.body || {});
  if (!out.ok) return res.status(400).json(out);
  res.json(out);
});

// POST /api/p2p/bars
// Body: { broker, extId, bars: [{ symbol, period, t, o, h, l, c, v }] }
router.post('/bars', (req, res) => {
  const out = p2p.ingestBars(req.body || {});
  if (!out.ok) return res.status(400).json(out);
  res.json(out);
});

// GET /api/p2p/feed?broker=&symbol=&since=<sec>&excludeExtId=&limit=
// Live ticks shared by other peers (broker-isolated).
router.get('/feed', (req, res) => {
  const { broker = '', symbol = '', since = 0, excludeExtId = '', limit = 1000 } = req.query;
  if (!p2p.normSymbol(symbol)) {
    return res.status(400).json({ error: 'symbol is required' });
  }
  const out = p2p.readTicks({
    broker,
    symbol,
    sinceSec: Number(since) || 0,
    excludeExtId: String(excludeExtId || ''),
    limit: Math.min(2000, Math.max(1, Number(limit) || 1000)),
  });
  res.json({ broker: p2p.normBroker(broker), symbol: p2p.normSymbol(symbol), ...out });
});

// GET /api/p2p/status?broker=&symbol=
router.get('/status', (req, res) => {
  const { broker = '', symbol = '' } = req.query;
  if (!p2p.normSymbol(symbol)) {
    return res.status(400).json({ error: 'symbol is required' });
  }
  res.json({ broker: p2p.normBroker(broker), symbol: p2p.normSymbol(symbol), ...p2p.status({ broker, symbol }) });
});

// POST /api/p2p/catalog
// Body: { broker, extId, assets: [{ symbol, label, pay, type, otc }] }
// The broker's asset list as the extension sees it (updateAssets), so clients
// can show the same pair names + payouts and group them by asset type.
router.post('/catalog', (req, res) => {
  const out = p2p.ingestCatalog(req.body || {});
  if (!out.ok) return res.status(400).json(out);
  res.json(out);
});

// GET /api/p2p/catalog?broker=
router.get('/catalog', (req, res) => {
  const { broker = '' } = req.query;
  res.json({ broker: p2p.normBroker(broker), ...p2p.catalogFor({ broker }) });
});

// GET /api/p2p/pairs?broker=
// Symbols the relay currently holds tick/bar data for.
router.get('/pairs', (req, res) => {
  const { broker = '' } = req.query;
  res.json({ broker: p2p.normBroker(broker), ...p2p.pairsFor({ broker }) });
});

module.exports = router;
