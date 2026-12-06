// Optional language layer. Keys stay on the server/Worker; the browser never sees them.
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function groqBody(model, messages) {
  return {
    model, temperature: 0.7, max_tokens: 300, messages,
    ...(model.startsWith('openai/gpt-oss-') ? { reasoning_effort: 'low' } : {}),
  };
}

export function providerConfig(env = {}) {
  const requested = String(env.AI_PROVIDER || '').toLowerCase();
  if (requested === 'rules') return { provider: null, model: null };
  const provider = requested === 'groq' || requested === 'gemini'
    ? requested
    : env.GROQ_API_KEY ? 'groq' : env.GEMINI_API_KEY ? 'gemini' : null;
  const key = provider === 'groq' ? env.GROQ_API_KEY : provider === 'gemini' ? env.GEMINI_API_KEY : null;
  if (!key) return { provider: null, model: null };
  return {
    provider,
    model: provider === 'groq' ? env.GROQ_MODEL || DEFAULT_GROQ_MODEL : env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
  };
}

export async function testProviderConnection({ env = {}, fetchImpl = fetch }) {
  const { provider, model } = providerConfig(env);
  if (!provider) return { ok: false, error: 'Choose a provider and save its API key first.' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const url = provider === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const response = await fetchImpl(url, {
      method: 'POST', signal: controller.signal,
      headers: provider === 'groq'
        ? { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` }
        : { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(provider === 'groq'
        ? groqBody(model, [{ role: 'user', content: 'Say hello.' }])
        : { contents: [{ role: 'user', parts: [{ text: 'Say hello.' }] }], generationConfig: { maxOutputTokens: 512 } }),
    });
    if (response.ok) {
      const data = await response.json();
      const content = provider === 'groq'
        ? data.choices?.[0]?.message?.content
        : data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
      return content?.trim()
        ? { ok: true, provider, model }
        : { ok: false, provider, model, error: 'The provider accepted the key but returned no text. Try another model ID.' };
    }
    const errors = {
      400: 'The provider rejected this request. Check the model ID.',
      401: 'The API key is invalid. Create a new key in the provider console and save it here.',
      403: 'The API key does not have access to this model or API.',
      404: 'This model is not available for your key. Try another model ID.',
      429: 'The provider rate limit or quota has been reached. Check your plan and retry later.',
    };
    return { ok: false, provider, model, status: response.status, error: errors[response.status] || (response.status >= 500 ? 'The provider is temporarily unavailable. Retry later.' : 'The provider rejected the request.') };
  } catch (error) {
    return { ok: false, provider, model, error: error.name === 'AbortError' ? 'The provider timed out. Retry the test.' : 'Could not reach the provider. Check this server’s network access.' };
  } finally { clearTimeout(timeout); }
}

function cleanOutput(value) {
  const text = String(value || '').trim().replace(/\s+/g, ' ');
  // The verified facts are appended separately. Reject model claims that could
  // conflict with price, inventory, safety, or booking state.
  const safe = (text.match(/[^.!?]+[.!?]?/g) || [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence && !/[\d₹$<>]|https?:|www\.|\b(booked|available|guaranteed|safe for|age limit|discount|seats? left|sold out)\b/i.test(sentence))
    .slice(0, 2)
    .join(' ');
  return safe && safe.length <= 260 ? safe : null;
}

export async function generateVibeLine({ env = {}, fetchImpl = fetch, vibe, groupSize, activity, message = '' }) {
  const { provider, model } = providerConfig(env);
  if (!provider) return null;
  const system = 'You are an adventure trip guide whose main audience is 18–25. Personalize to the customer’s budget, group, pace, and mood. Sound warm, direct, and current without forced slang or assumptions about age. Tee up the recommended activity as an idea, not a confirmed plan. Do not state numbers, prices, dates, times, availability, safety, medical advice, booking status, or promises. Do not use markdown or links. Reply in at most two short sentences.';
  const safeMessage = String(message).replace(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, '[contact removed]').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[email removed]').slice(0, 280);
  const activityName = activity.short.replace(/\b\d+(?:\.\d+)?\s*(?:km|m)\b/gi, '').trim();
  const prompt = `Customer trip idea: ${safeMessage}. Vibe: ${vibe || 'open to ideas'}. Group: ${groupSize ? 'with a group' : 'unspecified'}. Recommended activity: ${activityName}.`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    let response;
    if (provider === 'groq') {
      response = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', signal: controller.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: JSON.stringify(groqBody(model, [
          { role: 'system', content: system }, { role: 'user', content: prompt },
        ])),
      });
    } else {
      response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 512 },
        }),
      });
    }
    if (!response.ok) return null;
    const data = await response.json();
    const raw = provider === 'groq'
      ? data.choices?.[0]?.message?.content
      : data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
    const text = cleanOutput(raw);
    return text ? { text, provider } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
