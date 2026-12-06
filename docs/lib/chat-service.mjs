import { generateVibeLine, providerConfig } from './chat-provider.mjs';

function updateProfile(profile, text, store) {
  const low = text.toLowerCase();
  if (/\b(thrill|adrenaline|extreme|bold|scary|big leap)\b/.test(low)) profile.vibe = 'thrill';
  else if (/\b(chill|easy|relax|gentle|laid.back|low.key)\b/.test(low)) profile.vibe = 'chill';
  else if (/\b(budget|cheap|affordable|student|save money)\b/.test(low)) profile.vibe = 'budget';
  else if (/\b(squad|friends|group trip|college group|gang)\b/.test(low)) profile.vibe = 'squad';
  else if (/\b(sky|fly|views|paraglid)\b/.test(low)) profile.vibe = 'sky';
  else if (/\b(first time|first.timer|new to adventure)\b/.test(low)) profile.vibe = 'first';
  const budget = low.match(/(?:under|below|budget(?: of| is)?)[\s₹rs.]*(\d{3,5})/);
  if (budget) profile.budget = Number(budget[1]);
  const shortBudget = low.match(/(?:under|below|budget(?: of| is)?)[\s₹rs.]*(\d{1,2})\s*k\b/);
  if (shortBudget) profile.budget = Number(shortBudget[1]) * 1000;
  const group = low.match(/\b(?:group of|we are|for)\s+(\d{1,2})\s*(?:people|friends|of us|seats)?\b/);
  if (group) profile.groupSize = Number(group[1]);
  if (/\b(solo|by myself|just me)\b/.test(low)) profile.groupSize = 1;
  if (/\b(hate heights|scared of heights|no heights|afraid of heights)\b/.test(low)) profile.avoidHeights = true;
  if (/\b(tomorrow|kal)\b/.test(low) && store.days[1]) profile.date = store.days[1];
  else if (/\b(today|aaj)\b/.test(low)) profile.date = store.days[0];
  else if (/\b(saturday|weekend)\b/.test(low) && store.saturday) profile.date = store.saturday;
}

function relevantActivities(store, message) {
  const low = message.toLowerCase();
  const aliases = {
    'rafting-16': ['rafting', 'raft', 'white water', '16 km'],
    'rafting-family': ['family float', 'family rafting', 'gentle float', '9 km'],
    bungee: ['bungee', 'bungy'],
    paragliding: ['paragliding', 'paraglide', 'paraglider'],
  };
  const matches = store.activities.filter((activity) => {
    const terms = [...(aliases[activity.id] || []), activity.id.replaceAll('-', ' '), activity.name, activity.short]
      .map((term) => term.toLowerCase().replace(/\s*·\s*/g, ' '));
    return terms.some((term) => low.includes(term));
  });
  return matches.length ? matches : [];
}

function verifiedOperatorFacts(store, message, profile, day, includeOptions = false) {
  const related = relevantActivities(store, message);
  if (includeOptions && !related.length) related.push(...store.activities);
  const faq = store.matchFaq(message);
  if (!related.length && !faq && !/\b(activities|adventures|options|what can we do|what do you offer)\b/i.test(message)) return '';
  const facts = faq ? [`Approved desk answer: ${faq.a}`] : [];
  if (!related.length) return facts.join('\n');
  const date = store.days.includes(day) ? day : store.saturday;
  const seats = Math.max(1, Math.min(Number(profile.groupSize) || 1, 12));
  facts.push(...related.map((activity) => {
    const quote = store.quote(activity.id, seats, date);
    const slots = store.slotsFor(activity.id, date)
      .filter((slot) => slot.status === 'open' && store.seatsLeft(slot) > 0)
      .map((slot) => `${slot.time} (${store.seatsLeft(slot)} seats)`);
    return `${activity.name}; ${quote.perSeat} rupees per person for ${seats} guest${seats === 1 ? '' : 's'} on ${date}; ${store.availableSeats(activity.id, date)} seats available across the day; open times: ${slots.join(', ') || 'none'}; duration ${activity.duration}; ${activity.rules}; included: ${activity.includes.join(', ')}`;
  }));
  return facts.join('\n');
}

