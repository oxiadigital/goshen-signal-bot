require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const { validationResult } = require('express-validator');

const signalsRoutes = require('./routes/signals');
const candlesRoutes = require('./routes/candles');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(morgan('dev'));
app.use(express.json({ limit: '1mb' }));

// Health
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'goshen-server', time: new Date().toISOString() });
});

// Mount routes
app.use('/api/signals', signalsRoutes);
app.use('/api/candles', candlesRoutes);

// Validation error middleware
app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

// 404
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT, () => {
  console.log(`Goshen server listening on http://localhost:${PORT}`);
});

module.exports = app;
