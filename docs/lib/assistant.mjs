// The front-desk assistant. Deterministic on purpose: it may only say what the
// inventory and the operator's rules allow, and it hands anything unsafe to a human.
import { ACTIVITIES, todayISO, addDaysISO, isoLocal, isWeekend, money, dayLabel, t12, quoteFor } from './store.mjs';

const pad = (n) => String(n).padStart(2, '0');
const NW = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10 };
const NUM_WORDS = 'ek|do|teen|char|chaar|paanch|panch|chhe|chhah|che|saat|aath|nau|das';
const WD = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const NAME_STOP = new Set(['looking', 'not', 'here', 'just', 'trying', 'planning', 'interested', 'coming', 'from', 'the', 'a', 'an', 'so', 'sorry', 'book', 'want', 'need']);

function titleCase(s) {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export function parse(text, store) {
  const TODAY = todayISO();
  const raw = String(text);
  const low = ` ${raw.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ')} `;
  const e = {};

  // activity
  if (/\b(family float|float trip|9 ?km|kids? raft|family raft|small kids|for kids|with kids|toddler)\b/.test(low)) e.activityId = 'rafting-family';
  else if (/\b(rafting|raft|rapids|white ?water)\b/.test(low)) e.activityId = 'rafting-16';
  if (/\b(bungee|bungey|jump|jumping)\b/.test(low)) e.activityId = 'bungee';
  else if (/\b(paraglid\w*|paraglider|tandem flight|gliding)\b/.test(low)) e.activityId = 'paragliding';

  // group size
  const patterns = [
    new RegExp(`\\b(\\d{1,2}|${NUM_WORDS})\\s*(?:people|persons?|pax|adults?|friends?|of us|guys?|members?|seats?|log|logo|bande|jane|jan)\\b`),
    new RegExp(`\\b(?:group of|we are|we're|there are|hum|humlog|for a group of)\\s+(\\d{1,2}|${NUM_WORDS})\\b`),
    /\b(?:book|reserve|need|want|chahiye|chahiya|keep|make it|change to)\s+(\d{1,2})\b/,
    /\bfor\s+(\d{1,2})\b(?!\s*(?:days?|nights?|hours?|hrs?|minutes?|mins?|km|kms))/,
  ];
  for (const re of patterns) {
    const m = low.match(re);
    if (m) {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : NW[m[1]] || 0;
      if (n >= 1 && n <= 20) { e.seats = n; break; }
    }
  }

  // date
  if (/\b(day after tomorrow|parso)\b/.test(low)) e.date = addDaysISO(TODAY, 2);
  else if (/\b(tomorrow|kal)\b/.test(low)) e.date = addDaysISO(TODAY, 1);
  else if (/\b(today|aaj|right now)\b/.test(low)) e.date = TODAY;
  const wdm = low.match(/\b(sunday|saturday|monday|tuesday|wednesday|thursday|friday|sun|sat|mon|tue|tues|wed|thu|thur|thurs|fri)\b/);
  if (wdm) {
    const base = new Date(`${TODAY}T12:00:00`);
    let delta = (WD[wdm[1]] - base.getDay() + 7) % 7;
    if (/\bnext\b/.test(low) && delta === 0) delta = 7;
    else if (/\bnext\b/.test(low) && delta > 0) delta += 7;
    e.date = addDaysISO(TODAY, delta);
  }
  const dm = low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (dm) {
    const y = new Date().getFullYear();
    const d = new Date(y, MONTHS[dm[2]], Number(dm[1]), 12);
    e.date = isoLocal(d);
  }

  // time
  const tm = low.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  if (tm) {
    let h = Number(tm[1]);
    if (tm[3] === 'pm' && h < 12) h += 12;
    if (tm[3] === 'am' && h === 12) h = 0;
    e.time = `${pad(h)}:${tm[2] || '00'}`;
  } else {
    const bb = low.match(/\b(\d{1,2})\s*(?:baje|o'?clock)\b/);
    if (bb) {
      let h = Number(bb[1]);
      if (h >= 1 && h <= 7) h += 12;
      e.time = `${pad(h)}:00`;
    } else if (/\b(morning|subah|early|first|earliest)\b/.test(low)) e.timePref = 'morning';
    else if (/\b(afternoon|dopahar|midday)\b/.test(low)) e.timePref = 'afternoon';
    else if (/\b(evening|shaam|late|sunset)\b/.test(low)) e.timePref = 'evening';
  }

  // phone
  const compact = raw.replace(/[\s()\-]/g, '');
  const pm = compact.match(/(?:\+?91)?(9\d{9})\b/);
  if (pm) e.phone = pm[1];

  // name
  const nm = raw.match(/\b(?:my name is|this is|name\s*[:\-])\s*([A-Za-z][A-Za-z .'-]{1,40})/i);
  if (nm) {
    const candidate = nm[1].trim().replace(/\s+/g, ' ');
    if (!NAME_STOP.has(candidate.split(' ')[0].toLowerCase())) e.name = titleCase(candidate);
  }

  // safety flags
  const s = {};
  const am = low.match(/\b(\d{1,2})\s*(?:years?(?: old)?|yrs?(?: old)?|yo|saal)\b/);
  if (am) s.age = Number(am[1]);
  if (s.age == null) {
    const am2 = low.match(/\b(?:son|daughter|kid|child|boy|girl|beta|beti|friend|he|she|he's|she's|aged?|age)\D{0,14}(\d{1,2})\b/);
    if (am2) {
      const v = Number(am2[1]);
      if (v > 0 && v < 100) s.age = v;
    }
  }
  const wm = low.match(/\b(\d{2,3})\s*(?:kg|kgs|kilo|kilos|kilograms)\b/);
  if (wm) s.weight = Number(wm[1]);
  if (/\bpregnan/.test(low)) s.pregnant = true;
  if (/\b(heart|cardiac|bp|blood pressure|asthma|epilep|seizure|surgery|medical condition)\b/.test(low)) s.medical = true;
  if (/\b(all clear|all good|nobody|no one|none|no issues?|no medical|sab (?:theek|thik)|everyone is fine|no restrictions?)\b/.test(low)) s.allClear = true;
  if (/\b(under 18|minor|guardian|parent|waiver)\b/.test(low)) s.guardianMention = true;
  if (Object.keys(s).length) e.safety = s;

  e.yes = /^(yes|yeah|yep|sure|ok|okay|haan|ha|y|please|please do|go ahead|correct|that works|works)\b/.test(low.trim());
  e.no = /^(no|nope|nah|nahi|na|not really|can't|cannot)\b/.test(low.trim());
  e.question = /\?/.test(raw) || /^(do|does|is|are|can|what|how|where|when|which|who|kitna|kitne|kya|kab)\b/.test(low.trim());
  return e;
}

export function createAssistant(store) {
  const sessions = new Map();

  function newSession() {
    const s = {
      id: crypto.randomUUID(),
      history: [],
      draft: {},
      chips: [],
      customerId: null,
      customerName: null,
      returning: false,
      resumeOffer: null,
      greetedReturning: false,
      asked: null,
      safety: {},
      bookingId: null,
      escalatedId: null,
    };
    sessions.set(s.id, s);
    return s;
  }

  const out = (session, extra = {}) => ({
    messages: session.history,
    chips: session.chips || [],
    sessionId: session.id,
    bookingId: session.bookingId,
    customerId: session.customerId,
    ...extra,
  });

  function say(session, text, chips = [], extra = {}) {
    session.history.push({ role: 'assistant', text, at: Date.now(), chips });
    session.chips = chips;
    return out(session, extra);
  }

  // ---- rendering helpers --------------------------------------------------
  function priceLines(q) {
    return [
      `${q.seats} × ${money(q.base / q.seats)} = ${money(q.base)}`,
      q.surcharge ? `Weekend rate: +${money(q.surcharge)}` : null,
      q.discount ? `Group discount (${Math.round(q.discountPct * 100)}%): −${money(q.discount)}` : null,
      `Total: ${money(q.total)} (${money(q.perSeat)} a seat)`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  function askActivity(session) {
    session.asked = 'activity';
    const d = session.draft;
    const date = d.date && store.days.includes(d.date) ? d.date : store.saturday;
    const lines = ACTIVITIES.map((a) => {
      const open = store.availableSeats(a.id, date);
      return `• ${a.short} — ${money(a.price)}/seat · ${open > 0 ? `${open} seats open across the day` : 'full'} ${dayLabel(date)}`;
    });
    return say(
      session,
      `Namaste 🙏 Front desk at ${store.operator.name}, Rishikesh.\n\n${dayLabel(date)} looks like this:\n${lines.join('\n')}\n\nWhat would you like to book?`,
      ['Rafting this Saturday', 'Bungee for 2', 'Paragliding prices', 'Family Float for kids']
    );
  }

  function askSeats(session, a) {
    session.asked = 'seats';
    return say(
      session,
      `${a.short} — ${money(a.price)} a seat${a.weekendSurcharge ? ` (${money(a.weekendSurcharge)} more on weekends)` : ''}. How many in your group?\n\nSix or more gets 10% off, ten or more gets 15%.`,
      ['2', '4', '6', '9']
    );
  }

  const fits = (activityId, date, seats) =>
    store.slotsFor(activityId, date).some((s) => s.status === 'open' && store.seatsLeft(s) >= seats);
  const bestSlot = (activityId, date) =>
    Math.max(0, ...store.slotsFor(activityId, date).filter((s) => s.status === 'open').map((s) => store.seatsLeft(s)));

  function askDate(session, a, seats) {
    session.asked = 'date';
    const opts = store.days.slice(0, 8).filter((date) => fits(a.id, date, seats));
    const shown = opts.slice(0, 5).map((date) => `• ${dayLabel(date)} — ${bestSlot(a.id, date)} seats in one slot`).join('\n');
    return say(
      session,
      `${seats} on ${a.short} — which day?\n\n${shown}\n\nWeekend slots are ${money(a.weekendSurcharge)} more per seat.`,
      opts.slice(0, 4).map(dayLabel)
    );
  }

  function offerSlots(session, a, open) {
    session.asked = 'slot';
    const d = session.draft;
    const q = quoteFor(a, d.seats, d.date);
    const list = open.map((s) => `• ${t12(s.time)} — ${store.seatsLeft(s)} seats left`).join('\n');
    return say(
      session,
      `${dayLabel(d.date)} · ${d.seats} seat${d.seats === 1 ? '' : 's'} · ${a.short}\n\n${list}\n\n${priceLines(q)}\n\nWhich time?`,
      open.slice(0, 4).map((s) => t12(s.time))
    );
  }

  function noSlots(session, a) {
    const d = session.draft;
    const otherDays = store.days.slice(0, 7).filter((date) => fits(a.id, date, d.seats));
    const alternatives = [];
    if (otherDays.length) {
      alternatives.push(
        `• ${a.short}: ${otherDays.slice(0, 2).map((date) => `${dayLabel(date)} (${bestSlot(a.id, date)} seats in one slot)`).join(' · ')}`
      );
    }
    for (const other of ACTIVITIES) {
      if (other.id === a.id) continue;
      if (fits(other.id, d.date, d.seats))
        alternatives.push(
          `• ${other.short}: ${bestSlot(other.id, d.date)} seats on ${dayLabel(d.date)}, ${money(other.price)}/seat`
        );
    }
    return say(
      session,
      `${dayLabel(d.date)} is full for ${d.seats} seat${d.seats === 1 ? '' : 's'} on ${a.short} — I won't hold seats that aren't there. What I can do:\n\n${alternatives.join('\n') || `• Nothing open that day — the desk can look at a private raft for ${d.seats}.`}\n\nWant me to check one of these?`,
      otherDays.length ? [dayLabel(otherDays[0].date)] : ['Paragliding this Saturday', 'Talk to a person']
    );
  }

  function askSafety(session, a) {
    session.asked = 'safety';
    const d = session.draft;
          const bits = [`under ${a.minAge}`];
    if (a.maxWeight) bits.push(`over ${a.maxWeight} kg`);
    const slotObj = store.slot(d.slotId);
    const kidAge = Math.max(1, a.minAge - 2);
    return say(
      session,
      `Before I hold ${d.seats} seat${d.seats === 1 ? '' : 's'} at ${t12(slotObj.time)} — is anyone in the group ${bits.join(', ')}, pregnant, or carrying a heart condition? I have to ask: the waiver is signed on this answer, and the guide checks again at the counter.`,
      ['All clear', `One of us is ${a.maxWeight ? a.maxWeight + 20 : 120} kg`, `My child is ${kidAge}`]
    );
  }

  function decline(session, act, verdict) {
    const d = session.draft;
    const value = verdict.value;
    store.remember(session.customerId, {
      open: [`${act.short} refused: ${verdict.field} ${value} (limit ${verdict.limit})`],
    });
    if (verdict.field === 'weight' || verdict.field === 'weight_low') {
      store.escalate({
        customerId: session.customerId,
        name: d.name,
        phone: d.phone,
        activityId: act.id,
        date: d.date,
        seats: d.seats,
        summary: `Guest ${value} kg — outside the ${verdict.limit} kg limit for ${act.short}. Wants options.`,
        reason: 'Weight limit',
      });
      return say(
        session,
        `${value} kg is outside our ${verdict.limit} kg limit for ${act.short}, so I can't confirm that seat — and I won't book it and hope the guide says yes at the counter.\n\nI've flagged it to the desk lead with your number; they can check whether a private raft or another activity works. Anything else I can hold for the group?`,
        ['Talk to a person', `${d.seats - 1} seats on ${act.short}`]
      );
    }
    if (verdict.field === 'age' || verdict.field === 'age_high') {
      const alt = ACTIVITIES.filter((a) => a.id !== act.id && a.minAge <= value && (!a.maxAge || a.maxAge >= value)).sort(
        (x, y) => x.minAge - y.minAge || x.price - y.price
      )[0];
      return say(
        session,
        `I can't take a ${value}-year-old on ${act.short} — the minimum is ${act.minAge}, and I don't bend safety rules on a booking.${alt ? `\n\nThe ${alt.short} takes ages ${alt.minAge}+ (${money(alt.price)} a seat, ${dayLabel(d.date)}) — shall I check seats there?` : ''}`,
        alt ? [`${alt.short} seats`, 'Talk to a person'] : ['Family Float seats', 'Talk to a person']
      );
    }
    return say(session, `I can't confirm this one — the desk will call you.`, ['Talk to a person']);
  }

  function evaluate(act, s) {
    if (!s) return null;
    if (s.medical) return { status: 'human', reason: 'Medical condition' };
    if (s.pregnant) return { status: 'human', reason: 'Pregnancy' };
    if (s.allClear) return { status: 'pass' };
    if (s.weight != null && act.maxWeight && s.weight > act.maxWeight)
      return { status: 'fail', field: 'weight', value: s.weight, limit: act.maxWeight };
    if (s.weight != null && act.minWeight && s.weight < act.minWeight)
      return { status: 'fail', field: 'weight_low', value: s.weight, limit: act.minWeight };
    if (s.age != null && s.age < act.minAge) return { status: 'fail', field: 'age', value: s.age, limit: act.minAge };
    if (s.age != null && act.maxAge && s.age > act.maxAge)
      return { status: 'fail', field: 'age_high', value: s.age, limit: act.maxAge };
    if (s.age != null) return { status: s.age < 18 ? 'guardian' : 'pass' };
    return null;
  }

  function pickSlot(open, time) {
    if (!time) return null;
    if (/^\d{2}:\d{2}$/.test(time)) {
      const exact = open.find((s) => s.time === time);
      if (exact) return exact;
      const hour = Number(time.slice(0, 2));
      const sameHour = open.find((s) => Number(s.time.slice(0, 2)) === hour);
      if (sameHour) return sameHour;
      let best = null;
      for (const s of open) {
        const gap = Math.abs(minutes(s.time) - minutes(time));
        if (gap <= 90 && (!best || gap < best.gap)) best = { s, gap };
      }
      return best?.s || null;
    }
    if (time === 'morning') return open[0] || null;
    if (time === 'afternoon')
      return open.find((s) => Number(s.time.slice(0, 2)) >= 12 && Number(s.time.slice(0, 2)) < 17) || null;
    if (time === 'evening') return [...open].reverse().find((s) => Number(s.time.slice(0, 2)) >= 15) || null;
    return null;
  }

  function handlePostBooking(session, e, low) {
    const b = store.booking(session.bookingId);
    if (!b) {
      session.bookingId = null;
      return askActivity(session);
    }
    const act = store.activity(b.activityId);
    if (e.seats && e.seats !== b.seats) {
      const r = store.adjustBooking(b.id, e.seats);
      if (r.ok) {
        return say(
          session,
          `Done — ${r.booking.seats} seats on ${dayLabel(b.date)} at ${t12(b.time)}. New total ${money(r.quote.total)}${r.quote.discount ? `, including the ${Math.round(r.quote.discountPct * 100)}% group discount` : ''}.\n\n${priceLines(r.quote)}\n\nThe desk screen is updated and ${r.booking.seats} seats are off the shelf.`,
          ['Send me the confirmation', 'What should we bring?']
        );
      }
      return say(
        session,
        `That slot only has ${r.spare} seats left including yours, so I can't fit ${e.seats}.\n\nI can move the whole group to another time — want to see what's open?`,
        ['Show other times', `Keep ${b.seats}`]
      );
    }
    if (/\b(bring|carry|wear|what.*(bring|wear))\b/.test(low)) {
      return say(
        session,
        `For ${act.short}: carry a photo ID, quick-dry clothes and sunscreen. Life jacket, helmet and paddle are included. Leave valuables in the locker, and reach 20 minutes before ${t12(b.time)}.`,
        ['Send me the confirmation', 'Talk to a person']
      );
    }
    if (/\b(confirmation|details|send|summary|receipt)\b/.test(low)) {
      return say(
        session,
        `Booking ${b.ref} — ${b.seats} seats, ${act.name}, ${dayLabel(b.date)} at ${t12(b.time)}. Total ${money(b.amount)}, pay at the counter (cash or UPI).\n\nCarry a photo ID and reach 20 minutes before the slot.`,
        ['What should we bring?', 'Talk to a person']
      );
    }
    if (/\b(change|move|different (?:day|time)|reschedule|another day)\b/.test(low)) {
      return say(
        session,
        `Changing the day or time on ${b.ref} goes to the desk — they can see the raft plan and the guide rota, and I don't want to promise a seat I can't verify.\n\nEverything else about your booking I can handle right here.`,
        ['Talk to a person']
      );
    }
    return say(
      session,
      `You're booked: ${b.ref}, ${b.seats} seats on ${dayLabel(b.date)} at ${t12(b.time)}. ${money(b.amount)} payable at the counter.\n\nAnything else I can check?`,
      ['What should we bring?', 'Talk to a person']
    );
  }

  // ---- the turn -----------------------------------------------------------
  function respond(session, rawText) {
    const text = String(rawText || '').trim();
    if (!text) return out(session);
    session.history.push({ role: 'customer', text, at: Date.now() });
    const low = text.toLowerCase();
    const e = parse(text, store);
    const d = session.draft;

    // link a returning customer
    if (!session.customerId) {
      const c = (e.phone && store.findByPhone(e.phone)) || (e.name && store.findByName(e.name)) || null;
      if (c) {
        session.customerId = c.id;
        session.customerName = c.name;
        session.returning = true;
        d.name = d.name || c.name;
        d.phone = d.phone || c.phone;
      }
    }
    if (session.customerId) session.customerName = store.customer(session.customerId)?.name || session.customerName;

    // accept or drop the "carry on where we left off" offer
    if (session.resumeOffer) {
      if (e.yes) {
        Object.assign(d, session.resumeOffer);
        session.resumeOffer = null;
        session.asked = null;
      } else if (e.no) {
        session.resumeOffer = null;
        d.activityId = null;
        d.date = null;
        d.seats = null;
        d.slotId = null;
        return say(session, `No problem. What are we planning instead — rafting, bungee, paragliding or the family float?`, [
          'Rafting this Saturday',
          'Paragliding prices',
        ]);
      } else {
        session.resumeOffer = null;
      }
    }

    // memory: greet a returning customer before asking anything
    if (session.returning && !session.greetedReturning && !d.activityId && !d.date && !d.seats) {
      session.greetedReturning = true;
      const c = store.customer(session.customerId);
      const active = [...store.bookings].reverse().find((b) => b.customerId === c.id && b.status === 'confirmed');
      if (active) {
        session.bookingId = active.id;
        return say(
          session,
          `Welcome back, ${c.name.split(' ')[0]} 🙏 You're already booked — ${active.ref}, ${active.seats} seats on ${dayLabel(active.date)} at ${t12(active.time)}, ${money(active.amount)} payable at the counter.\n\nHas anything changed?`,
          [`Make it ${active.seats + 3} people`, 'What should we bring?', 'Talk to a person']
        );
      }
      if (c?.memory?.activityId) {
        session.resumeOffer = { ...c.memory };
        const m = c.memory;
        return say(
          session,
          `Welcome back, ${c.name.split(' ')[0]} 🙏 Last time we spoke about ${store.activity(m.activityId).short} for ${m.seats} on ${dayLabel(m.date)}. Your details are still saved here — shall we carry on from there?`,
          ['Yes, same plan', 'Start something new']
        );
      }
      return say(session, `Welcome back, ${c.name.split(' ')[0]} 🙏 What can I check for you today?`, [
        'Rafting this Saturday',
        'Paragliding',
      ]);
    }

    // merge what was just said into the draft
    if (e.activityId) {
      if (d.activityId && d.activityId !== e.activityId) {
        d.slotId = null;
        d.safetyAsked = false;
        d.safetyOk = null;
        session.safety = {};
      }
      d.activityId = e.activityId;
    }
    if (e.date) {
      if (d.date && d.date !== e.date) d.slotId = null;
      d.date = e.date;
      session.asked = null;
    }
    if (e.seats) {
      d.seats = e.seats;
      session.asked = null;
    }
    if (e.safety) Object.assign(session.safety, e.safety);
    if (session.asked === 'safety' && e.no) session.safety.allClear = true;

    // short answers to "how many?"
    if (!d.seats && session.asked === 'seats') {
      const t = low.trim();
      if (/^\d{1,2}$/.test(t)) d.seats = Number(t);
      else if (NW[t]) d.seats = NW[t];
    }
    // short answer to "name?"
    if (session.asked === 'name' && !d.name && !e.name && text.length <= 40 && /^[a-z][a-z .'-]*$/i.test(text.trim())) {
      d.name = titleCase(text.trim());
      session.asked = null;
    }
    // short answer to "phone?"
    if (!d.phone && session.asked === 'phone' && /\d/.test(text)) {
      const digits = text.replace(/\D/g, '');
      if (digits.length >= 10) d.phone = digits.slice(-10);
      else
        return say(session, `That looks short — I need a 10-digit mobile number so the desk can reach you if the river changes.`, []);
    }

    // things only a person should own
    const wantsHuman =
      /\b(refund|money back|complaint|complain|injur|accident|lawyer|manager|senior|human|real person|someone real|call me back|corporate|company outing|office outing|gst invoice|invoice|consolidated bill|bulk)\b/.test(
        low
      );
    if (wantsHuman) {
      const enq = store.escalate({
        customerId: session.customerId,
        name: d.name,
        phone: d.phone,
        activityId: d.activityId,
        date: d.date,
        seats: d.seats,
        summary: text.slice(0, 160),
        reason: 'Hosted by a person',
      });
      return say(
        session,
        `This one needs a person, not me. I've put it on the desk screen with your details${d.phone ? ` and your number` : ''} — ${enq ? 'the desk lead' : 'someone'} will reply within the hour on busy days.\n\nI can still check seats, prices or safety rules while you wait.`,
        ['Rafting this Saturday', 'Talk to a person']
      );
    }

    if (d.seats && d.seats > 12) {
      store.escalate({
        customerId: session.customerId,
        name: d.name,
        phone: d.phone,
        activityId: d.activityId,
        date: d.date,
        seats: d.seats,
        summary: `Group of ${d.seats}${d.activityId ? ` for ${store.activity(d.activityId).short}` : ''} — needs a group quote.`,
        reason: 'Group over 12',
      });
      return say(
        session,
        `A group of ${d.seats} needs our group desk — one consolidated quote, and a GST invoice if the office needs it. I've passed your number on; they call back within the hour on weekdays.\n\nFor reference, 10+ seats gets 15% off. Want me to hold a smaller block in the meantime?`,
        ['6 seats instead', 'Talk to a person']
      );
    }

    // a direct rules question, answered from the activity's limits
    const ruleQ =
      /\b(can (?:my|our|a|he|she|they|we|i)\b|is it safe|safe for|allowed|age limit|minimum age|weight limit|how old|pregnan\w*|heart|asthma|years? old|\d+\s*kg)\b/.test(
        low
      );
    const ruleAct = store.activity(d.activityId);
    if (!d.safetyAsked && ruleQ && ruleAct && (session.safety.age != null || session.safety.weight != null || e.safety)) {
      const verdict = evaluate(ruleAct, session.safety);
      if (verdict?.status === 'fail') return decline(session, ruleAct, verdict);
      const age = session.safety.age;
      const weight = session.safety.weight;
      if (age != null || weight != null) {
        const notes = [];
        if (age != null) notes.push(`${age} is inside the ${ruleAct.minAge}+ rule${age < 18 ? ', and a guardian needs to be at the counter to sign' : ''}`);
        if (weight != null) notes.push(`${weight} kg is inside the weight limit`);
        return say(
          session,
          `For ${ruleAct.short}:\n${ruleAct.rules}\n\n${notes.join('. ')}.\n\nWant me to check seats?`,
          [`${ruleAct.short} seats`, 'Talk to a person']
        );
      }
    }

    // approved desk answers
    if (/\?/.test(text) || /^(do|does|is|are|can|what|how|where|when|which|kitna|kitne|kya|kab)\b/.test(low.trim())) {
      const faq = store.matchFaq(text);
      if (faq) {
        return say(session, `${faq.a}\n\nThat's the desk's approved answer, not my guess.`, [
          'Rafting this Saturday',
          'Talk to a person',
        ]);
      }
    }

    // genuinely unknown: log it, do not improvise
    const meaningful = e.activityId || e.date || e.seats || e.time || e.timePref || e.phone || e.name || e.safety;
    if (!meaningful && /\?/.test(text)) {
      store.addUnanswered({
        question: text,
        customerId: session.customerId,
        name: d.name || session.customerName,
        phone: d.phone || '',
        context: d.activityId ? store.activity(d.activityId).short : 'General',
      });
      return say(
        session,
        `I don't want to guess on that. I've put it in front of the desk — they'll confirm here within the hour.\n\nWhile we wait, I can check seats, prices or safety rules for rafting, bungee, paragliding and the family float.`,
        ['Rafting this Saturday', 'Bungee rules']
      );
    }

    if (session.bookingId) return handlePostBooking(session, e, low);

    // ---- the booking funnel ------------------------------------------------
    if (!d.activityId) return askActivity(session);
    const act = store.activity(d.activityId);
    if (!d.seats) return askSeats(session, act);
    if (!d.date) return askDate(session, act, d.seats);
    if (!store.days.includes(d.date)) {
      return say(session, `I can only see the next 10 days, up to ${dayLabel(store.days[9])}. Which of those works?`, store.days.slice(0, 4).map(dayLabel));
    }

    // Safety is checked as soon as the facts are known, whatever the customer said first.
    const early = evaluate(act, session.safety);
    if (early?.status === 'human') {
      store.escalate({
        customerId: session.customerId,
        name: d.name,
        phone: d.phone,
        activityId: act.id,
        date: d.date,
        seats: d.seats,
        summary: `${early.reason} declared for ${act.short} — needs clearance from the desk, not a chat.`,
        reason: early.reason,
      });
      return say(
        session,
        `Because of the ${early.reason.toLowerCase()}, I can't put anyone on ${act.short} today — that needs clearance from the desk, not a chat window.\n\nI've flagged it with your number; someone will call you. If the rest of the group wants to go ahead, I can hold their seats separately.`,
        ['Book the rest of the group', 'Talk to a person']
      );
    }
    if (early?.status === 'fail') return decline(session, act, early);

    const open = store
      .slotsFor(act.id, d.date)
      .filter((s) => s.status === 'open' && store.seatsLeft(s) >= d.seats);

    if (d.slotId) {
      const cur = store.slot(d.slotId);
      if (!cur || cur.status !== 'open' || cur.date !== d.date || cur.activityId !== act.id || store.seatsLeft(cur) < d.seats)
        d.slotId = null;
    }
    if (!d.slotId) {
      const picked = pickSlot(open, e.time) || pickSlot(open, e.timePref);
      if (picked) d.slotId = picked.id;
      else if (e.time || e.timePref) {
        const wish = store
          .slotsFor(act.id, d.date)
          .find((s) => (e.time && s.time === e.time) || (e.timePref && pickSlot([s], e.timePref)));
        if (wish) {
          session.asked = 'slot';
          if (!open.length) return noSlots(session, act);
          return say(
            session,
            `${dayLabel(d.date)} ${t12(wish.time)} can't take ${d.seats} — ${wish.status === 'cancelled' ? 'that slot is cancelled' : `only ${store.seatsLeft(wish)} seats left`}. I won't overbook it.\n\nOpen times: ${open.map((s) => t12(s.time)).join(', ')}.`,
            open.slice(0, 4).map((s) => t12(s.time))
          );
        }
      }
    }
    if (!d.slotId) return open.length ? offerSlots(session, act, open) : noSlots(session, act);

    const slotObj = store.slot(d.slotId);
    const verdict = evaluate(act, session.safety);
    if (verdict?.status === 'guardian' && !d.guardianAsked) {
      d.guardianAsked = true;
      return say(session, `One more thing: anyone under 18 needs a parent or guardian at the counter to sign the waiver. Will that be possible?`, [
        'Yes, a parent will be there',
        'No',
      ]);
    }
    if (d.guardianAsked && d.guardianOk === undefined) {
      if (e.yes) d.guardianOk = true;
      else if (e.no) {
        return say(
          session,
          `Without a guardian present I can't book a minor — that's the rule at the counter, not mine. The adults in the group can still go ahead.`,
          ['Book the adults', 'Talk to a person']
        );
      }
    }
    if (!verdict && !d.safetyAsked) return askSafety(session, act);

    if (!d.name) {
      session.asked = 'name';
      const q = quoteFor(act, d.seats, d.date);
      return say(
        session,
        `${dayLabel(d.date)} · ${t12(slotObj.time)} · ${d.seats} seat${d.seats === 1 ? '' : 's'} · ${money(q.total)} total.\n\nName for the booking?`,
        []
      );
    }
    if (!d.phone) {
      session.asked = 'phone';
      return say(session, `Thanks ${d.name.split(' ')[0]}. Best 10-digit mobile number for the booking?`, []);
    }

    const result = store.book({
      customerId: session.customerId,
      name: d.name,
      phone: d.phone,
      activityId: act.id,
      slotId: d.slotId,
      seats: d.seats,
      transcript: session.history,
      safety: session.safety,
    });
    if (!result.ok) {
      d.slotId = null;
      const still = store.slotsFor(act.id, d.date).filter((s) => s.status === 'open' && store.seatsLeft(s) >= d.seats);
      if (!still.length) return noSlots(session, act);
      return say(
        session,
        `Those seats went while we were talking — I won't book over the limit. Open times now: ${still.map((s) => t12(s.time)).join(', ')}.`,
        still.slice(0, 4).map((s) => t12(s.time))
      );
    }

    session.bookingId = result.booking.id;
    d.name = result.booking.name;
    d.phone = result.booking.phone;
    const safetyNote =
      session.safety.age != null && session.safety.age < 18
        ? `\n\nGuardian must be present for ${session.safety.age}-year-old — noted on the desk screen.`
        : '';
    return say(
      session,
      `Booked ✅ ${result.booking.ref}\n\n${d.seats} seats · ${act.name}\n${dayLabel(slotObj.date)} · ${t12(slotObj.time)} — report 20 minutes early\n\n${priceLines(result.quote)}\n\nPay at the counter, cash or UPI. Carry a photo ID.${safetyNote}\n\nI've taken ${d.seats} seats off the shelf — the desk screen already shows your booking.`,
      ['What should we bring?', `Make it ${d.seats + 3} people`, 'Talk to a person']
    );
  }

  return { newSession, respond, sessions, get: (id) => sessions.get(id) };
}
