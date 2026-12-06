// Workers entrypoint for the hosted demo. Mirrors server.mjs, but takes a
// Request and returns a Response so the same prototype runs on Freebuff Sites.
// State is in memory per isolate: this is a demo, not a production desk.
import { createStore, todayISO, dayLabel } from './lib/store.mjs';
import { createChatService } from './lib/chat-service.mjs';
import { createCallbot } from './lib/callbot.mjs';
import { testProviderConnection } from './lib/chat-provider.mjs';
import { effectiveEnv, settingsStatus, updateSettings } from './lib/ai-settings.mjs';
import { passwordMatches, sessionCookie, hasVendorSession, clearSessionCookie } from './lib/vendor-auth.mjs';

// Built on the first request: module scope in a Workers isolate runs before
// its clock is usable, so creating the desk there froze the calendar at 1970.
let store = null;
let callbot = null;
const chatSessions = new Map();
let callbotEnv = {};
const loginAttempts = new Map();
let temporaryAiSettings = {};

async function aiSettingsFor(env) {
  if (env.DEMO_MODE) return {};
  return env.AI_SETTINGS ? JSON.parse(await env.AI_SETTINGS.get('workspace-ai') || '{}') : temporaryAiSettings;
}

function desk() {
  if (!store) {
    store = createStore();
    callbot = createCallbot({ store, chatService: () => createChatService({ store, sessions: chatSessions, env: callbotEnv }) });
  }
  return store;
}

function state(dateISO) {
  const today = todayISO();
  const date = store.days.includes(dateISO) ? dateISO : today;
  return {
    operator: store.operator,
    today: store.today,
    date,
    days: store.days,
    saturday: store.saturday,
    activities: store.activities.map((a) => ({
      id: a.id,
      name: a.name,
      short: a.short,
      price: a.price,
      weekendSurcharge: a.weekendSurcharge,
      minAge: a.minAge,
      maxAge: a.maxAge,
      maxWeight: a.maxWeight,
      rules: a.rules,
      capacity: a.capacity,
      duration: a.duration,
      slots: store.slotsFor(a.id, date).map((s) => ({
        id: s.id,
        time: s.time,
        capacity: s.capacity,
        taken: s.taken,
        left: store.seatsLeft(s),
        status: s.status,
      })),
    })),
    stats: store.stats(today),
    enquiries: [...store.enquiries]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 14)
      .map((e) => ({ ...e, activityName: e.activityId ? store.activity(e.activityId)?.short : null })),
    unanswered: [...store.unanswered].reverse(),
    faqs: store.faqs.map((f) => ({ id: f.id, q: f.q, a: f.a, approvedBy: f.approvedBy })),
    customers: store.customers.map((c) => ({
      ...c,
      memoryLabel: c.memory?.activityId ? store.activity(c.memory.activityId)?.short : null,
      memoryDay: c.memory?.date ? dayLabel(c.memory.date) : null,
    })),
    followUps: store.followUps
      .filter((f) => !f.done)
      .map((f) => ({
        ...f,
        fromTime: store.slot(f.fromSlotId)?.time || '',
        toTime: store.slot(f.toSlotId)?.time || '',
        toDate: store.slot(f.toSlotId)?.date || '',
      })),
    outbox: store.outbox.slice(-6).reverse(),
  };
}

