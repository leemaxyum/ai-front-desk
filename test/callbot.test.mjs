import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../lib/store.mjs';
import { createAssistant } from '../lib/assistant.mjs';
import { createChatService } from '../lib/chat-service.mjs';
import { createCallbot } from '../lib/callbot.mjs';

function setup() {
  let time = 1_000_000;
  const store = createStore();
  const assistant = createAssistant(store);
  const chatService = () => createChatService({ store, assistant });
  const bot = createCallbot({ store, assistant, chatService, now: () => time, id: () => `call-${Math.random()}` });
  return { bot, store, advance: (ms) => { time += ms; } };
}

test('callbot answers from desk rules and transfers a human request', async () => {
  const { bot, store } = setup();
  const start = bot.start({ caller: '+919876543210' });
  assert.equal(start.action, 'speak');
  const answer = await bot.turn({ callId: start.call.id, text: 'What is the rafting price?' });
  assert.equal(answer.action, 'speak');
  assert.match(answer.say, /₹|price/i);
  assert.equal(answer.call.caller, 'Caller ••••3210');
  const transfer = await bot.turn({ callId: start.call.id, text: 'I want to talk to a person' });
  assert.equal(transfer.action, 'transfer');
  assert.equal(transfer.call.status, 'handoff');
  assert.ok(store.enquiries.some((enquiry) => enquiry.reason === 'Call transfer requested'));
  assert.equal((await bot.turn({ callId: start.call.id, text: 'Hello' })).status, 409);
});

test('callbot caps duration, turns, repeat calls, and active capacity', async () => {
  const { bot, advance } = setup();
  const first = bot.start({ caller: 'one' });
  advance(180_000);
  const limited = await bot.turn({ callId: first.call.id, text: 'Hello' });
  assert.equal(limited.action, 'hangup');
  assert.equal(limited.reason, 'limit');
  bot.start({ caller: 'one' });
  bot.start({ caller: 'one' });
  assert.equal(bot.start({ caller: 'one' }).reason, 'repeat_limit');
  for (let n = 0; n < 3; n++) bot.start({ caller: `caller-${n}` });
  assert.equal(bot.start({ caller: 'overflow' }).reason, 'capacity');
  advance(3_600_001);
  assert.equal(bot.start({ caller: 'one' }).accepted, true);
});
