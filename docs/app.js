const el = (id) => document.getElementById(id);

const state = { data: null, date: null, sessionId: null, busy: false, view: 'overview' };
const VIEWS = new Set(['overview', 'frontdesk', 'inventory', 'enquiries', 'review', 'customers', 'callbot', 'settings']);

let aiSettings = null;
let activeCallId = null;
let callbotBusy = false;

function voiceReply(text) {
  if (!el('callbot-speak').checked || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/[✦·]/g, ' '));
  utterance.rate = 1.05;
  speechSynthesis.speak(utterance);
}

function callbotLine(role, text) {
  const log = el('callbot-transcript');
  log.insertAdjacentHTML('beforeend', `<div class="callbot-line ${role}"><strong>${role === 'caller' ? 'Caller' : 'OkGhumo'}</strong><p>${esc(text).replace(/\n/g, '<br>')}</p></div>`);
  log.scrollTop = log.scrollHeight;
}

function callbotState(status) {
  el('callbot-status').textContent = status;
  el('callbot-start').disabled = Boolean(activeCallId) || callbotBusy;
  el('callbot-end').disabled = !activeCallId || callbotBusy;
  el('callbot-input').disabled = !activeCallId || callbotBusy;
  el('callbot-send').disabled = !activeCallId || callbotBusy;
}

async function loadCalls() {
  const data = await api('/api/callbot/calls');
  el('callbot-metrics').innerHTML = `<strong>${data.metrics.calls} calls</strong><span>${data.metrics.seconds}s simulated · ₹${data.metrics.hostedComparisonRupees.toFixed(2)} at ₹9/min</span>`;
  el('callbot-calls').innerHTML = data.calls.length ? data.calls.map((call) =>
    `<div class="callbot-call"><strong>${esc(call.caller)}</strong><span>${esc(call.status)} · ${call.seconds}s · ${call.turns} turns</span></div>`).join('') : '<p class="ai-settings-note">No calls yet. Start a test call to see the flow.</p>';
}

el('callbot-start').addEventListener('click', async () => {
  callbotBusy = true; callbotState('Starting…'); el('callbot-message').textContent = '';
  try {
    const result = await api('/api/callbot/start', { caller: 'demo' });
    if (!result.accepted) { el('callbot-message').textContent = result.say; return; }
    activeCallId = result.call.id;
    el('callbot-transcript').innerHTML = '';
    callbotLine('assistant', result.say); voiceReply(result.say);
    await loadCalls();
  } catch (error) { el('callbot-message').textContent = error.message; }
  finally { callbotBusy = false; callbotState(activeCallId ? 'In call' : 'Ready'); }
});

el('callbot-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const text = el('callbot-input').value.trim();
  if (!activeCallId || !text || callbotBusy) return;
  callbotBusy = true; callbotState('Thinking…');
  el('callbot-input').value = '';
  callbotLine('caller', text);
  try {
    const result = await api('/api/callbot/turn', { callId: activeCallId, text });
    callbotLine('assistant', result.say); voiceReply(result.say);
    if (result.action !== 'speak') { activeCallId = null; el('callbot-message').textContent = result.action === 'transfer' ? 'Handoff requested. Connect a SIP gateway to perform a live transfer.' : 'Call ended at its cost limit.'; }
    await loadCalls();
  } catch (error) { el('callbot-message').textContent = error.message; }
  finally { callbotBusy = false; callbotState(activeCallId ? 'In call' : 'Ready'); }
});

el('callbot-end').addEventListener('click', async () => {
  if (!activeCallId) return;
  callbotBusy = true;
  try { await api('/api/callbot/end', { callId: activeCallId }); activeCallId = null; if ('speechSynthesis' in window) speechSynthesis.cancel(); await loadCalls(); }
  catch (error) { el('callbot-message').textContent = error.message; }
  finally { callbotBusy = false; callbotState(activeCallId ? 'In call' : 'Ready'); }
});
async function loadAiSettings() {
  aiSettings = await api('/api/vendor/ai-settings');
  el('ai-provider').value = aiSettings.provider === 'groq' || aiSettings.provider === 'gemini' ? aiSettings.provider : 'offline';
  el('ai-model').value = aiSettings.model || '';
  el('ai-api-key').value = '';
  el('ai-clear-key').checked = false;
  renderAiSettings();
}

