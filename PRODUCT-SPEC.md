# Product scope — what ships, in what order, and how the pilot is scored

One page. The prototype in this repo covers part of it (noted per milestone); this is the
scope the pilot is judged against.

**One line:** the AI front desk that answers every 7 am–8 pm enquiry from the operator's own
live seat stock and safety rules, never promises what isn't available, remembers every guest,
and puts one clean screen in front of the desk at 8 pm.

**Buyer:** the operator. **User:** the desk staff — the person fitting life jackets. Not a
consumer app, not a marketplace.

---

## The invariant

> The model writes sentences. It never writes a price, a seat count, or a yes.

Every number a guest sees comes from the inventory and activity config:

`availability(date, trip, pax)` · `price_quote(date, trip, pax, rung)` · `check_rules(trip, ages, weights)` ·
`place_hold(slot, pax, ttl)` · `confirm(hold, ref)`

If a check returns no, the answer is no — with the next open alternative attached. This is why
the **hold**, not the conversation, is the atomic unit, and it is the one thing a generic
WhatsApp bot over an LLM cannot copy in a weekend.

---

## Build order

### M0 — Rules and inventory truth (before code)
Per activity: minimum age, weight band, swim requirement, guide ratio, flow/monsoon closure
thresholds, season calendar, discount ladder and its floor, cancellation policy, deposit.
**Exit:** an operator reads the config and signs it. No assistant work before that.
The "correct no" is the product's most valuable output and can only come from this table.

### M1 — Capture (weeks 1–2)
Dedicated WhatsApp Business number per operator · missed call → auto-WhatsApp inside 60 s ·
WhatsApp, site form and DM into one thread per guest · Hindi/Hinglish voice notes transcribed
to intent · every enquiry stored as a lead with source and first-response time.
**Exit:** an enquiry at 7:04 am gets an answer at 7:04 am and exists as a lead.
**Test:** 50 enquiries back to back, ≥95% answered under 30 s, none dropped.

### M2 — Truth: availability, rules, holds (weeks 2–3)
Availability read from the seat stock OkGhumo already keeps for agents and the marketplace,
with one write path back on confirm · `place_hold` with a 10-minute TTL, capacity decremented,
auto-released and offered to the waitlist on expiry · rules return pass, fail-with-alternative,
or needs-human · **no-oversell guarantee**: capacity only ever moves on a hold or a confirm.
**Exit — the four hard scenarios:** two 11-year-olds against a 14 minimum → family float
offered · 6 grows to 9 mid-thread → re-quoted in one message · monsoon closure → affected
guests notified and re-offered before the desk wakes up · last two seats → the second caller is
told no and waitlisted in the same message.
**Test:** zero double-bookings over 200 simulated concurrent threads. Non-negotiable.

*Prototype status:* this repository now has an AI-authored chat layer grounded in read-only
inventory and approved desk answers. Booking actions, holds, and the waitlist are not exposed
to the customer model.

### M3 — Close and the 8 pm screen (weeks 3–4)
Payment (UPI) link bound to the hold, auto-released if it doesn't land · group mutation
re-quote (6→9, 6→4) as a first-class flow · waitlist with automatic first refusal on a
cancellation · one owner screen: leads caught and missed, live holds, money confirmed,
tomorrow's manifest, and the needs-a-human queue · an 8 pm WhatsApp message with the same six
numbers, so the owner never has to open anything.
**Exit:** the owner reads one message at 8 pm and knows what happened and what needs him.

*Prototype status:* the desk screen, reschedule queue, needs-a-human queue and customer memory
exist. Payments and the 8 pm push do not.

### M4 — Platform (weeks 4–6, under the pilot)
Multi-tenant org → activities → staff roles → per-org number and payment account · transcript
audit per lead (every state change, tool call and override) · WhatsApp 24-hour window with
approved template fallback · DPDP: consent at first message, retention policy, export and
delete, no card data stored.
**Exit:** a second operator is onboarded in a day without touching code.

---

## Pilot versus later

| | **Pilot — two Saturdays, 10 operators** | **Later, gated on the scorecard** |
| --- | --- | --- |
| Capture | WhatsApp, missed-call auto-reply, voice-note transcription, lead log | Instagram/Facebook DM, OTA lead ingestion, inbound voice |
| Truth | Availability read, rules, 10-min hold, no-oversell, waitlist | Channel-manager sync, dynamic pricing, guide allocation, weather API |
| Close | Payment link on hold, group mutation re-quote, cancellation + waitlist fill | Split payments, refund automation, corporate/GST billing |
| Owner | One screen + 8 pm message + needs-a-human queue | Trends, staff performance, cohort revenue, forecasting |
| Platform | Org, roles, audit, consent | Fleet analytics, benchmarking, white-label, OTA API |

**Not building:** consumer app, marketplace inventory, full CRM, free-form model pricing,
dashboards beyond the one screen, native app, languages beyond Hindi/Hinglish/English.

---

## Pilot scorecard

Measured per operator, weekly, from the product's own data — not from interviews.

**Tier 1 — does it work? (kill criteria)**

| Metric | Target | Kill if |
| --- | --- | --- |
| Oversell incidents | 0 | any single incident |
| Enquiries answered within 60 s | ≥90% | <70% |
| Wrong answers (30-transcript weekly audit) | ≤2% | >5% |
| Invented price or seat count | 0 | any single incident |

**Tier 2 — does it earn? (the argument being tested)**

| Metric | Target |
| --- | --- |
| Missed calls recovered into a live thread | ≥60% |
| Quote → booked conversion | ≥2× the operator's pre-pilot baseline |
| Recovered revenue per operator per month | ≥₹15,000 — roughly 6× the ₹2,499 price, clearing "one group of six covers a month" |
| Holds → confirmations | ≥50% |
| Group mutations handled without a human | ≥80% |

**Tier 3 — does it stick? (the renewal signal)**

| Metric | Target |
| --- | --- |
| Owner/staff override rate on AI answers | <10% and falling week on week |
| Needs-a-human queue size | falling after week 1 |
| Owner opens the 8 pm message | ≥6 of 7 nights |
| Desk still answering the same enquiry by hand | <20% |
| Would renew (asked at day 30) | ≥7 of 10 |

**The one number:** rupees recovered per operator per month, sourced from the ledger and
auditable line by line. Everything else is instrumentation for it.

---

## Two risks to design against now

1. **The operator's sheet is the source of truth, and it drifts.** Assume 2–5% between the
   sheet and the river. The hold plus an owner override that always beats the model, logged,
   is the mitigation.
2. **The 24-hour WhatsApp window breaks the 8 pm message.** Approved utility template at M4,
   not on launch day.

**Pilot success, in one sentence:** 10 operators, two Saturdays, zero oversells, ≥₹15k
recovered per operator per month, ≥7 of 10 would renew.
