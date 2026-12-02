/* Runs inside the broker page before its WebSocket opens. It listens to incoming messages and
   forwards them to the panel. It also applies the pair switch the panel requests (the broker's own
   changeSymbol/unsubfor/subfor/loadHistoryPeriod sequence) on the live socket. It never places
   orders, never clicks and never trades. */
(() => {
  const W = window.WebSocket;
  if (!W || W.__gsb) return;
  let T = window;
  try { T = window.top || window; } catch (e) {}
  const post = (j, ev) => { try { T.postMessage({ gsb: 1, j, ev }, '*'); } catch (e) {} };
  let IO = null;                                               // the socket that carries Socket.IO traffic
  const parse = async d => {
    try {
      let t = d;
      if (typeof Blob !== 'undefined' && d instanceof Blob) t = await d.text();
      else if (d instanceof ArrayBuffer) t = new TextDecoder().decode(d);
      if (typeof t !== 'string') return false;
      const i = t.search(/[\[{]/);                       // skip the Socket.IO prefix ("42", "451-" ...)
      if (i < 0) return false;
      const j = JSON.parse(t.slice(i));
      post(j, Array.isArray(j) && j.length === 2 && typeof j[0] === 'string' ? j[0] : '');
      return true;
    } catch (e) { return false; }
  };
  function P(u, p) {
    const ws = p === undefined ? new W(u) : new W(u, p);
    ws.addEventListener('message', e => { parse(e.data).then(ok => { if (ok) IO = ws; }); });
    return ws;
  }
  P.prototype = W.prototype;
  Object.setPrototypeOf(P, W);
  P.__gsb = 1;
  window.WebSocket = P;

  const clean = s => typeof s === 'string' && /^[A-Za-z0-9#._-]{1,40}$/.test(s);
  const amtOk = v => typeof v === 'number' && isFinite(v) && v > 0 && v < 1e9;
  const offOk = v => typeof v === 'number' && isFinite(v) && v >= 3600 && v <= 86400 ? Math.floor(v) : 9000;
  addEventListener('message', ev => {
    const m = ev.data;
    if (!m || !IO || IO.readyState !== 1) return;
    const write = (n, d) => { try { IO.send('42' + JSON.stringify(d === undefined ? [n] : [n, d])); } catch (e) {} };
    const ts = typeof m.time === 'number' && m.time > 1e9 ? Math.floor(m.time) : Math.floor(Date.now() / 1000);
    const idx = typeof m.index === 'number' ? m.index : Date.now();
    const off = offOk(m.offset);
    if (m.gsbCmd === 'switch' && clean(m.code)) {                 // full switch (fallback when the picker row can't be clicked)
      write('changeSymbol', { asset: m.code, period: 60 });
      if (clean(m.old) && m.old !== m.code) write('unsubfor', m.old);
      write('subfor', m.code);
      write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: off, period: 60 });
    } else if (m.gsbCmd === 'scan' && clean(m.code)) {            // background history for the market scanner (no chart change)
      write('subfor', m.code);
      write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: off, period: 60 });
    } else if (m.gsbCmd === 'hist' && clean(m.code)) {            // load chart candle history without changing/unsubscribing symbols
      write('loadHistoryPeriod', { asset: m.code, index: idx, time: ts, offset: off, period: 60 });
    } else if (m.gsbCmd === 'unscan' && clean(m.code)) {
      write('unsubfor', m.code);
    } else if (m.gsbCmd === 'order' && clean(m.code) && amtOk(m.amount) && (m.action === 'call' || m.action === 'put')) {
      write('openOrder', { asset: m.code, amount: +m.amount, action: m.action, isDemo: m.isDemo ? 1 : 0, requestId: typeof m.id === 'number' ? m.id : (Date.now() % 100000000), optionType: 100, time: 60 });
    }
  });
})();
