const log = document.getElementById('customer-chat-log');
const chips = document.getElementById('customer-chips');
const input = document.getElementById('customer-chat-input');
const prompts = document.getElementById('guide-prompts');
let sessionId = null;
let busy = false;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function render(messages, suggestions = []) {
  log.innerHTML = (messages || []).map((message) => `<div class="guide-message ${message.role === 'customer' ? 'from-customer' : 'from-guide'}"><div>${esc(message.text).replace(/\n/g, '<br>')}</div></div>`).join('');
  chips.innerHTML = suggestions.map((label) => `<button type="button" data-prompt="${esc(label)}">${esc(label)}</button>`).join('');
  prompts.hidden = Boolean(messages?.length);
  log.scrollTop = log.scrollHeight;
}

async function send(message) {
  const value = String(message || '').trim();
  if (!value || busy) return;
  busy = true;
  input.disabled = true;
  prompts.hidden = true;
  log.insertAdjacentHTML('beforeend', `<div class="guide-message from-customer"><div>${esc(value)}</div></div><div class="guide-message from-guide pending"><div>Checking that for you…</div></div>`);
  log.scrollTop = log.scrollHeight;
  chips.innerHTML = '';
  try {
    const response = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId, message: value }) });
    if (!response.ok) throw new Error('The guide is unavailable right now. Please try again.');
    const data = await response.json();
    sessionId = data.sessionId;
    render(data.messages, data.chips);
  } catch (error) {
    log.querySelector('.pending')?.remove();
    log.insertAdjacentHTML('beforeend', `<div class="guide-message from-guide"><div>${esc(error.message)}</div></div>`);
  } finally {
    busy = false;
    input.disabled = false;
    input.value = '';
    input.focus();
  }
}

document.getElementById('customer-composer').addEventListener('submit', (event) => {
  event.preventDefault();
  send(input.value);
});

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-prompt]');
  if (!button) return;
  document.getElementById('chat').scrollIntoView({ behavior: 'smooth', block: 'center' });
  send(button.dataset.prompt);
});
