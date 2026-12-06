import { dayLabel, isWeekend, money, quoteFor } from './store.mjs';
import { generateVibeLine, providerConfig } from './chat-provider.mjs';

// Editable experience hooks: add a vibe or change a fallback line here.
export const VIBES = {
  thrill: { label: 'Adrenaline', intro: 'Big energy. This is the one I would start with.' },
  chill: { label: 'Easygoing', intro: 'A slower adventure can still be a great story.' },
  budget: { label: 'Budget smart', intro: 'A memorable day does not need a huge spend.' },
  squad: { label: 'Squad day', intro: 'This one works especially well as a shared plan.' },
  sky: { label: 'Sky views', intro: 'For a different perspective, this is my pick.' },
  first: { label: 'First timer', intro: 'A good first adventure starts with the right pace.' },
};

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
  return profile;
}

function isDiscovery(text) {
  const low = text.toLowerCase();
  if (/\b(pregnan|medical|heart|asthma|injur|refund|complaint|invoice|gst|safety|age limit|weight limit)\b/.test(low)) return false;
  if (/\b(price|cost|how much|seat|availability|available|book|booking|reserve|cancel|reschedule|time slot|schedule|age limit|weight limit|safety|safe for)\b/.test(low)) return false;
  return /\b(vibe|surprise me|recommend|match me|pick for me|plan|trip idea|what should we do|which adventure|budget trip|first.timer|trip plans?|give me ideas?|can't decide|looking for something|what would suit|what(?:'s| is) (?:a )?good|suggest|ideas?|something (?:fun|chill|relaxing|adventurous)|adventure with|weekend (?:plan|trip)|day out|kind of (?:day|trip)|mood)\b/.test(low);
}

function chooseActivity(store, profile, avoid = null) {
  const day = profile.date && store.days.includes(profile.date) ? profile.date : store.saturday && store.days.includes(store.saturday) ? store.saturday : store.days[0];
  const open = store.activities.filter((activity) => store.availableSeats(activity.id, day) > 0);
  if (!open.length) return { activity: null, day };
  const comfortable = profile.avoidHeights ? open.filter((activity) => !['bungee', 'paragliding'].includes(activity.id)) : open;
  if (!comfortable.length) return { activity: null, day };
  const withinBudget = profile.budget ? comfortable.filter((activity) => quoteFor(activity, 1, day).total <= profile.budget) : comfortable;
  const candidates = withinBudget.length ? withinBudget : comfortable;
  const fresh = candidates.filter((activity) => activity.id !== avoid);
  const preference = {
    thrill: ['bungee', 'rafting-16', 'paragliding', 'rafting-family'],
    chill: ['rafting-family', 'paragliding', 'rafting-16', 'bungee'],
    budget: ['rafting-family', 'rafting-16', 'paragliding', 'bungee'],
    squad: ['rafting-16', 'rafting-family', 'paragliding', 'bungee'],
    sky: ['paragliding', 'bungee', 'rafting-16', 'rafting-family'],
    first: ['rafting-family', 'rafting-16', 'paragliding', 'bungee'],
  }[profile.vibe] || ['rafting-16', 'paragliding', 'rafting-family', 'bungee'];
  if (profile.groupSize >= 6 && profile.vibe !== 'sky') preference.unshift('rafting-16');
  const activity = [...(fresh.length ? fresh : candidates)].sort((a, b) => preference.indexOf(a.id) - preference.indexOf(b.id))[0];
  return { activity, day };
}

export function createChatService({ store, assistant, env = {}, fetchImpl = fetch }) {
  const configured = providerConfig(env);
  return {
    info: () => ({ mode: configured.provider || 'demo', model: configured.model }),
    async reply(session, rawMessage) {
      const message = String(rawMessage || '').trim();
      if (!message || message.length > 500) throw new Error('Message must be 1–500 characters');
      session.profile ||= {};
      updateProfile(session.profile, message, store);
      if (!isDiscovery(message)) {
        return { ...assistant.respond(session, message), engine: 'rules', profile: session.profile };
      }

      session.history.push({ role: 'customer', text: message, at: Date.now() });
      if (/\btry a different vibe\b/i.test(message)) {
        const text = 'What is the mood for this trip? Pick one and I will match it to the live demo options.';
        const chips = ['Adrenaline vibe', 'Chill vibe', 'Budget vibe', 'Squad vibe', 'Sky views vibe'];
        session.history.push({ role: 'assistant', text, at: Date.now() });
        session.chips = chips;
        return { messages: session.history, chips, sessionId: session.id, engine: 'rules', profile: session.profile };
      }
      const avoid = /\bsurprise me\b/i.test(message) ? session.lastMatch : null;
      const { activity, day } = chooseActivity(store, session.profile, avoid);
      if (!activity) {
        const text = session.profile.avoidHeights
          ? `I don't have a ground-based option open on ${dayLabel(day)}. Let's try another day or ask the desk for an idea.`
          : `Everything in the demo is full on ${dayLabel(day)}. I can help you try another day, or bring in the desk.`;
        session.history.push({ role: 'assistant', text, at: Date.now() });
        return { messages: session.history, chips: ['Try another day', 'Talk to a person'], sessionId: session.id, engine: 'rules', profile: session.profile };
      }

      const generated = await generateVibeLine({ env, fetchImpl, vibe: session.profile.vibe, groupSize: session.profile.groupSize, budget: session.profile.budget, pace: session.profile.pace, activity, message });
      const intro = generated?.text || VIBES[session.profile.vibe]?.intro || 'Here is a starting point for your trip.';
      const price = quoteFor(activity, 1, day).total;
      const open = store.availableSeats(activity.id, day);
      session.lastMatch = activity.id;
      const budgetNote = session.profile.budget && price > session.profile.budget ? '\nThis is above the budget you mentioned; I can help find another date or option.' : '';
      const text = `${intro}\n\n✦ Your vibe match: ${activity.short}\n${dayLabel(day)} · ${money(price)} per seat${isWeekend(day) && activity.weekendSurcharge ? ' including the weekend rate' : ''} · ${open} seats open across the day.\n${activity.rules}${budgetNote}\n\nWant me to check a specific time?`;
      const group = session.profile.groupSize && session.profile.groupSize <= 12 ? ` for ${session.profile.groupSize} people` : '';
      const chips = [`${activity.short} seats ${dayLabel(day)}${group}`, 'Try a different vibe', 'Surprise me', 'Talk to a person'];
      session.history.push({ role: 'assistant', text, at: Date.now() });
      session.chips = chips;
      return { messages: session.history, chips, sessionId: session.id, engine: generated?.provider || 'rules', profile: session.profile };
    },
  };
}