function renderAiSettings() {
  const provider = el('ai-provider').value;
  const demo = aiSettings?.storage === 'demo';
  el('ai-key-fields').hidden = provider === 'offline';
  const selected = aiSettings?.providers?.[provider];
  el('ai-key-note').textContent = selected?.configured ? `Configured via ${selected.source}; leave blank to keep it` : 'No key saved for this provider';
  el('ai-settings-status').textContent = selected?.configured ? 'Key saved' : 'AI offline';
  el('ai-settings-test').disabled = demo || provider === 'offline' || provider !== aiSettings?.provider || !selected?.configured;
  el('ai-provider').disabled = demo;
  el('ai-api-key').disabled = demo;
  el('ai-model').disabled = demo;
  el('ai-settings-save').disabled = demo;
  el('ai-storage-note').textContent = aiSettings?.storage === 'temporary'
    ? 'This Worker has no AI_SETTINGS KV binding. Changes may disappear when the Worker restarts.'
    : aiSettings?.storage === 'kv' ? 'Saved in the private Worker KV binding.' : demo ? 'The public browser demo has no private server for model keys. Connect Groq or Gemini in the local app.' : 'Saved in a private local server file. Reset demo does not remove it.';
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const dayLabel = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const t12 = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${m ? ':' + String(m).padStart(2, '0') : ''}${ap}`;
};

const SCRIPTS = [
  'Can you recommend a relaxed weekend adventure?',
  'How much is rafting?',
  'Do you have bungee on Saturday?',
  'Can I talk to someone at the desk?',
  'Does a 14-year-old need a guardian for bungee?',
  'Do you provide helmets?',
];

const EMPTY_CHAT = `<div class="chat-empty">
  <p><strong>Your adventure starts with a question.</strong></p>
  <p>Ask about activities, prices or safety rules. AI answers from read-only vendor data; a person handles bookings.</p>
</div>`;

async function api(path, body) {
  const res = await fetch(path, body ? {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  } : {});
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { location.assign('../vendor-login/'); throw new Error('Vendor sign-in required'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/* ---------------- chat ---------------- */

function renderChips(chips) {
  el('chips').innerHTML = (chips || [])
    .map((c) => `<button type="button" data-chip="${esc(c)}">${esc(c)}</button>`)
    .join('');
}

function renderChat(messages, chips) {
  const log = el('chat-log');
  if (!messages || !messages.length) {
    log.innerHTML = EMPTY_CHAT;
    renderChips([]);
    return;
  }
  log.innerHTML = messages
    .map(
      (m) =>
        `<div class="msg ${m.role === 'customer' ? 'customer' : 'assistant'}"><div class="bubble">${esc(m.text).replace(/\n/g, '<br>')}</div></div>`
    )
    .join('');
  log.scrollTop = log.scrollHeight;
  renderChips(chips);
}

async function send(text) {
  const value = String(text || '').trim();
  if (!value || state.busy) return;
  state.busy = true;
  el('chat-input').disabled = true;
  const log = el('chat-log');
  if (!state.sessionId) log.innerHTML = '';
  log.insertAdjacentHTML(
    'beforeend',
    `<div class="msg customer"><div class="bubble">${esc(value).replace(/\n/g, '<br>')}</div></div>` +
      `<div class="msg assistant"><div class="bubble">…</div></div>`
  );
  log.scrollTop = log.scrollHeight;
  el('chips').innerHTML = '';
  try {
    const res = await api('/api/chat', { sessionId: state.sessionId, message: value });
    state.sessionId = res.sessionId;
    renderChat(res.messages, res.chips);
    const badge = el('identity-badge');
    if (res.customerId) {
      badge.textContent = 'Known customer';
      badge.classList.add('returning');
    }
    await load(state.date);
  } catch (err) {
    log.insertAdjacentHTML(
      'beforeend',
      `<div class="msg assistant"><div class="bubble">Something broke: ${esc(err.message)}</div></div>`
    );
  } finally {
    state.busy = false;
    el('chat-input').disabled = false;
    el('chat-input').value = '';
    el('chat-input').focus();
  }
}

/* ---------------- console ---------------- */

function renderStats(stats) {
  const cards = [
    ['Enquiries today', stats.enquiries, false],
    ['Booked by AI', stats.booked, false],
    ['Seats sold', stats.seats, false],
    ['Value booked', money(stats.revenue), false],
    ['Needs a human', stats.needsHuman, stats.needsHuman > 0],
  ];
  el('stats').innerHTML = cards
    .map(
      ([label, value, alert]) =>
        `<div class="stat ${alert ? 'alert' : ''}"><span>${esc(label)}</span><strong>${value}</strong></div>`
    )
    .join('');
}

function renderDateSelect(d) {
  el('date-select').innerHTML = d.days
    .map(
      (iso) =>
        `<option value="${iso}" ${iso === d.date ? 'selected' : ''}>${dayLabel(iso)}${iso === d.today ? ' · today' : ''}${
          iso === d.saturday ? ' · Saturday' : ''
        }</option>`
    )
    .join('');
}

function slotHTML(s) {
  const cls = s.status === 'cancelled' ? 'cancelled' : s.left === 0 ? 'full' : s.left <= 3 ? 'low' : '';
  const label = s.status === 'cancelled' ? 'cancelled' : `${s.left}/${s.capacity}`;
  const action =
    s.status === 'cancelled'
      ? `<button type="button" data-action="restore-slot" data-slot="${esc(s.id)}" title="Reopen this slot">↺</button>`
      : `<button type="button" data-action="cancel-slot" data-slot="${esc(s.id)}" title="Cancel slot — river rising">✕</button>`;
  return `<span class="slot ${cls}"><b>${t12(s.time)}</b><em>${label}</em>${action}</span>`;
}

function renderInventory(d) {
  el('inventory').innerHTML = d.activities
    .map(
      (a) => `<div class="inv-row">
        <div class="inv-name">${esc(a.short)}<small>${money(a.price)}/seat · ${a.minAge}+${a.maxWeight ? ` · max ${a.maxWeight} kg` : ''}</small></div>
        <div class="slots">${a.slots.map(slotHTML).join('')}</div>
      </div>`
    )
    .join('');
}

function renderQueue(d) {
  const card = el('queue-card');
  const tasks = d.followUps || [];
  const outbox = d.outbox || [];
  card.hidden = tasks.length === 0 && outbox.length === 0;
  if (card.hidden) return;
  el('queue-count').textContent = tasks.length ? `${tasks.length} to move` : '';

  const groups = new Map();
  for (const f of tasks) {
    if (!groups.has(f.fromSlotId)) groups.set(f.fromSlotId, []);
    groups.get(f.fromSlotId).push(f);
  }

  const queueHTML = [...groups.entries()]
    .map(([from, list]) => {
      const first = list[0];
      const seats = list.reduce((n, f) => n + f.seats, 0);
      return `<div class="queue-group">
        <h3>${t12(first.fromTime)} cancelled · ${list.length} booking${list.length > 1 ? 's' : ''} · ${seats} seats</h3>
        <p>${first.toTime ? `Suggested move → ${dayLabel(first.toDate)} ${t12(first.toTime)}` : 'No slot with enough seats — desk to call'}</p>
        <div class="queue-msg">${esc(first.message)}</div>
        <div class="queue-actions">
          <button class="btn primary" type="button" data-action="move-all" data-slot="${esc(from)}" ${
            first.toTime ? '' : 'disabled'
          }>Move ${list.length} &amp; notify</button>
        </div>
      </div>`;
    })
    .join('');

  const outboxHTML = outbox.length
    ? `<div class="outbox"><h3>Sent (simulated)</h3>${outbox
        .map((o) => `<div class="sent"><b>${esc(o.name)}:</b> ${esc(o.message)}</div>`)
        .join('')}</div>`
    : '';

  el('queue').innerHTML = queueHTML + outboxHTML;
}

function renderQuestions(d) {
  const list = d.unanswered || [];
  const pending = list.filter((q) => !q.answered);
  el('question-count').textContent = pending.length ? `${pending.length} waiting` : 'clear';

  const rows = list
    .slice(0, 6)
    .map((q) =>
      q.answered
        ? `<div class="question">
            <div class="question-top"><strong>${esc(q.name)}</strong><span>answered · added to approved answers</span></div>
            <blockquote>${esc(q.question)}</blockquote>
            <div class="answered">${esc(q.answer)}</div>
          </div>`
        : `<div class="question">
            <div class="question-top"><strong>${esc(q.name)}</strong><span>${esc(q.context)} · ${esc(q.phone || 'no number')}</span></div>
            <blockquote>${esc(q.question)}</blockquote>
            <form class="answer" data-answer="${esc(q.id)}">
              <input placeholder="Type the desk's answer — it becomes an approved answer" />
              <button class="btn primary" type="submit">Approve</button>
            </form>
          </div>`
    )
    .join('');

  const footer = `<p class="enq-note" style="margin-top:8px">${d.faqs.length} desk-approved answers are available as context to the AI guide.</p>`;
  el('questions').innerHTML = (rows || `<p class="enq-note">Nothing waiting. Add a guest question here when the desk needs to review it.</p>`) + footer;
}

const STATUS = { booked: 'Booked', open: 'Open', escalated: 'With a person', needs_answer: 'Needs answer' };

function renderEnquiries(d) {
  el('enquiries').innerHTML = d.enquiries
    .map(
      (e) => `<div class="enq">
        <div class="enq-top">
          <strong>${esc(e.name)}</strong>
          <span class="status ${esc(e.status)}">${esc(STATUS[e.status] || e.status)}</span>
          <span class="owner ${e.owner === 'human' ? 'human' : ''}">${e.owner === 'human' ? 'Desk' : 'AI'}</span>
        </div>
        <p class="enq-line">${e.activityName ? esc(e.activityName) + ' · ' : ''}${e.seats ? `${e.seats} seats · ` : ''}${
          e.date ? dayLabel(e.date) + (e.time ? ' ' + t12(e.time) : '') : esc(e.channel)
        }${e.amount ? ` · ${money(e.amount)}` : ''}</p>
        ${e.promised ? `<p class="enq-note"><b>Promised:</b> ${esc(e.promised)}</p>` : ''}
        ${e.open ? `<p class="enq-note warn"><b>Open:</b> ${esc(e.open)}</p>` : ''}
        <div class="enq-actions">
          ${e.owner === 'ai' ? `<button class="btn" type="button" data-action="takeover" data-id="${esc(e.id)}">Take over</button>` : ''}
          ${
            e.status === 'booked' || e.status === 'open'
              ? `<button class="btn" type="button" data-action="followup" data-id="${esc(e.id)}" ${
                  e.followUpDone ? 'disabled' : ''
                }>${e.followUpDone ? 'Followed up' : 'Mark followed up'}</button>`
              : ''
          }
        </div>
      </div>`
    )
    .join('');
}

function renderCustomers(d) {
  el('customers').innerHTML = d.customers
    .map(
      (c) => `<div class="cust">
        <div class="cust-top"><strong>${esc(c.name)}</strong><span>${esc(c.phone)}</span></div>
        ${
          c.memoryLabel
            ? `<p>Last plan: ${esc(c.memoryLabel)} · ${c.memory?.seats || ''} seats · ${esc(c.memoryDay || '')}</p>`
            : '<p>No saved plan yet</p>'
        }
        ${c.prefs?.length ? `<p class="pref">${esc(c.prefs.join(' · '))}</p>` : ''}
        ${c.open?.length ? `<p class="openq">Open: ${esc(c.open[0])}</p>` : ''}
      </div>`
    )
    .join('');
}

function renderOverview(d) {
  const openSlots = d.activities.flatMap((a) => a.slots).filter((s) => s.status === 'open' && s.left > 0);
  const openSeats = openSlots.reduce((sum, slot) => sum + slot.left, 0);
  const pending = d.unanswered.filter((q) => !q.answered).length;
  el('overview-status').innerHTML = `<div class="overview-list">
    <div class="overview-line"><span><strong>Available seats</strong><small>Across ${d.activities.length} activities on ${dayLabel(d.date)}</small></span><b class="positive">${openSeats}</b></div>
    <div class="overview-line"><span><strong>Open time slots</strong><small>Ready to quote to customers</small></span><b>${openSlots.length}</b></div>
    <div class="overview-line"><span><strong>Questions for the desk</strong><small>Waiting for an approved answer</small></span><b class="${pending ? 'attention' : 'positive'}">${pending}</b></div>
  </div>`;
  el('overview-enquiries').innerHTML = d.enquiries.slice(0, 5).map((e) => `<div class="recent-row">
    <span class="recent-avatar">${esc((e.name || 'G').split(' ').map((x) => x[0]).slice(0, 2).join(''))}</span>
    <span><strong>${esc(e.name)}</strong><small>${esc(e.activityName || e.channel)}${e.seats ? ` · ${e.seats} seats` : ''}</small></span>
    <span class="status ${esc(e.status)}">${esc(STATUS[e.status] || e.status)}</span>
  </div>`).join('') || '<p class="enq-note">No enquiries yet.</p>';
  el('nav-review-count').textContent = String(d.stats.needsHuman);
  el('review-page-count').textContent = `${d.stats.needsHuman} needing attention`;
}

function renderActivityRules(d) {
  el('activity-rules').innerHTML = d.activities.map((a) => `<div class="activity-rule">
    <strong>${esc(a.name)}</strong><span>${money(a.price)} per seat${a.weekendSurcharge ? ` · +${money(a.weekendSurcharge)} weekend` : ''}</span>
    <p>${esc(a.rules)}</p>
  </div>`).join('');
}

function render() {
  const d = state.data;
  renderStats(d.stats);
  renderOverview(d);
  renderDateSelect(d);
  renderInventory(d);
  renderActivityRules(d);
  renderQueue(d);
  renderQuestions(d);
  renderEnquiries(d);
  renderCustomers(d);
}

async function load(date) {
  const data = await api('/api/state' + (date ? `?date=${encodeURIComponent(date)}` : ''));
  state.data = data;
  state.date = data.date;
  render();
}

function applyResponse(res) {
  if (res.state) {
    state.data = res.state;
    state.date = res.state.date;
    render();
  }
}

async function act(action, dataset) {
  const date = state.date;
  if (action === 'cancel-slot') {
    const res = await api('/api/slot/cancel', { slotId: dataset.slot, date });
    applyResponse(res);
  } else if (action === 'restore-slot') {
    const res = await api('/api/slot/restore', { slotId: dataset.slot, date });
    applyResponse(res);
  } else if (action === 'move-all') {
    const res = await api('/api/slot/move', { fromSlotId: dataset.slot, date });
    applyResponse(res);
  } else if (action === 'takeover') {
    const res = await api('/api/enquiry/takeover', { id: dataset.id, date });
    applyResponse(res);
  } else if (action === 'followup') {
    const res = await api('/api/enquiry/followup', { id: dataset.id, date });
    applyResponse(res);
  }
}

async function resetDemo() {
  const res = await api('/api/reset', {});
  state.sessionId = null;
  state.busy = false;
  activeCallId = null;
  callbotState('Ready');
  el('chat-log').innerHTML = EMPTY_CHAT;
  renderChips([]);
  const badge = el('identity-badge');
  badge.textContent = 'New number';
  badge.classList.remove('returning');
  applyResponse(res);
}

/* ---------------- wiring ---------------- */

function renderScripts() {
  el('scripts').innerHTML = SCRIPTS.map(
    (s) => `<button type="button" data-script="${esc(s)}" title="Send as the customer">${esc(s)}</button>`
  ).join('');
}

function showView(view, updateHash = true) {
  if (!VIEWS.has(view)) view = 'overview';
  state.view = view;
  document.querySelectorAll('[data-view-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.viewPanel !== view;
  });
  document.querySelectorAll('.sidebar-nav [data-view]').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (updateHash && location.hash !== `#${view}`) history.pushState(null, '', `#${view}`);
  if (view === 'callbot') loadCalls().catch((error) => { el('callbot-message').textContent = error.message; });
  window.scrollTo(0, 0);
}