function json(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

async function readBody(request) {
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    try {
      desk();
      if (path === '/api/vendor/login' && method === 'POST') {
        if (!env.VENDOR_PASSWORD || !env.VENDOR_SESSION_SECRET) return json({ error: 'Vendor sign-in is not configured' }, 503);
        const key = request.headers.get('cf-connecting-ip') || 'visitor';
        const attempt = loginAttempts.get(key) || { count: 0, until: 0 };
        if (attempt.until > Date.now()) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
        const body = await readBody(request);
        if (!await passwordMatches(body.password, env.VENDOR_PASSWORD)) {
          attempt.count += 1;
          if (attempt.count >= 5) { attempt.count = 0; attempt.until = Date.now() + 15 * 60 * 1000; }
          loginAttempts.set(key, attempt);
          return json({ error: 'Incorrect password' }, 401);
        }
        loginAttempts.delete(key);
        return json({ ok: true }, 200, { 'set-cookie': await sessionCookie(env.VENDOR_SESSION_SECRET, true) });
      }

      // The static Pages demo runs this worker in the browser, where scripts
      // cannot send a Cookie header, so the same signed session may also
      // arrive as x-vendor-session. The signature check is identical.
      const headerToken = request.headers.get('x-vendor-session');
      const vendor =
        (await hasVendorSession(request.headers.get('cookie'), env.VENDOR_SESSION_SECRET)) ||
        (headerToken
          ? await hasVendorSession(`okghumo_vendor=${headerToken}`, env.VENDOR_SESSION_SECRET)
          : false);
      const callbotPath = path.startsWith('/api/callbot/');
      const bridgeToken = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
      const bridge = callbotPath && !env.DEMO_MODE && env.CALLBOT_BRIDGE_TOKEN && await passwordMatches(bridgeToken, env.CALLBOT_BRIDGE_TOKEN);
      if (path === '/api/vendor/logout' && method === 'POST') return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(true) });
      if (path === '/vendor' || path === '/vendor.html') {
        if (!vendor) return Response.redirect(new URL('/vendor-login', url), 302);
        return env.ASSETS.fetch(new Request(new URL('/vendor', url), request));
      }
      if (path === '/vendor-login' || path === '/vendor-login.html') {
        if (vendor) return Response.redirect(new URL('/vendor', url), 302);
        return env.ASSETS.fetch(new Request(new URL('/vendor-login', url), request));
      }
      if (path.startsWith('/api/') && !['/api/chat', '/api/chat/meta'].includes(path) && !vendor && !bridge) return json({ error: 'Vendor sign-in required' }, 401);
      if (callbotPath && method === 'POST') {
        const origin = request.headers.get('origin');
        if (origin && new URL(origin).origin !== url.origin) return json({ error: 'Invalid request origin' }, 403);
        callbotEnv = effectiveEnv(env.DEMO_MODE ? {} : env, await aiSettingsFor(env));
        const body = await readBody(request);
        const result = path === '/api/callbot/start' ? await callbot.start(body)
          : path === '/api/callbot/turn' ? await callbot.turn(body)
          : path === '/api/callbot/end' ? callbot.end(body)
          : { error: 'Not found', status: 404 };
        return json(result, result.status || 200);
      }
      if (path === '/api/callbot/calls' && method === 'GET') return vendor ? json(callbot.list()) : json({ error: 'Vendor sign-in required' }, 403);
      if (path === '/api/vendor/ai-settings' && method === 'GET') {
        return json(settingsStatus(env.DEMO_MODE ? {} : env, await aiSettingsFor(env), env.DEMO_MODE ? 'demo' : env.AI_SETTINGS ? 'kv' : 'temporary'));
      }
      if (path === '/api/vendor/ai-settings' && method === 'POST') {
        if (env.DEMO_MODE) return json({ error: 'API keys can only be saved in the private app.' }, 403);
        const origin = request.headers.get('origin');
        if (origin && new URL(origin).origin !== url.origin) return json({ error: 'Invalid request origin' }, 403);
        let next;
        try { next = updateSettings(await aiSettingsFor(env), await readBody(request)); }
        catch (error) { return json({ error: error.message }, 400); }
        if (env.AI_SETTINGS) await env.AI_SETTINGS.put('workspace-ai', JSON.stringify(next));
        else temporaryAiSettings = next;
        return json(settingsStatus(env, next, env.AI_SETTINGS ? 'kv' : 'temporary'));
      }
      if (path === '/api/vendor/ai-settings/test' && method === 'POST') {
        if (env.DEMO_MODE) return json({ error: 'Provider testing is unavailable in the public demo.' }, 403);
        const origin = request.headers.get('origin');
        if (origin && new URL(origin).origin !== url.origin) return json({ error: 'Invalid request origin' }, 403);
        return json(await testProviderConnection({ env: effectiveEnv(env, await aiSettingsFor(env)) }));
      }
      if (path === '/api/chat/meta' && method === 'GET') {
        const config = createChatService({ store, env: effectiveEnv(env, await aiSettingsFor(env)) }).info();
        return json(env.DEMO_MODE ? { mode: 'offline', model: null } : config);
      }
      if (path === '/api/state' && method === 'GET') {
        return json(state(url.searchParams.get('date')));
      }

      if (path === '/api/chat' && method === 'POST') {
        const body = await readBody(request);
        if (env.DEMO_MODE) return json({ error: 'AI chat requires a provider key in the private server.' }, 503);
        const service = createChatService({ store, sessions: chatSessions, env: effectiveEnv(env, await aiSettingsFor(env)) });
        let session = body.sessionId ? service.getSession(body.sessionId) : null;
        if (!session) session = service.newSession();
        if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > 500) return json({ error: 'Message must be 1–500 characters' }, 400);
        try {
          return json(await service.reply(session, body.message));
        } catch (error) {
          const status = /provider is not configured/i.test(error.message) ? 503 : 502;
          return json({ error: error.message }, status);
        }
      }

      if (path === '/api/slot/cancel' && method === 'POST') {
        const body = await readBody(request);
        const result = store.cancelSlot(body.slotId);
        return json({ ok: result.ok, state: state(body.date) });
      }

      if (path === '/api/slot/restore' && method === 'POST') {
        const body = await readBody(request);
        store.restoreSlot(body.slotId);
        return json({ ok: true, state: state(body.date) });
      }

      if (path === '/api/slot/move' && method === 'POST') {
        const body = await readBody(request);
        const result = store.moveAfterCancellation(body.fromSlotId);
        return json({ ok: result.ok, moved: result.moved?.length || 0, state: state(body.date) });
      }

      if (path === '/api/questions/answer' && method === 'POST') {
        const body = await readBody(request);
        if (!body.answer || !body.answer.trim()) return json({ error: 'Answer required' }, 400);
        const result = store.answerQuestion(body.id, body.answer.trim());
        return json({ ok: result.ok, state: state(body.date) });
      }

      if (path === '/api/enquiry/followup' && method === 'POST') {
        const body = await readBody(request);
        store.markFollowedUp(body.id);
        return json({ ok: true, state: state(body.date) });
      }

      if (path === '/api/enquiry/takeover' && method === 'POST') {
        const body = await readBody(request);
        store.takeOver(body.id);
        return json({ ok: true, state: state(body.date) });
      }

      if (path === '/api/reset' && method === 'POST') {
        store = createStore();
        chatSessions.clear();
        callbot = createCallbot({ store, chatService: () => createChatService({ store, sessions: chatSessions, env: callbotEnv }) });
        return json({ ok: true, state: state(todayISO()) });
      }

      if (path.startsWith('/api/')) return json({ error: 'Not found' }, 404);

      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: 'Server error' }, 500);
    }
  },
};
