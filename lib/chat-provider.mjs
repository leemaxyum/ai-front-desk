// Optional language layer. Keys stay on the server/Worker; the browser never sees them.
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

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

function cleanOutput(value) {
  const text = String(value || '').trim().replace(/\s+/g, ' ');
  // The verified facts are appended separately. Reject model claims that could
  // conflict with price, inventory, safety, or booking state.
  if (!text || text.length > 260 || /[\d₹$]|https?:|www\.|\b(booked|available|guaranteed|safe for|age limit|discount|seats? left|sold out)\b/i.test(text)) return null;
  return text;
}

export async function generateVibeLine({ env = {}, fetchImpl = fetch, vibe, groupSize, activity, message = '' }) {
  const { provider, model } = providerConfig(env);
  if (!provider) return null;
  const system = 'You are an adventure trip guide for young adults. Write a warm, specific response to their trip-planning mood, then tee up the recommended activity. Use natural language without forced slang. Give an idea, not a confirmed plan. Do not state numbers, prices, dates, times, availability, safety, medical advice, booking status, or promises. Do not use markdown or links. Reply in at most two short sentences.';
  const safeMessage = String(message).replace(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, '[contact removed]').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[email removed]').slice(0, 280);
  const prompt = `Customer trip idea: ${safeMessage}. Vibe: ${vibe || 'open to ideas'}. Group: ${groupSize ? 'with a group' : 'unspecified'}. Recommended activity: ${activity.short}.`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    let response;
    if (provider === 'groq') {
      response = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', signal: controller.signal,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.GROQ_API_KEY}` },
        body: JSON.stringify({ model, temperature: 0.7, max_tokens: 100, messages: [
          { role: 'system', content: system }, { role: 'user', content: prompt },
        ] }),
      });
    } else {
      response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', signal: controller.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 160 },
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