document.addEventListener('click', (ev) => {
  const viewButton = ev.target.closest('[data-view]');
  if (viewButton) {
    showView(viewButton.dataset.view);
    return;
  }
  const action = ev.target.closest('[data-action]');
  if (action) {
    act(action.dataset.action, action.dataset).catch((err) => console.error(err));
    return;
  }
  const chip = ev.target.closest('[data-chip]');
  if (chip) {
    send(chip.dataset.chip);
    return;
  }
  const script = ev.target.closest('[data-script]');
  if (script) send(script.dataset.script);
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('form[data-answer]');
  if (!form) return;
  ev.preventDefault();
  const input = form.querySelector('input');
  const answer = input.value.trim();
  if (!answer) return;
  input.disabled = true;
  try {
    const res = await api('/api/questions/answer', { id: form.dataset.answer, answer, date: state.date });
    applyResponse(res);
  } catch (err) {
    input.disabled = false;
    console.error(err);
  }
});

el('composer').addEventListener('submit', (ev) => {
  ev.preventDefault();
  send(el('chat-input').value);
});

el('date-select').addEventListener('change', (ev) => {
  load(ev.target.value).catch((err) => console.error(err));
});

el('reset').addEventListener('click', () => {
  resetDemo().catch((err) => console.error(err));
});

