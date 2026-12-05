require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const signalsRoutes = require('./routes/signals');
const candlesRoutes = require('./routes/candles');
const p2pRoutes = require('./routes/p2p');
const db = require('./lib/db');
const p2p = require('./lib/p2p');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(morgan('dev'));
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'goshen-server', persistent: p2p.persistent(), time: new Date().toISOString() });
});

app.use('/api/signals', signalsRoutes);
app.use('/api/candles', candlesRoutes);
app.use('/api/p2p', p2pRoutes);

app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`OPEN FEED is running on port ${PORT}`);
  if (db.configured()) {
    const ok = await db.init();
    if (ok) await p2p.hydrate();
  } else {
    console.log('No DATABASE_URL set: Open Feed uses the in-memory store (12h history, lost on restart).');
  }
});

module.exports = app;
