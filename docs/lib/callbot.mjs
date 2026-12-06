// A text-turn bridge for a SIP voice gateway. STT, TTS and transfer stay with
// the gateway; this service owns the desk answer and explicit cost limits.
const MAX_SECONDS = 180;
const MAX_TURNS = 8;
const MAX_CALLS_PER_HOUR = 3;
const MAX_ACTIVE = 5;

const publicCall = (call, now) => ({
  id: call.id,
  caller: call.callerLabel,
  status: call.status,
  startedAt: call.startedAt,
  seconds: Math.min(MAX_SECONDS, Math.max(0, Math.ceil(((call.endedAt || now) - call.startedAt) / 1000))),
  turns: call.turns,
  transcript: call.transcript,
});

export function createCallbot({ chatService, store, now = () => Date.now(), id = () => crypto.randomUUID() }) {
  const calls = new Map();
  const recent = new Map();

  function close(call, status) {
    if (call.status === 'active') {
      call.status = status;
      call.endedAt = now();
    }
    return publicCall(call, now());
  }

  async function start({ caller = 'demo' } = {}) {
    const key = String(caller || 'unknown').trim().slice(0, 80) || 'unknown';
    const time = now();
    for (const [callerKey, timestamps] of recent) {
      const live = timestamps.filter((t) => t > time - 3600_000);
      if (live.length) recent.set(callerKey, live);
      else recent.delete(callerKey);
    }
    for (const [callId, call] of calls) if (call.endedAt && call.endedAt < time - 86_400_000) calls.delete(callId);
    for (const call of calls.values()) if (call.status === 'active' && time - call.startedAt >= MAX_SECONDS * 1000) close(call, 'limited');
    const previous = (recent.get(key) || []).filter((t) => t > time - 3600_000);
    if (previous.length >= MAX_CALLS_PER_HOUR) return { accepted: false, action: 'hangup', reason: 'repeat_limit', say: 'Please contact the desk directly. Thank you.' };
    if ([...calls.values()].filter((call) => call.status === 'active').length >= MAX_ACTIVE) return { accepted: false, action: 'transfer', reason: 'capacity', say: 'Our desk is busy. Let me connect you to a person.' };
    recent.set(key, [...previous, time]);
    const call = {
      id: id(), callerKey: key, callerLabel: key === 'demo' ? 'Demo caller' : `Caller ••••${key.replace(/\D/g, '').slice(-4) || 'unknown'}`,
      status: 'active', startedAt: time, endedAt: null, turns: 0, session: { id: crypto.randomUUID(), history: [] }, transcript: [],
    };
    calls.set(call.id, call);
    try {
      const say = await chatService().welcome(call.session);
      call.transcript.push({ role: 'assistant', text: say });
      return { accepted: true, action: 'speak', call: publicCall(call, now()), say };
    } catch (error) {
      close(call, 'unavailable');
      return { accepted: false, action: 'hangup', reason: 'ai_unavailable', error: error.message, status: /provider is not configured/i.test(error.message) ? 503 : 502 };
    }
  }

  async function turn({ callId, text }) {
    const call = calls.get(String(callId || ''));
    if (!call) return { error: 'Call not found', status: 404 };
    if (call.status !== 'active') return { error: 'Call is closed', status: 409, call: publicCall(call, now()) };
    if (now() - call.startedAt >= MAX_SECONDS * 1000 || call.turns >= MAX_TURNS) {
      return { action: 'hangup', reason: 'limit', say: 'Our short call limit is up. The desk can help you from here. Thank you for calling.', call: close(call, 'limited') };
    }
    const utterance = String(text || '').trim();
    if (!utterance || utterance.length > 300) return { error: 'Speech transcript must be 1–300 characters', status: 400 };
    call.turns += 1;
    call.transcript.push({ role: 'caller', text: utterance });
    if (/\b(person|human|representative|agent|operator|manager|talk to someone)\b/i.test(utterance)) {
      store.escalate({ phone: /^\+?\d{10,15}$/.test(call.callerKey) ? call.callerKey : '', summary: utterance.slice(0, 160), reason: 'Call transfer requested' });
      const say = 'I will connect you with the desk now.';
      call.transcript.push({ role: 'assistant', text: say });
      return { action: 'transfer', reason: 'human_request', say, call: close(call, 'handoff') };
    }
    const answer = await chatService().reply(call.session, utterance);
    const say = answer.messages.at(-1)?.text || 'Let me connect you with the desk.';
    call.transcript.push({ role: 'assistant', text: say });
    if (/needs a person|group desk|passed your number on/i.test(say)) return { action: 'transfer', reason: 'desk_review', say: 'This needs our desk team. I will connect you now.', call: close(call, 'handoff') };
    return { action: 'speak', say, call: publicCall(call, now()) };
  }

  function end({ callId } = {}) {
    const call = calls.get(String(callId || ''));
    return call ? { ok: true, call: close(call, 'ended') } : { error: 'Call not found', status: 404 };
  }

  function list() {
    const time = now();
    const all = [...calls.values()].map((call) => publicCall(call, time));
    const seconds = all.reduce((total, call) => total + call.seconds, 0);
    return {
      limits: { maxSeconds: MAX_SECONDS, maxTurns: MAX_TURNS, maxCallsPerHour: MAX_CALLS_PER_HOUR, maxActive: MAX_ACTIVE },
      metrics: { calls: all.length, seconds, hostedComparisonRupees: Number((seconds / 60 * 9).toFixed(2)) },
      calls: all.reverse().slice(0, 30),
    };
  }
  return { start, turn, end, list };
}
