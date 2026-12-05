import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import { passwordMatches, sessionCookie, hasVendorSession } from '../lib/vendor-auth.mjs';

const secret = 'test-session-secret-that-is-long-enough';
const env = {
  VENDOR_PASSWORD: 'test-vendor-password',
  VENDOR_SESSION_SECRET: secret,
  ASSETS: { fetch: async () => new Response('asset') },
};

function request(path, options = {}) {
  return new Request(`https://demo.example${path}`, options);
}

test('signed vendor sessions reject altered cookies', async () => {
  assert.equal(await passwordMatches('wrong', env.VENDOR_PASSWORD), false);
  assert.equal(await passwordMatches(env.VENDOR_PASSWORD, env.VENDOR_PASSWORD), true);
  const cookie = await sessionCookie(secret, true);
  assert.equal(await hasVendorSession(cookie, secret), true);
  assert.equal(await hasVendorSession(cookie.replace('okghumo_vendor=', 'okghumo_vendor=x'), secret), false);
});

test('public chat stays available while vendor state and actions require sign-in', async () => {
  const chat = await worker.fetch(request('/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'What rafting trips are available this Saturday?' }),
  }), env);
  assert.equal(chat.status, 200);
  const chatData = await chat.json();
  assert.ok(chatData.messages.length > 0);
  assert.match(chatData.sessionId, /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i);

  assert.equal((await worker.fetch(request('/api/state'), env)).status, 401);
  assert.equal((await worker.fetch(request('/api/reset', { method: 'POST' }), env)).status, 401);
  assert.equal((await worker.fetch(request('/vendor'), env)).status, 302);

  const login = await worker.fetch(request('/api/vendor/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: env.VENDOR_PASSWORD }),
  }), env);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await worker.fetch(request('/api/state', { headers: { cookie } }), env)).status, 200);
  assert.equal((await worker.fetch(request('/vendor', { headers: { cookie } }), env)).status, 200);
});
