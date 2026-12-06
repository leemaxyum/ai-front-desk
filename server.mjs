import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createStore, todayISO, dayLabel } from './lib/store.mjs';
import { createChatService } from './lib/chat-service.mjs';
import { createCallbot } from './lib/callbot.mjs';
import { testProviderConnection } from './lib/chat-provider.mjs';
import { effectiveEnv, settingsStatus, updateSettings } from './lib/ai-settings.mjs';
import { localAiSettings } from './lib/local-ai-settings.mjs';
import { loadEnv } from './lib/load-env.mjs';
import { passwordMatches, sessionCookie, hasVendorSession, clearSessionCookie } from './lib/vendor-auth.mjs';

await loadEnv();
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 4321;
const HOST = '127.0.0.1';
const VENDOR_PASSWORD = process.env.VENDOR_PASSWORD || randomBytes(12).toString('base64url');
const SESSION_SECRET = process.env.VENDOR_SESSION_SECRET || randomBytes(32).toString('base64url');
const COOKIE_SECURE = process.env.NODE_ENV === 'production';
const loginAttempts = new Map();

if (!process.env.VENDOR_PASSWORD) console.log(`Demo vendor password: ${VENDOR_PASSWORD}`);

let store = createStore();
const chatSessions = new Map();
const aiSettingsFile = localAiSettings(ROOT);
let aiSettings = await aiSettingsFile.read();
const chatService = () => createChatService({ store, sessions: chatSessions, env: effectiveEnv(process.env, aiSettings) });
let callbot = createCallbot({ store, chatService });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