el('vendor-logout').addEventListener('click', async () => {
  await api('/api/vendor/logout', {});
  location.assign('../vendor-login/');
});

el('new-chat').addEventListener('click', () => {
  state.sessionId = null;
  el('chat-log').innerHTML = EMPTY_CHAT;
  renderChips([]);
  const badge = el('identity-badge');
  badge.textContent = 'New number';
  badge.classList.remove('returning');
  el('chat-input').focus();
});

el('ai-provider').addEventListener('change', () => {
  el('ai-api-key').value = '';
  el('ai-model').value = aiSettings?.providers?.[el('ai-provider').value]?.model || '';
  el('ai-clear-key').checked = false;
  renderAiSettings();
});
async function testAiConnection() {
  const button = el('ai-settings-test');
  const message = el('ai-settings-message');
  button.disabled = true;
  message.classList.remove('error');
  message.textContent = 'Checking the provider…';
  try {
    const result = await api('/api/vendor/ai-settings/test', {});
    message.classList.toggle('error', !result.ok);
    message.textContent = result.ok ? `Connected to ${result.provider === 'groq' ? 'Groq' : 'Gemini'} (${result.model}).` : result.error;
  } catch (error) {
    message.classList.add('error');
    message.textContent = error.message;
  } finally { renderAiSettings(); }
}
el('ai-settings-test').addEventListener('click', testAiConnection);
el('ai-settings-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const button = el('ai-settings-save');
  const message = el('ai-settings-message');
  button.disabled = true;
  message.classList.remove('error');
  message.textContent = 'Saving…';
  try {
    aiSettings = await api('/api/vendor/ai-settings', {
      provider: el('ai-provider').value,
      apiKey: el('ai-api-key').value,
      model: el('ai-model').value.trim(),
      clearKey: el('ai-clear-key').checked,
    });
    el('ai-api-key').value = '';
    el('ai-clear-key').checked = false;
    renderAiSettings();
    if (aiSettings.configured) await testAiConnection();
    else message.textContent = 'Saved. Customer chat is offline until Groq or Gemini is connected.';
  } catch (error) { message.classList.add('error'); message.textContent = error.message; }
  finally { button.disabled = false; }
});

renderScripts();
renderChat([], []);
showView(location.hash.slice(1), false);
window.addEventListener('hashchange', () => showView(location.hash.slice(1), false));
window.addEventListener('popstate', () => showView(location.hash.slice(1), false));
load().catch((err) => console.error(err));
loadAiSettings().catch((err) => { el('ai-settings-message').textContent = err.message; });
