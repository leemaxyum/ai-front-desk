// Mock inventory + CRM for one made-up adventure operator (concept data, no real business).
const pad = (n) => String(n).padStart(2, '0');

export const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDaysISO = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoLocal(d);
};
export const isWeekend = (iso) => [0, 6].includes(new Date(`${iso}T12:00:00`).getDay());
// Resolved per call: a Workers isolate evaluates module scope before its
// clock is usable, so a module-level date can read as 1970-01-01.
// The desk runs in Rishikesh, so the calendar day is IST, not the host's UTC day.
export const todayISO = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export const money = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
export const dayLabel = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const t12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${m ? ':' + pad(m) : ''}${ap}`;
};

export const ACTIVITIES = [
  {
    id: 'rafting-16',
    name: 'White Water Rafting · 16 km',
    short: 'Rafting 16 km',
    price: 1499,
    weekendSurcharge: 150,
    minAge: 12,
    maxAge: null,
    minWeight: null,
    maxWeight: 120,
    capacity: 24,
    times: ['07:00', '10:00', '13:00', '16:00'],
    duration: '3.5 hrs',
    grade: 'Grade III',
    includes: ['Certified guide + safety kayak', 'Helmet, life jacket, paddle', 'Changing room and hot chai'],
    rules: 'Ages 12+. Max weight 120 kg. Not for pregnant guests or anyone with a heart condition.',
  },
  {
    id: 'rafting-family',
    name: 'Family Float · 9 km',
    short: 'Family Float 9 km',
    price: 999,
    weekendSurcharge: 0,
    minAge: 6,
    maxAge: 65,
    minWeight: null,
    maxWeight: 110,
    capacity: 20,
    times: ['09:30', '12:30'],
    duration: '2 hrs',
    grade: 'Grade I–II',
    includes: ['Guide + safety kayak', 'Kids life jackets', 'Flat water, no big rapids'],
    rules: 'Ages 6 to 65. Max weight 110 kg. Children under 12 must sit with an adult.',
  },
  {
    id: 'bungee',
    name: 'Bungee Jump · 83 m',
    short: 'Bungee 83 m',
    price: 3500,
    weekendSurcharge: 250,
    minAge: 12,
    maxAge: null,
    minWeight: 40,
    maxWeight: 110,
    capacity: 12,
    times: ['09:00', '11:00', '14:00'],
    duration: '45 min',
    grade: 'India’s highest fixed-platform jump',
    includes: ['Harness + double safety check', 'Jump certificate', 'Locker for phone and wallet'],
    rules: 'Ages 12+. Weight 40–110 kg. Under 18 needs a guardian present to sign the waiver.',
  },
  {
    id: 'paragliding',
    name: 'Paragliding · 20 min flight',
    short: 'Paragliding',
    price: 2800,
    weekendSurcharge: 200,
    minAge: 10,
    maxAge: 70,
    minWeight: null,
    maxWeight: 100,
    capacity: 10,
    times: ['08:00', '12:00', '15:30'],
    duration: '1.5 hrs incl. briefing',
    grade: 'Tandem, 20 minute flight',
    includes: ['Tandem pilot', 'Harness + helmet', 'GoPro footage optional'],
    rules: 'Ages 10 to 70. Max weight 100 kg. Under 18 needs a guardian present.',
  },
];

export function quoteFor(activity, seats, date) {
  const weekend = isWeekend(date);
  const base = activity.price * seats;
  const surcharge = weekend ? activity.weekendSurcharge * seats : 0;
  const pct = seats >= 10 ? 0.15 : seats >= 6 ? 0.1 : 0;
  const discount = Math.round((base + surcharge) * pct);
  const total = base + surcharge - discount;
  return {
    seats,
    base,
    surcharge,
    weekend,
    discountPct: pct,
    discount,
    total,
    perSeat: Math.round(total / seats),
  };
}

function rnd(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export function createStore() {
  const TODAY = todayISO();
  const days = Array.from({ length: 10 }, (_, i) => addDaysISO(TODAY, i));
  const saturday = days.find((d) => new Date(`${d}T12:00:00`).getDay() === 6) || days[1];

  const operator = {
    id: 'ganga-rush',
    name: 'Ganga Rush Adventures',
    city: 'Rishikesh',
    concept: true,
    tagline: 'Rafting, bungee and paragliding · Brahmapuri, Rishikesh',
    deskHours: '7:00 am – 7:00 pm',
    whatsapp: '+91 96500 00000 (demo number)',
    staffOnDesk: 2,
  };

  const slots = [];
  for (const date of days) {
    for (const a of ACTIVITIES) {
      for (const time of a.times) {
        const weekend = isWeekend(date);
        const load = weekend
          ? 0.28 + rnd(`${a.id}${date}${time}`) * 0.55
          : 0.03 + rnd(`${a.id}${date}${time}`) * 0.3;
        slots.push({
          id: `${a.id}|${date}|${time}`,
          activityId: a.id,
          date,
          time,
          capacity: a.capacity,
          taken: Math.min(a.capacity, Math.floor(a.capacity * load)),
          status: 'open',
        });
      }
    }
  }

  const customers = [];
  const bookings = [];
  const enquiries = [];
  const unanswered = [];
  const followUps = [];
  const outbox = [];
  let enquirySeq = 0;
  let questionSeq = 0;
  let followUpSeq = 0;

  const faqs = [
    {
      id: 'f1',
      q: 'Do you provide life jackets and helmets?',
      tags: ['life', 'jacket', 'jackets', 'helmet', 'helmets', 'equipment', 'gear', 'safety'],
      a: 'Yes. Life jacket, helmet and paddle are included in every rafting seat, and the size is checked at the briefing. Bungee and paragliding harnesses are checked twice before every jump.',
      approvedBy: 'Desk',
    },
    {
      id: 'f2',
      q: 'Is parking available?',
      tags: ['parking', 'park', 'car', 'cars', 'bike', 'scooter', 'scooters'],
      a: 'Free parking for cars and bikes at the Brahmapuri office. On Saturdays it fills by 9:30 am, so come 20 minutes before your slot.',
      approvedBy: 'Desk',
    },
    {
      id: 'f3',
      q: 'What happens if it rains?',
      tags: ['rain', 'rains', 'weather', 'monsoon', 'storm', 'cloud'],
      a: 'Light rain does not stop rafting. If the river level is unsafe we cancel the slot, and you get a free move to the next slot or a full refund — your choice, no deduction.',
      approvedBy: 'Desk',
    },
    {
      id: 'f4',
      q: 'Can we pay at the counter?',
      tags: ['pay', 'payment', 'cash', 'upi', 'counter', 'online', 'advance'],
      a: 'Cash or UPI at the counter, no card surcharge. I hold your seats for 30 minutes without payment; after that they go back to the shelf.',
      approvedBy: 'Desk',
    },
  ];

  const activity = (id) => ACTIVITIES.find((a) => a.id === id);
  const slot = (id) => slots.find((s) => s.id === id);
  const seatsLeft = (s) => Math.max(0, s.capacity - s.taken);
  const slotsFor = (activityId, date) =>
    slots
      .filter((s) => s.activityId === activityId && s.date === date)
      .sort((a, b) => a.time.localeCompare(b.time));
  const availableSeats = (activityId, date) =>
    slotsFor(activityId, date)
      .filter((s) => s.status === 'open')
      .reduce((n, s) => n + seatsLeft(s), 0);
  const quote = (activityId, seats, date) => quoteFor(activity(activityId), seats, date);

  function createEnquiry(data) {
    const e = {
      id: `e${++enquirySeq}`,
      createdAt: Date.now(),
      createdOn: data.createdOn || TODAY,
      customerId: null,
      name: 'Guest',
      phone: '',
      channel: 'WhatsApp',
      activityId: null,
      slotId: null,
      date: null,
      time: null,
      seats: 0,
      amount: 0,
      status: 'open',
      owner: 'ai',
      promised: '',
      open: '',
      transcript: [],
      ...data,
    };
    enquiries.push(e);
    return e;
  }

  function ensureCustomer(name, phone) {
    const clean = String(phone || '').replace(/\D/g, '').slice(-10);
    let c = customers.find((x) => x.phone === clean);
    if (!c) {
      c = {
        id: `c${customers.length + 1}`,
        name: name || 'Guest',
        phone: clean,
        firstSeen: TODAY,
        lastSeen: TODAY,
        memory: null,
        prefs: [],
        open: [],
        channel: 'WhatsApp',
      };
      customers.push(c);
    } else if (name && c.name === 'Guest') {
      c.name = name;
    }
    return c;
  }

  function seedCustomer({ name, phone, memory, prefs = [], open = [] }) {
    const c = {
      id: `c${customers.length + 1}`,
      name,
      phone,
      firstSeen: addDaysISO(TODAY, -6),
      lastSeen: TODAY,
      memory,
      prefs,
      open,
      channel: 'WhatsApp',
    };
    customers.push(c);
    return c;
  }

  function seedBooking(customer, activityId, date, time, seats, status = 'confirmed') {
    const s = slots.find((x) => x.activityId === activityId && x.date === date && x.time === time);
    if (!s) return null;
    s.taken = Math.min(s.capacity, s.taken + seats);
    const q = quoteFor(activity(activityId), seats, date);
    const b = {
      id: `b${bookings.length + 1}`,
      ref: `GR-${1041 + bookings.length}`,
      customerId: customer.id,
      name: customer.name,
      phone: customer.phone,
      activityId,
      slotId: s.id,
      date,
      time,
      seats,
      amount: q.total,
      status,
      channel: 'WhatsApp',
      createdAt: Date.now() - 3 * 3600 * 1000,
    };
    bookings.push(b);
    return b;
  }

  // ---- seeded Saturday ----------------------------------------------------
  const rhea = seedCustomer({
    name: 'Rhea Kapoor',
    phone: '9811022114',
    memory: { activityId: 'rafting-16', date: saturday, seats: 6, note: 'Group of 6 friends from Delhi' },
    prefs: ['Prefers morning slots', 'Asked about GoPro rental'],
    open: ['Is the GoPro camera rental included in the rafting price?'],
  });
  const rheaBooking = seedBooking(rhea, 'rafting-16', saturday, '13:00', 6);
  createEnquiry({
    customerId: rhea.id,
    name: rhea.name,
    phone: rhea.phone,
    activityId: 'rafting-16',
    slotId: rheaBooking?.slotId || null,
    date: saturday,
    time: '13:00',
    seats: 6,
    amount: rheaBooking?.amount || 0,
    status: 'booked',
    promised: `6 seats · ${dayLabel(saturday)} ${t12('13:00')} · ${money(rheaBooking?.amount || 0)}`,
    open: 'GoPro rental question — desk to confirm',
    transcript: [
      { role: 'customer', text: '6 of us for rafting this Saturday, 1 pm' },
      {
        role: 'assistant',
        text: 'Booked — 6 seats at 1 pm. Total ₹8,905 with the 10% group discount. Pay at the counter.',
      },
    ],
  });

  const vikram = seedCustomer({
    name: 'Vikram Nair',
    phone: '9873044112',
    memory: { activityId: 'bungee', date: saturday, seats: 2, note: 'Booked 2 jumps, coming from Haridwar' },
    prefs: ['Wants the jump video'],
  });
  const vikramBooking = seedBooking(vikram, 'bungee', saturday, '11:00', 2);
  createEnquiry({
    customerId: vikram.id,
    name: vikram.name,
    phone: vikram.phone,
    activityId: 'bungee',
    slotId: vikramBooking?.slotId || null,
    date: saturday,
    time: '11:00',
    seats: 2,
    amount: vikramBooking?.amount || 0,
    status: 'booked',
    promised: `2 seats · ${dayLabel(saturday)} ${t12('11:00')} · ${money(vikramBooking?.amount || 0)}`,
    open: '',
    transcript: [
      { role: 'customer', text: 'bungee for 2 on saturday, 11 am' },
      { role: 'assistant', text: 'Booked — 2 bungee seats at 11:00. Carry a photo ID.' },
    ],
  });

  const kunal = seedCustomer({
    name: 'Kunal Shah',
    phone: '9920117845',
    memory: { activityId: 'paragliding', date: saturday, seats: 3, note: 'Asked about pickup from Tapovan' },
    prefs: ['Wants pickup from Tapovan'],
  });
  const kunalBooking = seedBooking(kunal, 'paragliding', saturday, '08:00', 3);
  createEnquiry({
    customerId: kunal.id,
    name: kunal.name,
    phone: kunal.phone,
    activityId: 'paragliding',
    slotId: kunalBooking?.slotId || null,
    date: saturday,
    time: '08:00',
    seats: 3,
    amount: kunalBooking?.amount || 0,
    status: 'booked',
    promised: `3 seats · ${dayLabel(saturday)} ${t12('08:00')} · ${money(kunalBooking?.amount || 0)}`,
    open: 'Wants pickup from Tapovan — desk to confirm ₹300 cab',
    transcript: [{ role: 'customer', text: 'paragliding for 3, saturday morning' }],
  });

  const aditya = seedCustomer({
    name: 'Aditya Rao',
    phone: '9765540091',
    memory: { activityId: 'rafting-16', date: TODAY, seats: 4, note: 'Group of 4, one guest over the weight limit' },
    prefs: [],
    open: ['Wants to know if the 130 kg guest can raft'],
  });
  createEnquiry({
    customerId: aditya.id,
    name: aditya.name,
    phone: aditya.phone,
    activityId: 'rafting-16',
    date: TODAY,
    time: '13:00',
    seats: 4,
    amount: 0,
    status: 'open',
    promised: '',
    open: 'One guest ~130 kg — over the 120 kg limit. Offered Family Float, awaiting reply.',
    transcript: [
      { role: 'customer', text: 'we are 4, rafting today 1 pm. one of us is 130 kg' },
      {
        role: 'assistant',
        text: 'I can’t confirm 130 kg on the 16 km raft — the limit is 120 kg. The Family Float has a 110 kg limit too, so the desk lead needs to look at options. Flagged for a callback.',
      },
    ],
  });

  const nehaQ = {
    id: `q${++questionSeq}`,
    question: 'Can a 5-year-old come along on the raft while the rest of us paddle?',
    customerId: 'c5',
    name: 'Neha Bhatt',
    phone: '9810778866',
    context: 'Family Float · 9 km',
    askedAt: Date.now() - 40 * 60 * 1000,
    answered: false,
    answer: '',
  };
  unanswered.push(nehaQ);
  const neha = seedCustomer({
    name: 'Neha Bhatt',
    phone: '9810778866',
    memory: { activityId: 'rafting-family', date: saturday, seats: 4, note: 'Family with a 5-year-old' },
    prefs: [],
    open: [nehaQ.question],
  });
  nehaQ.customerId = neha.id;
  createEnquiry({
    customerId: neha.id,
    name: neha.name,
    phone: neha.phone,
    activityId: 'rafting-family',
    date: saturday,
    time: '09:30',
    seats: 4,
    amount: 0,
    status: 'needs_answer',
    promised: '',
    open: 'Asked whether a 5-year-old can ride along — waiting on desk policy.',
    transcript: [
      { role: 'customer', text: 'can a 5 year old come along on the raft while we paddle?' },
      {
        role: 'assistant',
        text: 'I don’t want to guess on a child’s safety. I’ve put this in front of the desk — they’ll confirm within the hour.',
      },
    ],
  });

  const fatima = seedCustomer({
    name: 'Fatima Sheikh',
    phone: '9898001234',
    memory: { activityId: 'rafting-16', date: saturday, seats: 14, note: 'Corporate offsite, needs GST invoice' },
    prefs: ['Needs GST invoice', 'Prefers 12:30 slot'],
  });
  createEnquiry({
    customerId: fatima.id,
    name: fatima.name,
    phone: fatima.phone,
    activityId: 'rafting-16',
    date: saturday,
    time: '12:30',
    seats: 14,
    amount: 0,
    status: 'escalated',
    owner: 'human',
    promised: '',
    open: 'Corporate group of 14 — wants 12:30 slot, GST invoice and one consolidated bill.',
    transcript: [
      { role: 'customer', text: '14 of us from office, need GST invoice and a 12:30 slot' },
      {
        role: 'assistant',
        text: 'Group bookings of 10+ and GST invoices go to our group desk. I’ve flagged it — someone will call you within the hour.',
      },
    ],
  });

  // Agent-held seats: two Saturday slots are genuinely full, so the AI has to say no.
  const fullRafting = slots.find((s) => s.activityId === 'rafting-16' && s.date === saturday && s.time === '10:00');
  if (fullRafting) fullRafting.taken = fullRafting.capacity;
  const fullBungee = slots.find((s) => s.activityId === 'bungee' && s.date === saturday && s.time === '11:00');
  if (fullBungee) fullBungee.taken = fullBungee.capacity;

  // Shape the demo Saturday: 7am and 1pm can take a group of six, 4pm is nearly gone.
  const tuning = { '07:00': 16, '13:00': 12, '16:00': 21 };
  for (const [time, taken] of Object.entries(tuning)) {
    const s = slots.find((x) => x.activityId === 'rafting-16' && x.date === saturday && x.time === time);
    if (s) s.taken = Math.min(s.capacity, taken);
  }

  // ---- operations ---------------------------------------------------------
  function remember(customerId, patch = {}) {
    const c = customers.find((x) => x.id === customerId);
    if (!c) return null;
    c.lastSeen = TODAY;
    if (patch.memory) c.memory = { ...(c.memory || {}), ...patch.memory };
    for (const p of patch.prefs || []) if (!c.prefs.includes(p)) c.prefs.push(p);
    for (const p of patch.open || []) if (!c.open.includes(p)) c.open.push(p);
    if (patch.closeOpen) c.open = c.open.filter((q) => q !== patch.closeOpen);
    return c;
  }

  function findByPhone(phone) {
    const clean = String(phone || '').replace(/\D/g, '').slice(-10);
    return customers.find((c) => c.phone === clean) || null;
  }
  function findByName(name) {
    const n = String(name || '').trim().toLowerCase();
    if (n.length < 3) return null;
    return customers.find((c) => c.name.toLowerCase() === n) || null;
  }
  const customer = (id) => customers.find((c) => c.id === id) || null;
  const booking = (id) => bookings.find((b) => b.id === id) || null;

  function book({ customerId, name, phone, activityId, slotId, seats, transcript = [], safety = {}, channel = 'WhatsApp' }) {
    const a = activity(activityId);
    const s = slot(slotId);
    if (!a || !s || s.status !== 'open') return { ok: false, reason: 'slot' };
    if (seatsLeft(s) < seats) return { ok: false, reason: 'capacity', left: seatsLeft(s) };
    s.taken += seats;
    const q = quoteFor(a, seats, s.date);
    const c = customerId ? customer(customerId) : ensureCustomer(name, phone);
    const b = {
      id: `b${bookings.length + 1}`,
      ref: `GR-${1041 + bookings.length}`,
      customerId: c.id,
      name: c.name,
      phone: c.phone,
      activityId,
      slotId,
      date: s.date,
      time: s.time,
      seats,
      amount: q.total,
      status: 'confirmed',
      channel,
      createdAt: Date.now(),
      safety,
    };
    bookings.push(b);
    remember(c.id, { memory: { activityId, date: s.date, seats } });
    const enquiry = createEnquiry({
      customerId: c.id,
      name: c.name,
      phone: c.phone,
      activityId,
      slotId,
      date: s.date,
      time: s.time,
      seats,
      amount: q.total,
      status: 'booked',
      owner: 'ai',
      promised: `${seats} seats · ${dayLabel(s.date)} ${s.time} · ${money(q.total)}`,
      open: '',
      transcript: transcript
        .filter((m) => m.role && m.text)
        .map((m) => ({ role: m.role, text: m.text })),
    });
    return { ok: true, booking: b, enquiry, quote: q, customer: c };
  }

  function adjustBooking(id, seats) {
    const b = booking(id);
    if (!b) return { ok: false, reason: 'missing' };
    const s = slot(b.slotId);
    const spare = seatsLeft(s) + b.seats;
    if (seats > spare) return { ok: false, reason: 'capacity', spare };
    s.taken = s.capacity - (spare - seats);
    b.seats = seats;
    const q = quoteFor(activity(b.activityId), seats, b.date);
    b.amount = q.total;
    remember(b.customerId, { memory: { seats } });
    const enq = enquiries.find((e) => e.slotId === b.slotId && e.customerId === b.customerId && e.status === 'booked');
    if (enq) {
      enq.seats = seats;
      enq.amount = q.total;
      enq.promised = `${seats} seats · ${dayLabel(b.date)} ${b.time} · ${money(q.total)}`;
    }
    return { ok: true, booking: b, quote: q };
  }

  function escalate({ customerId, name, phone, activityId, date, seats, summary, reason }) {
    const c = customerId ? customer(customerId) : phone ? ensureCustomer(name, phone) : null;
    const existing = enquiries.find(
      (e) => e.status === 'escalated' && c && e.customerId === c.id && !e.followUpDone
    );
    if (existing) {
      existing.open = summary;
      return existing;
    }
    return createEnquiry({
      customerId: c?.id || null,
      name: c?.name || name || 'Guest',
      phone: c?.phone || phone || '',
      activityId: activityId || null,
      date: date || null,
      seats: seats || 0,
      status: 'escalated',
      owner: 'human',
      open: summary,
      reason: reason || '',
    });
  }

  function addUnanswered({ question, customerId, name, phone, context }) {
    const existing = unanswered.find((q) => !q.answered && q.question.toLowerCase() === String(question).toLowerCase());
    if (existing) return existing;
    const q = {
      id: `q${++questionSeq}`,
      question,
      customerId: customerId || null,
      name: name || 'Guest',
      phone: phone || '',
      context: context || 'General',
      askedAt: Date.now(),
      answered: false,
      answer: '',
    };
    unanswered.push(q);
    const c = customerId ? customer(customerId) : null;
    if (c) remember(c.id, { open: [question] });
    const enq = createEnquiry({
      customerId: customerId || null,
      name: q.name,
      phone: q.phone,
      status: 'needs_answer',
      open: question,
      activityId: null,
      transcript: [{ role: 'customer', text: question }],
    });
    q.enquiryId = enq.id;
    return q;
  }

  function answerQuestion(id, answer, by = 'Desk') {
    const q = unanswered.find((x) => x.id === id);
    if (!q) return { ok: false };
    q.answered = true;
    q.answer = answer;
    q.answeredBy = by;
    q.answeredAt = Date.now();
    const faq = { id: `f${faqs.length + 1}`, q: q.question, tags: tokens(q.question), a: answer, approvedBy: by };
    faqs.push(faq);
    const enq = enquiries.find((e) => e.id === q.enquiryId);
    if (enq) {
      enq.status = 'open';
      enq.open = '';
      enq.promised = `Answered from desk: ${answer}`;
    }
    if (q.customerId) {
      remember(q.customerId, { closeOpen: q.question, prefs: [`Asked: ${q.question}`] });
      outbox.push({
        id: `o${outbox.length + 1}`,
        to: q.phone,
        name: q.name,
        kind: 'answer',
        message: `Hi ${q.name.split(' ')[0]}, about your question — "${q.question}" — ${answer}`,
        at: Date.now(),
      });
    }
    return { ok: true, faq };
  }

  const STOP = new Set(
    'do does is are was we the a an have has can i my for to of and it what if there any at on in with your our me us will be how much you this that'.split(' ')
  );
  function tokens(text) {
    return [...new Set(String(text).toLowerCase().match(/[a-z]{3,}/g) || [])].filter((w) => !STOP.has(w));
  }

  function matchFaq(text) {
    const words = tokens(text);
    if (!words.length) return null;
    let best = null;
    let bestScore = 0;
    for (const f of faqs) {
      const score = words.filter((w) => f.tags.includes(w)).length;
      if (score > bestScore) {
        best = f;
        bestScore = score;
      }
    }
    return bestScore >= 1 && best ? best : null;
  }

  function cancelSlot(slotId) {
    const s = slot(slotId);
    if (!s) return { ok: false };
    s.status = 'cancelled';
    const affected = bookings.filter((b) => b.slotId === slotId && b.status === 'confirmed');
    const totalSeats = affected.reduce((n, b) => n + b.seats, 0);
    const candidates = slotsFor(s.activityId, s.date).filter(
      (x) => x.id !== s.id && x.status === 'open' && seatsLeft(x) >= Math.max(1, totalSeats)
    );
    let target = candidates[0] || null;
    if (!target) {
      const nextDay = days[days.indexOf(s.date) + 1];
      target =
        slotsFor(s.activityId, nextDay).find((x) => x.status === 'open' && seatsLeft(x) >= Math.max(1, totalSeats)) || null;
    }
    for (const b of affected) {
      b.status = 'needs_reschedule';
      followUps.push({
        id: `fu${++followUpSeq}`,
        kind: 'slot_cancel',
        bookingId: b.id,
        name: b.name,
        phone: b.phone,
        seats: b.seats,
        fromSlotId: s.id,
        toSlotId: target?.id || null,
        done: false,
        at: Date.now(),
        message: target
          ? `Hi ${b.name.split(' ')[0]}, the river rose and we have to cancel the ${t12(s.time)} ${activity(s.activityId).short}. I can move your ${b.seats} seats to ${t12(target.time)} on ${dayLabel(target.date)} at no extra cost — reply YES and I'll confirm. — Ganga Rush`
          : `Hi ${b.name.split(' ')[0]}, the river rose and we have to cancel the ${t12(s.time)} slot. We are finding you another time — the desk will call you shortly. — Ganga Rush`,
      });
    }
    return { ok: true, slot: s, affected, target };
  }

  function restoreSlot(slotId) {
    const s = slot(slotId);
    if (!s) return { ok: false };
    s.status = 'open';
    return { ok: true, slot: s };
  }

  function moveAfterCancellation(fromSlotId) {
    const tasks = followUps.filter((f) => f.fromSlotId === fromSlotId && !f.done);
    if (!tasks.length) return { ok: false, reason: 'no tasks' };
    const target = slot(tasks[0].toSlotId);
    if (!target) return { ok: false, reason: 'no target' };
    const moved = [];
    for (const t of tasks) {
      if (seatsLeft(target) < t.seats) continue;
      const b = booking(t.bookingId);
      if (!b) continue;
      target.taken += t.seats;
      b.slotId = target.id;
      b.time = target.time;
      b.date = target.date;
      b.status = 'confirmed';
      t.done = true;
      moved.push(t);
      outbox.push({
        id: `o${outbox.length + 1}`,
        to: t.phone,
        name: t.name,
        kind: 'reschedule',
        message: `Confirmed — you are moved to ${t12(target.time)} on ${dayLabel(target.date)}. Same raft, same price. — Ganga Rush`,
        at: Date.now(),
      });
      const enq = enquiries.find((e) => e.slotId === fromSlotId && e.customerId === b.customerId);
      if (enq) {
        enq.slotId = target.id;
        enq.time = target.time;
        enq.promised = `Moved to ${t12(target.time)} after river cancellation · ${money(b.amount)}`;
      }
    }
    return { ok: true, target, moved };
  }

  function markFollowedUp(id) {
    const e = enquiries.find((x) => x.id === id);
    if (!e) return { ok: false };
    e.followUpDone = true;
    e.owner = e.owner === 'ai' ? 'ai' : 'human';
    return { ok: true };
  }

  function takeOver(id, who = 'Desk') {
    const e = enquiries.find((x) => x.id === id);
    if (!e) return { ok: false };
    e.owner = 'human';
    e.takenBy = who;
    return { ok: true };
  }

  function stats(date = TODAY) {
    const list = enquiries.filter((e) => e.createdOn === date);
    const booked = list.filter((e) => e.status === 'booked');
    return {
      enquiries: list.length,
      booked: booked.length,
      seats: booked.reduce((n, e) => n + e.seats, 0),
      revenue: booked.reduce((n, e) => n + e.amount, 0),
      escalated: list.filter((e) => e.status === 'escalated').length,
      openQuestions: unanswered.filter((q) => !q.answered).length,
      followUps: followUps.filter((f) => !f.done).length,
      needsHuman:
        list.filter((e) => e.status === 'escalated' || e.status === 'needs_answer').length +
        followUps.filter((f) => !f.done).length,
    };
  }

  return {
    operator,
    days,
    today: TODAY,
    saturday,
    activities: ACTIVITIES,
    slots,
    customers,
    bookings,
    enquiries,
    unanswered,
    followUps,
    outbox,
    faqs,
    activity,
    slot,
    seatsLeft,
    slotsFor,
    availableSeats,
    quote,
    book,
    booking,
    adjustBooking,
    remember,
    findByPhone,
    findByName,
    customer,
    escalate,
    addUnanswered,
    answerQuestion,
    matchFaq,
    cancelSlot,
    restoreSlot,
    moveAfterCancellation,
    markFollowedUp,
    takeOver,
    stats,
    ensureCustomer,
  };
}
