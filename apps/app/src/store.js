import { useSyncExternalStore } from 'react';

const PAIRS = [
  'EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD',
  'EUR/GBP', 'EUR/JPY', 'GBP/JPY', 'AUD/NZD', 'AUD/JPY',
  'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT', 'ADAUSDT', 'DOGEUSDT', 'LTCUSDT',
];

const BROKERS = {
  'Pocket Option': 92,
  Quotex: 85,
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

const initialState = {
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
  useP2p: true,
  jr: [],
  feed: [],
  LV: null,
  loaded: false,
};

const listeners = new Set();
let state = { ...initialState };

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const getSnapshot = () => state;
const getServerSnapshot = () => state;
const get = () => state;
const set = (patch) => {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
};

const actions = {
  t: (k) => LANG.en[k] || k,
  load: async () => set({ loaded: true }),
  save: (patch) => set(patch),
  update: (patch) => set(patch),
  setPair: (pair) => set({ pair }),
  setTf: (tf) => set({ tf }),
  setPay: (pay) => set({ pay: Math.min(99, Math.max(50, Number(pay) || 92)) }),
  setGale: (gale) => set({ gale: Math.max(0, Number(gale) || 0) }),
  setLead: (lead) => set({ lead: Math.max(0, Number(lead) || 0) }),
  setStake: (stake) => set({ stake: Math.max(0, Number(stake) || 0) }),
  setMult: (mult) => set({ mult: Math.max(1, Number(mult) || 1) }),
  setAuto: (auto) => set({ auto: Boolean(auto) }),
  setKz: (kz) => set({ kz: Boolean(kz) }),
  setSkp: (skp) => set({ skp: Boolean(skp) }),
  setInd: (ind) => set({ ind: Boolean(ind) }),
  setUseP2p: (useP2p) => set({ useP2p: Boolean(useP2p) }),
  setMinq: (minq) => set({ minq }),
  setTz: (tz) => set({ tz }),
  setSrc: (src) => set({ src }),
  setOenv: (oenv) => set({ oenv }),
  setBroker: (broker) => set({ broker, pay: BROKERS[broker] ?? 92 }),
  setLang: (lang) => set({ lang }),
  addJournal: (entry) => set({ jr: [entry, ...get().jr].slice(-100) }),
  clearJournal: () => set({ jr: [] }),
  setLV: (LV) => set({ LV }),
  addFeed: (item) => set({ feed: [item, ...get().feed].slice(-10) }),
};

state = { ...state, ...actions };

export function useStore() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export { PAIRS, BROKERS, TF, TH, LANG };
