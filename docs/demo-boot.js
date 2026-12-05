// Static demo build: the same rules engine runs inside this tab, so the demo
// needs no server. Every /api/* call the UI makes is answered locally.
import server from './worker.mjs';

const nativeFetch = window.fetch.bind(window);
const emptyAssets = { fetch: () => new Response('Not found', { status: 404 }) };

window.fetch = (input, init) => {
  const raw = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  const url = new URL(raw, location.href);
  if (url.origin === location.origin && url.pathname.startsWith('/api/')) {
    return server.fetch(new Request(url.href, init), { ASSETS: emptyAssets });
  }
  return nativeFetch(input, init);
};