function send(res, code, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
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

async function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? '/index.html' : urlPath;
  const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(PUBLIC, safe);
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/vendor/login' && req.method === 'POST') {
      const key = req.socket.remoteAddress || 'local';
      const attempt = loginAttempts.get(key) || { count: 0, until: 0 };
      if (attempt.until > Date.now()) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
      const body = await readBody(req);
      if (!await passwordMatches(body.password, VENDOR_PASSWORD)) {
        attempt.count += 1;
        if (attempt.count >= 5) { attempt.count = 0; attempt.until = Date.now() + 15 * 60 * 1000; }
        loginAttempts.set(key, attempt);
        return send(res, 401, { error: 'Incorrect password' });
      }
      loginAttempts.delete(key);
      return send(res, 200, { ok: true }, { 'set-cookie': await sessionCookie(SESSION_SECRET, COOKIE_SECURE) });
    }

    const vendor = await hasVendorSession(req.headers.cookie, SESSION_SECRET);
    const callbotPath = url.pathname.startsWith('/api/callbot/');
    const bridgeToken = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const bridge = callbotPath && process.env.CALLBOT_BRIDGE_TOKEN && await passwordMatches(bridgeToken, process.env.CALLBOT_BRIDGE_TOKEN);
    if (url.pathname === '/api/vendor/logout' && req.method === 'POST') {
      return send(res, 200, { ok: true }, { 'set-cookie': clearSessionCookie(COOKIE_SECURE) });
    }
    if (url.pathname === '/vendor' || url.pathname === '/vendor.html') {
      if (!vendor) {
        res.writeHead(302, { location: '/vendor-login', 'cache-control': 'no-store' }).end();
        return;
      }
      return serveStatic(res, '/vendor.html');
    }
    if (url.pathname === '/vendor-login' || url.pathname === '/vendor-login.html') {
      if (vendor) { res.writeHead(302, { location: '/vendor' }).end(); return; }
      return serveStatic(res, '/vendor-login.html');
    }
    if (url.pathname.startsWith('/api/') && !['/api/chat', '/api/chat/meta'].includes(url.pathname) && !vendor && !bridge) {
      return send(res, 401, { error: 'Vendor sign-in required' });
    }
    if (callbotPath && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).origin !== url.origin) return send(res, 403, { error: 'Invalid request origin' });
      const body = await readBody(req);
      const result = url.pathname === '/api/callbot/start' ? await callbot.start(body)
        : url.pathname === '/api/callbot/turn' ? await callbot.turn(body)
        : url.pathname === '/api/callbot/end' ? callbot.end(body)
        : { error: 'Not found', status: 404 };
      return send(res, result.status || 200, result);
    }
    if (url.pathname === '/api/callbot/calls' && req.method === 'GET') return vendor ? send(res, 200, callbot.list()) : send(res, 403, { error: 'Vendor sign-in required' });
    if (url.pathname === '/api/vendor/ai-settings' && req.method === 'GET') {
      return send(res, 200, settingsStatus(process.env, aiSettings, 'local'));
    }
    if (url.pathname === '/api/vendor/ai-settings' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Invalid request origin' });
      const body = await readBody(req);
      let next;
      try { next = updateSettings(aiSettings, body); }
      catch (error) { return send(res, 400, { error: error.message }); }
      await aiSettingsFile.write(next);
      aiSettings = next;
      return send(res, 200, settingsStatus(process.env, aiSettings, 'local'));
    }
    if (url.pathname === '/api/vendor/ai-settings/test' && req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Invalid request origin' });
      return send(res, 200, await testProviderConnection({ env: effectiveEnv(process.env, aiSettings) }));
    }
    if (url.pathname === '/api/chat/meta' && req.method === 'GET') return send(res, 200, chatService().info());
    if (url.pathname === '/api/state' && req.method === 'GET') {
      return send(res, 200, state(url.searchParams.get('date')));
    }

    if (url.pathname === '/api/chat' && req.method === 'POST') {
      const body = await readBody(req);
      const service = chatService();
      let session = body.sessionId ? service.getSession(body.sessionId) : null;
      if (!session) session = service.newSession();
      if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > 500) return send(res, 400, { error: 'Message must be 1–500 characters' });
      try {
        const result = await service.reply(session, body.message);
        return send(res, 200, result);
      } catch (error) {
        const status = /provider is not configured/i.test(error.message) ? 503 : 502;
        return send(res, status, { error: error.message });
      }
    }

    if (url.pathname === '/api/slot/cancel' && req.method === 'POST') {
      const body = await readBody(req);
      const result = store.cancelSlot(body.slotId);
      return send(res, 200, { ok: result.ok, state: state(body.date) });
    }

    if (url.pathname === '/api/slot/restore' && req.method === 'POST') {
      const body = await readBody(req);
      store.restoreSlot(body.slotId);
      return send(res, 200, { ok: true, state: state(body.date) });
    }

    if (url.pathname === '/api/slot/move' && req.method === 'POST') {
      const body = await readBody(req);
      const result = store.moveAfterCancellation(body.fromSlotId);
      return send(res, 200, { ok: result.ok, moved: result.moved?.length || 0, state: state(body.date) });
    }

    if (url.pathname === '/api/questions/answer' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.answer || !body.answer.trim()) return send(res, 400, { error: 'Answer required' });
      const result = store.answerQuestion(body.id, body.answer.trim());
      return send(res, 200, { ok: result.ok, state: state(body.date) });
    }

    if (url.pathname === '/api/enquiry/followup' && req.method === 'POST') {
      const body = await readBody(req);
      store.markFollowedUp(body.id);
      return send(res, 200, { ok: true, state: state(body.date) });
    }

    if (url.pathname === '/api/enquiry/takeover' && req.method === 'POST') {
      const body = await readBody(req);
      store.takeOver(body.id);
      return send(res, 200, { ok: true, state: state(body.date) });
    }

    if (url.pathname === '/api/reset' && req.method === 'POST') {
      store = createStore();
      chatSessions.clear();
      callbot = createCallbot({ store, chatService });
      return send(res, 200, { ok: true, state: state(todayISO()) });
    }

    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    return serveStatic(res, url.pathname);
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: 'Server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OkGhumo customer page → http://${HOST}:${PORT}`);
  console.log(`Vendor workspace → http://${HOST}:${PORT}/vendor`);
});
