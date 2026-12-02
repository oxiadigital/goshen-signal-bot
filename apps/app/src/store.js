/* Pure React Native store — no zustand, no async-storage (state resets on reload).
   Add @react-native-async-storage/async-storage later if persistence is needed. */

const PAIRS = [
  'EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD',
  'EUR/GBP','EUR/JPY','GBP/JPY','AUD/NZD','AUD/JPY',
  'BTCUSDT','ETHUSDT','BNBUSDT','XRPUSDT','SOLUSDT','ADAUSDT','DOGEUSDT','LTCUSDT',
];

const BROKERS = {
  'Pocket Option': 92,
  'Quotex': 85,
  'IQ Option': 85,
  Other: 80,
};

const TF = {
  '1min': { b: '1min', m: 1, s: 1 },
  '2min': { b: '1min', m: 2, s: 2 },
  '3min': { b: '1min', m: 3, s: 3 },
  '5min': { b: '5min', m: 1, s: 5 },
  '15min': { b: '15min', m: 1, s: 15 },
};

const TH = { low: 3, medium: 4, high: 5.6 };

const LANG = {
  en: {
    ind: 'Add SMA 7/20/50 + Stochastic to the score',
    closed: 'Forex market is closed (weekend). Signals are not valid and are not counted. Use Binance for 24/7 crypto.',
    one: 'Warning: your recent signals all point the same way.',
    ewr: 'Entry win rate (no gale)',
    nog: 'Net result without gale',
    gnote: 'G1 / G2 = first entry lost and a gale recovered it.',
    busy: 'A previous signal is still running (gale cycle).',
    ns: 'Next scan in',
    fd: 'Scan history',
    sg: 'Skip new signals while a gale cycle runs',
    ld: 'Entry candle',
    lead1: 'Next candle',
    lead2: '2nd next candle',
    lead3: '3rd next candle',
    dly: 'Entry moved to a later candle (data delay).',
    pv: 'Preview',
    prev: 'Preview: candle still forming.',
    fin: 'final check before entry',
    now: 'now',
    late: 'Data is behind: entry candle already opened. Scan again.',
    cd: 'Next candle opens in',
    ent: 'Enter',
    exp: 'Signal expired: wait for the next scan',
    dem: 'Demo source: simulated data, not real prices.',
    nr: 'Net result (stake units)',
    gl: 'Gale plan',
    lv: 'Gale levels',
    off: 'Off',
    g1: '1st gale',
    g2: '2nd gale',
    sk: 'Stake',
    mu: 'Multiplier',
    tz: 'Time zone',
    ds: 'Data source',
    gw: 'Gale multiplies your stake after each loss.',
    en0: 'Entry',
    rk: 'Total risk',
    nScan: 'Scan',
    nMkt: 'Market',
    nJr: 'Journal',
    nSet: 'Settings',
    scan: 'Scan now',
    all: 'Scan the whole market',
    stop: 'Stop',
    auto: 'Auto-scan at each candle close',
    kz: 'Only kill zones (London / New York AM)',
    minq: 'Minimum quality',
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    bt: 'Backtest this pair',
    save: 'Save',
    asset: 'Asset',
    tf: 'Timeframe',
    pay: 'Payout',
    pat: 'Patterns found',
    agr: 'Agreement',
    be: 'Break-even win rate',
    buy: 'BUY',
    sell: 'SELL',
    none: 'NO SIGNAL',
    out: 'Out of kill zone: signal omitted.',
    sigs: 'signals',
    wr: 'Win rate',
    nosig: 'No signals in this period.',
    jr: 'Journal',
    clr: 'Clear journal',
    disc: 'Educational tool, not financial advice.',
  },
};

let state = {
  lang: 'en',
  broker: 'Pocket Option',
  pay: 92,
  pair: 'EUR/USD',
  tf: '1min',
  minq: 'medium',
  keys: {},
  src: 'demo',
  oenv: 'practice',
  tz: 'auto',
  gale: 2,
  lead: 2,
  skp: true,
  ind: true,
  stake: 1,
  mult: 2.2,
  kz: false,
  auto: false,
  jr: [],
  feed: [],
  LV: null,
};

const listeners = new Set();

export const useStore = (selector) => {
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    const unsub = () => {
      listeners.add(force);
      return () => listeners.delete(force);
    };
    const force = () => setTick((n) => n + 1);
    listeners.add(force);
    return () => listeners.delete(force);
  }, []);
  return selector(state);
};

// Expose imperative API for components that need it (mounted via a provider in App.js)
// We keep a module-level mutable store and a setListeners.
export const storeApi = {
  get state() { return state; },
  set(key, val) { state[key] = val; listeners.forEach((fn) => fn()); },
  update(patch) { Object.assign(state, patch); listeners.forEach((fn) => fn()); },
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  t(k) { return LANG.en[k] || k; },
  PAIRS, BROKERS, TF, TH, LANG,
};

export { PAIRS, BROKERS, TF, TH, LANG };

// React import is needed for useState/useEffect above; re-export for convenience.
import React from 'react';
