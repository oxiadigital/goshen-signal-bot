/* Goshen Signal Bot - background service worker.
   Performs the Open Feed relay requests for the content-script panel, so they
   are not blocked by the broker page's Content-Security-Policy (which normally
   governs content-script fetch/XHR). Only http(s) URLs are allowed. */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.gsbP2pFetch !== 1 || typeof msg.url !== 'string') return;
  if (!/^https?:\/\//i.test(msg.url)) {
    sendResponse({ ok: false, status: 0, body: '' });
    return;
  }
  const opts = msg.opts && typeof msg.opts === 'object' ? msg.opts : { method: 'GET' };
  fetch(msg.url, opts)
    .then(r => r.text().then(body => sendResponse({ ok: r.ok, status: r.status, body })))
    .catch(e => sendResponse({ ok: false, status: 0, body: '', error: String(e) }));
  return true;                                        // keep the channel open for the async reply
});
