import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import { passwordMatches, sessionCookie, hasVendorSession } from '../lib/vendor-auth.mjs';

const secret = 'test-session-secret-that-is-long-enough';
const env = {
  AI_PROVIDER: 'groq', GROQ_API_KEY: 'test-key',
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

test('public chat requires configured AI and vendor operations remain private', async () => {
  const chat = await worker.fetch(request('/api/chat', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'What rafting trips are available this Saturday?' }),
  }), { ...env, DEMO_MODE: true });
  assert.equal(chat.status, 503);
  assert.match((await chat.json()).error, /provider key/i);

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

test('vendor can save a provider key without exposing it to customer or settings reads', async () => {
  let stored = null;
  const configuredEnv = {
    ...env,
    AI_SETTINGS: {
      get: async () => stored,
      put: async (_key, value) => { stored = value; },
    },
  };
  const cookie = (await sessionCookie(secret, true)).split(';')[0];
  const path = '/api/vendor/ai-settings';
  const body = JSON.stringify({ provider: 'groq', apiKey: 'gsk_test_secret', model: 'openai/gpt-oss-20b' });
  assert.equal((await worker.fetch(request(path, { method: 'POST', body }), configuredEnv)).status, 401);
  assert.equal((await worker.fetch(request(`${path}/test`, { method: 'POST' }), configuredEnv)).status, 401);
  assert.equal((await worker.fetch(request(path, { method: 'POST', headers: { cookie, origin: 'https://evil.example' }, body }), configuredEnv)).status, 403);
  const saved = await worker.fetch(request(path, { method: 'POST', headers: { cookie, origin: 'https://demo.example' }, body }), configuredEnv);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).configured, true);
  const settings = await worker.fetch(request(path, { headers: { cookie } }), configuredEnv);
  const responseText = await settings.text();
  assert.doesNotMatch(responseText, /gsk_test_secret/);
  assert.equal(JSON.parse(responseText).storage, 'kv');
  const publicMeta = await (await worker.fetch(request('/api/chat/meta'), configuredEnv)).json();
  assert.equal(publicMeta.mode, 'groq');
  assert.doesNotMatch(JSON.stringify(publicMeta), /gsk_test_secret/);
  const cleared = await worker.fetch(request(path, { method: 'POST', headers: { cookie }, body: JSON.stringify({ provider: 'offline' }) }), configuredEnv);
  assert.equal((await cleared.json()).provider, 'offline');
  assert.equal((await (await worker.fetch(request('/api/chat/meta'), configuredEnv)).json()).mode, 'offline');
});

test('browser demo refuses API keys even for a signed demo vendor', async () => {
  const demoEnv = { ...env, DEMO_MODE: true, GEMINI_API_KEY: 'must-not-be-used' };
  const cookie = (await sessionCookie(secret, true)).split(';')[0];
  const settings = await (await worker.fetch(request('/api/vendor/ai-settings', { headers: { cookie } }), demoEnv)).json();
  assert.equal(settings.storage, 'demo');
  assert.equal(settings.configured, false);
  const save = await worker.fetch(request('/api/vendor/ai-settings', {
    method: 'POST', headers: { cookie }, body: JSON.stringify({ provider: 'gemini', apiKey: 'test-key' }),
  }), demoEnv);
  assert.equal(save.status, 403);
  const meta = await (await worker.fetch(request('/api/chat/meta'), demoEnv)).json();
  assert.equal(meta.mode, 'offline');
});

test('callbot bridge requires its token and vendor-only call history stays private', async () => {
  const bridgeEnv = { ...env, CALLBOT_BRIDGE_TOKEN: 'long-test-bridge-token' };
  const body = JSON.stringify({ caller: '+919876543210' });
  assert.equal((await worker.fetch(request('/api/callbot/start', { method: 'POST', body }), bridgeEnv)).status, 401);
  const headers = { authorization: 'Bearer long-test-bridge-token' };
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).messages.at(-1).content;
    const opening = JSON.stringify(options.body).includes('opening of a phone conversation');
    return new Response(JSON.stringify({ choices: [{ message: { content: /price/i.test(prompt) ? 'Rafting currently costs ₹1,499 per seat.' : opening ? 'Hey there! What can I help with for your Rishikesh adventure?' : 'How can I help with your Rishikesh trip?' } }] }), { status: 200 });
  };
  let start;
  let turn;
  try {
    start = await worker.fetch(request('/api/callbot/start', { method: 'POST', headers, body }), bridgeEnv);
    assert.equal(start.status, 200);
    const call = (await start.json()).call;
    assert.equal(call.caller, 'Caller ••••3210');
    turn = await worker.fetch(request('/api/callbot/turn', { method: 'POST', headers, body: JSON.stringify({ callId: call.id, text: 'How much is rafting?' }) }), bridgeEnv);
  } finally { globalThis.fetch = savedFetch; }
  assert.equal((await turn.json()).action, 'speak');
  assert.equal((await worker.fetch(request('/api/callbot/calls', { headers }), bridgeEnv)).status, 403);
  const demoEnv = { ...bridgeEnv, DEMO_MODE: true };
  assert.equal((await worker.fetch(request('/api/callbot/start', { method: 'POST', headers, body }), demoEnv)).status, 401);
});
