// Static demo build: the same rules engine runs inside this tab, so the demo
// needs no server. Every /api/* call the UI makes is answered locally.
//
// The vendor password here only hides the demo workspace; it is not real access
// control. The private app server keeps the real password in the environment.
import server from './worker.mjs';
import { sessionCookie } from './lib/vendor-auth.mjs';

const nativeFetch = window.fetch.bind(window);
const emptyAssets = { fetch: () => new Response('Not found', { status: 404 }) };

const PASSWORD = 'okghumo-demo';
const SECRET = 'okghumo-pages-demo-session';
const SESSION_KEY = 'okghumo-demo-vendor';
const env = { ASSETS: emptyAssets, VENDOR_PASSWORD: PASSWORD, VENDOR_SESSION_SECRET: SECRET, DEMO_MODE: true };

window.fetch = async (input, init) => {
  const raw = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  const url = new URL(raw, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) {
    return nativeFetch(input, init);
  }

  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  const saved = sessionStorage.getItem(SESSION_KEY);
  if (saved) headers.set('x-vendor-session', saved);

  const request = new Request(url.href, {
    method: init?.method || (input instanceof Request ? input.method : 'GET'),
    headers,
    body: init?.body,
  });

  const response = await server.fetch(request, env);

  if (url.pathname === '/api/vendor/login' && response.ok) {
    const cookie = await sessionCookie(SECRET);
    sessionStorage.setItem(SESSION_KEY, cookie.split(';')[0].split('=')[1]);
  }
  if (url.pathname === '/api/vendor/logout') {
    sessionStorage.removeItem(SESSION_KEY);
  }
  return response;
};
