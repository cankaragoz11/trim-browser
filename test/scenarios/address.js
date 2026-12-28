'use strict';
// Addresses typed without a scheme: "host.tld:port" opens that host and port over HTTPS (the
// host is not taken for a scheme), local addresses open over HTTP, real schemes stay as typed.
const http = require('http');
const assert = (c, m) => { if (!c) throw new Error(`assert: ${m}`); };

module.exports = async ({ api, wait, waitFor, log, run }) => {
  const tabs = api.tabs;
  const url = () => tabs.active.view.webContents.getURL();

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Port</title><h1>Port</h1>');
  });
  let tls = 0;
  server.on('clientError', (_e, socket) => { tls++; socket.destroy(); }); // a TLS hello is not HTTP
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  try {
    // 1. local addresses with a port, and a full address
    for (const [input, want] of [
      [`127.0.0.1:${port}/a`, `http://127.0.0.1:${port}/a`],
      [`http://full.trim.test:${port}/b`, `http://full.trim.test:${port}/b`],
    ]) {
      run('navigate', { input });
      await waitFor(() => url() === want, `${input} opened`, 10000);
    }
    assert(tls === 0, 'no TLS so far');

    // 2. host.tld:port goes to that port over HTTPS. The server only speaks HTTP, so the
    // connection reaches it and the error page names the https:// address.
    const input = `typed.trim.test:${port}/c?d=1`;
    run('navigate', { input });
    await wait(1500);
    log(input, '->', tabs.active.displayUrl, '|', url());
    assert(tls > 0, 'the typed host and port were contacted over HTTPS');
    assert(tabs.active.displayUrl === `https://${input}`, `address bar (${tabs.active.displayUrl})`);

    // 3. the same in a new tab
    tls = 0;
    run('new-tab', { url: input });
    await waitFor(() => tls > 0, 'new tab contacted the typed host and port', 10000);

    // 4. a scheme without "//" is still a scheme
    run('navigate', { input: 'about:blank' });
    await waitFor(() => url() === 'about:blank', 'about:blank opened', 10000);
  } finally {
    server.close();
  }
};
