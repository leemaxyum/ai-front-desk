import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { createAssistant } from '../lib/assistant.mjs';
import { createChatService } from '../lib/chat-service.mjs';
import { generateVibeLine, providerConfig } from '../lib/chat-provider.mjs';

function setup(env = {}, fetchImpl) {
  const store = createStore();
  const assistant = createAssistant(store);
  return { chat: createChatService({ store, assistant, env, fetchImpl }), session: assistant.newSession() };
}

test('no-key discovery remembers a vibe and leads to a real inventory choice', async () => {
  const { chat, session } = setup();
  assert.equal(chat.info().mode, 'demo');
  const answer = await chat.reply(session, 'Recommend a chill vibe under ₹1500 for my friends');
  assert.equal(answer.profile.vibe, 'chill');
  assert.equal(answer.profile.budget, 1500);
  assert.match(answer.messages.at(-1).text, /Family Float 9 km/);
  assert.match(answer.messages.at(-1).text, /₹/);
  assert.ok(answer.chips.includes('Try a different vibe'));
  const menu = await chat.reply(session, 'Try a different vibe');
  assert.ok(menu.chips.includes('Adrenaline vibe'));
});

test('Groq generates only the intro while prices and seats stay rule-driven', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ choices: [{ message: { content: 'That sounds like a day your squad will talk about.' } }] }), { status: 200 });
  };
  const env = { AI_PROVIDER: 'groq', GROQ_API_KEY: 'test-key', GROQ_MODEL: 'openai/gpt-oss-20b' };
  const { chat, session } = setup(env, fetchImpl);
  const answer = await chat.reply(session, 'Recommend an adrenaline vibe for a group of 6 people');
  assert.equal(answer.engine, 'groq');
  assert.equal(answer.profile.groupSize, 6);
  assert.match(answer.messages.at(-1).text, /That sounds like a day/);
  assert.match(answer.messages.at(-1).text, /seats open across the day/);
  assert.match(answer.chips[0], /for 6 people/);
  assert.equal(request.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(request.options.headers.authorization, 'Bearer test-key');
  assert.ok(!JSON.stringify(request.options.body).includes('test-key'));
});

test('Gemini payload is server-side and unsafe model claims fall back to curated text', async () => {
  const env = { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-gemini-key', GEMINI_MODEL: 'gemini-3.5-flash-lite' };
  assert.equal(providerConfig(env).provider, 'gemini');
  let options;
  const result = await generateVibeLine({ env, vibe: 'sky', activity: { short: 'Paragliding' }, fetchImpl: async (_url, input) => {
    options = input;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Guaranteed safe and only ₹1 today!' }] } }] }), { status: 200 });
  } });
  assert.equal(result, null);
  assert.equal(options.headers['x-goog-api-key'], 'test-gemini-key');
  assert.ok(!JSON.stringify(options.body).includes('test-gemini-key'));
});

test('Gemini can write a personalized intro without owning the inventory facts', async () => {
  const env = { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'test-gemini-key' };
  const { chat, session } = setup(env, async (url) => {
    assert.match(url, /:generateContent$/);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'The calmer river route sounds like your kind of day.' }] } }] }), { status: 200 });
  });
  const answer = await chat.reply(session, 'Recommend a chill vibe for my first trip');
  assert.equal(answer.engine, 'gemini');
  assert.match(answer.messages.at(-1).text, /The calmer river route/);
  assert.match(answer.messages.at(-1).text, /Family Float 9 km/);
});

test('open-ended trip ideas respect a no-heights preference and redact contact details', async () => {
  let body;
  const env = { GROQ_API_KEY: 'test-key' };
  const { chat, session } = setup(env, async (_url, options) => {
    body = options.body;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'A riverside adventure fits the grounded energy you described.' } }] }), { status: 200 });
  });
  const answer = await chat.reply(session, 'Looking for something fun but I hate heights. Call me at 9876543210');
  assert.equal(answer.profile.avoidHeights, true);
  assert.equal(answer.engine, 'groq');
  assert.match(answer.messages.at(-1).text, /Rafting/);
  assert.ok(!body.includes('9876543210'));
  assert.ok(body.includes('[contact removed]'));
});

test('safety questions use the verified rules and never call a model', async () => {
  const { chat, session } = setup({ AI_PROVIDER: 'groq', GROQ_API_KEY: 'test-key' }, () => { throw new Error('model called'); });
  const answer = await chat.reply(session, 'My son is 10 — can he do the bungee?');
  assert.equal(answer.engine, 'rules');
  assert.match(answer.messages.at(-1).text, /minimum is 12/);
});
