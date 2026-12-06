const PROVIDERS = new Set(['offline', 'groq', 'gemini']);

export function cleanSettings(value = {}) {
  return {
    provider: PROVIDERS.has(value.provider) ? value.provider : '',
    groqKey: typeof value.groqKey === 'string' ? value.groqKey : '',
    geminiKey: typeof value.geminiKey === 'string' ? value.geminiKey : '',
    groqModel: typeof value.groqModel === 'string' ? value.groqModel : '',
    geminiModel: typeof value.geminiModel === 'string' ? value.geminiModel : '',
  };
}

export function updateSettings(current, input) {
  if (!input || !PROVIDERS.has(input.provider)) throw new Error('Choose Offline, Groq, or Gemini');
  const next = cleanSettings(current);
  next.provider = input.provider;
  if (input.provider !== 'rules') {
    const keyField = input.provider === 'groq' ? 'groqKey' : 'geminiKey';
    const modelField = input.provider === 'groq' ? 'groqModel' : 'geminiModel';
    if (input.clearKey === true) next[keyField] = '';
    if (input.apiKey !== undefined && input.apiKey !== '') {
      if (typeof input.apiKey !== 'string' || input.apiKey.length > 256 || /\s/.test(input.apiKey)) throw new Error('Enter a valid API key without spaces');
      next[keyField] = input.apiKey;
    }
    if (input.model !== undefined) {
      if (typeof input.model !== 'string' || input.model.length > 100 || (input.model && !/^[\w./-]+$/.test(input.model))) throw new Error('Enter a valid model ID');
      next[modelField] = input.model;
    }
  }
  return next;
}

export function effectiveEnv(base, saved) {
  const settings = cleanSettings(saved);
  const env = { ...base };
  if (settings.provider) env.AI_PROVIDER = settings.provider;
  if (settings.groqKey) env.GROQ_API_KEY = settings.groqKey;
  if (settings.geminiKey) env.GEMINI_API_KEY = settings.geminiKey;
  if (settings.groqModel) env.GROQ_MODEL = settings.groqModel;
  if (settings.geminiModel) env.GEMINI_MODEL = settings.geminiModel;
  return env;
}

export function settingsStatus(base, saved, storage) {
  const settings = cleanSettings(saved);
  const env = effectiveEnv(base, settings);
  const provider = settings.provider || (env.GROQ_API_KEY ? 'groq' : env.GEMINI_API_KEY ? 'gemini' : 'offline');
  const key = provider === 'groq' ? env.GROQ_API_KEY : provider === 'gemini' ? env.GEMINI_API_KEY : '';
  const savedKey = provider === 'groq' ? settings.groqKey : provider === 'gemini' ? settings.geminiKey : '';
  return {
    provider,
    configured: Boolean(key),
    source: savedKey ? 'workspace' : key ? 'environment' : 'none',
    model: provider === 'groq' ? settings.groqModel || base.GROQ_MODEL || '' : provider === 'gemini' ? settings.geminiModel || base.GEMINI_MODEL || '' : '',
    providers: {
      groq: { configured: Boolean(env.GROQ_API_KEY), source: settings.groqKey ? 'workspace' : env.GROQ_API_KEY ? 'environment' : 'none', model: settings.groqModel || base.GROQ_MODEL || '' },
      gemini: { configured: Boolean(env.GEMINI_API_KEY), source: settings.geminiKey ? 'workspace' : env.GEMINI_API_KEY ? 'environment' : 'none', model: settings.geminiModel || base.GEMINI_MODEL || '' },
    },
    storage,
  };
}