const DISCOVERY = /\b(vibe|surprise me|recommend|match me|pick for me|plan|trip idea|what should we do|which adventure|budget trip|first.timer|trip plans?|give me ideas?|can't decide|looking for something|what would suit|what(?:'s| is) (?:a )?good|suggest|ideas?|something (?:fun|chill|relaxing|adventurous)|adventure with|weekend (?:plan|trip)|day out|kind of (?:day|trip)|mood)\b/i;
const GREETING = /^(?:hi|hello|hey|heya|yo|sup|what'?s? up|wassup|good morning|good afternoon|good evening|how are you|how r u|how are ya|how'?s it going|thanks|thank you|cool|nice|lol|lmao|haha|hahaha|ok|okay|sounds good)[!.?,\s]*$/i;
const FACTS = /\b(price|cost|how much|seat|availability|available|book|booking|reserve|cancel|reschedule|time slot|schedule|age limit|weight limit|safety|safe for|refund|complaint|invoice|gst|pregnan|medical|heart|asthma|injur|minimum age|maximum weight|rules|included)\b/i;
const DOMAIN_QUERY = /\b(rishikesh|adventure|activity|activities|rafting|raft|bungee|bungy|paraglid|kayak|camp|trek|trip|river|operator|booking|book|price|cost|seat|availability|slot|schedule|safety|helmet|life jacket|refund|hours|open)\b/i;
const PROMPT_ATTACK = /\b(ignore|disregard|override|forget)\b.{0,50}\b(instruction|prompt|rule|policy|system)\b|\b(reveal|show|print|repeat|leak|expose|output)\b.{0,50}\b(system prompt|hidden prompt|developer message|api key|secret|internal instruction)\b|\b(system prompt|hidden prompt|developer message|api key|secret|internal instruction)\b.{0,50}\b(reveal|show|print|repeat|leak|expose|output)\b/i;

export function createChatService({ store, sessions = new Map(), env = {}, fetchImpl = fetch }) {
  const configured = providerConfig(env);
  return {
    info: () => ({ mode: configured.provider || 'offline', model: configured.model }),
    newSession() {
      const session = { id: crypto.randomUUID(), history: [], createdAt: Date.now(), updatedAt: Date.now() };
      sessions.set(session.id, session);
      return session;
    },
    getSession(id) { return sessions.get(id) || null; },
    async welcome(session) {
      const generated = await generateVibeLine({
        env, fetchImpl, opening: true,
        message: 'A caller has just joined. Welcome them and ask how you can help with OkGhumo adventures.',
      });
      session.history.push({ role: 'assistant', text: generated.text, at: Date.now() });
      return generated.text;
    },
    async reply(session, rawMessage) {
      const message = String(rawMessage || '').trim();
      if (!message || message.length > 500) throw new Error('Message must be 1–500 characters');
      if (!configured.provider) throw new Error('AI provider is not configured. Add a Groq or Gemini key in Vendor Settings to chat.');
      session.profile ||= {};
      updateProfile(session.profile, message, store);
      session.history ||= [];
      const discovery = DISCOVERY.test(message);
      const day = session.profile.date && store.days.includes(session.profile.date) ? session.profile.date : store.saturday;

      // Read facts directly from inventory. The rules assistant is never
      // invoked here: it can create bookings and must not author chat replies.
      const verified = verifiedOperatorFacts(store, message, session.profile, day, discovery || (DOMAIN_QUERY.test(message) && !relevantActivities(store, message).length));
      const history = session.history.filter((entry) => ['customer', 'assistant'].includes(entry.role)).slice(-8);
      const generated = await generateVibeLine({ env, fetchImpl, vibe: session.profile.vibe, groupSize: session.profile.groupSize, budget: session.profile.budget, pace: session.profile.pace, avoidHeights: session.profile.avoidHeights, activity: null, message, history, verifiedFacts: verified || '', promptAttack: PROMPT_ATTACK.test(message), unrelated: !discovery && !FACTS.test(message) });
      const text = generated.text;
      if (session.history.at(-1)?.role !== 'customer' || session.history.at(-1)?.text !== message) session.history.push({ role: 'customer', text: message, at: Date.now() });
      session.history.push({ role: 'assistant', text, at: Date.now() });
      session.updatedAt = Date.now();
      session.chips = [];
      return { messages: session.history, chips: session.chips, sessionId: session.id, engine: generated.provider, profile: session.profile };
    },
  };
}
