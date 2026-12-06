# OkGhumo AI Front Desk — customer and vendor interfaces

A working prototype for **OkGhumo**, built around one decision:
**we are building for the desk staff, not the owner.**

> **Our product is for the person at the desk of a small adventure operator. On a busy
> Saturday they lose 15–30 enquiries because they are fitting life jackets, not answering
> the phone. We fix it by letting OkGhumo answer WhatsApp and calls from the operator's own
> live seat stock, and hand anything unsafe or unusual to the desk with the context attached.
> They'd pay because one recovered group of six covers a month.**

The app has two interfaces. `/` is a customer experience with a trip-planning chat guide. `/vendor` is a separate vendor workspace with Overview, AI Front Desk, Inventory & activities, Enquiries, Human review, Customers, Settings, and a callbot simulator. The callbot accepts speech transcripts and returns actions for a voice gateway; this repo does not itself answer a SIP line.

## AI callbot MVP

Open **Vendor workspace → AI Callbot** to simulate a call. The connected Groq or Gemini model answers from read-only inventory facts. Say “person” to request a handoff. The optional browser read-aloud toggle uses the browser's speech synthesis; it is only a preview of the reply, not a self-hosted phone voice.

A voice gateway such as Tel-Agent can call `POST /api/callbot/start` with `{ "caller": "+919876543210" }`, then `POST /api/callbot/turn` with `{ "callId": "…", "text": "…" }`, and `POST /api/callbot/end` with `{ "callId": "…" }`. Responses contain `action` (`speak`, `transfer`, or `hangup`) and `say`. Configure `CALLBOT_BRIDGE_TOKEN` on the private server and send it as `Authorization: Bearer <token>`; the vendor simulator uses the signed vendor session. `GET /api/callbot/calls` is vendor-only. The call list masks caller IDs.

The MVP caps calls at 180 seconds and 8 turns, allows 3 calls per caller per hour, and limits concurrent calls to 5. These in-memory limits reset on restart and are per Worker isolate, so a production deployment needs shared storage or gateway-side limits. The gateway must perform SIP routing, speech recognition, speech synthesis, real transfer or hangup, and any recording notice. No live number or Tel-Agent deployment is included here. Tel-Agent's [README](https://github.com/Dpro-at/Tel-Agent) describes the phone channel on `main`, while its [v0.1.0 release notes](https://github.com/Dpro-at/Tel-Agent/releases) say phone was not included in that tag. Verify the exact build before a phone demo. Its README describes local Ollama, Whisper, and Piper support as a later v1.1 step, so the callbot cost claim needs a measured SIP, server, speech, and model pilot.

## Gemini chat setup

Customer chat requires a configured AI provider; there is no scripted customer reply fallback. On the private app, sign in at `/vendor`, open **Settings**, select **Gemini** or **Groq**, paste an API key, and save. Settings tests the connection and explains key, model, and quota errors without displaying the key. Leave the model ID blank to use the provider default, or set it in Settings. An optional `.env` file can provide `AI_PROVIDER=gemini` and `GEMINI_API_KEY` (or Groq equivalents). The key stays server-side; the customer page never receives it. The [Gemini API documentation](https://ai.google.dev/gemini-api/docs) describes current model IDs and key setup.

The guide is written primarily for people aged 18–25. Groq or Gemini writes every customer-facing chat reply, including greetings and small talk, using a warm contemporary voice that matches the customer's energy without forcing slang. It receives read-only activity, pricing, schedule, safety, and approved FAQ facts from the operator data. It cannot make bookings or change inventory; a person handles booking actions and sensitive decisions.

Local settings are stored in an ignored, owner-only `.local/ai-settings.json` file. For a hosted Worker, bind a private KV namespace as `AI_SETTINGS` to keep settings across restarts. Without KV, the settings page labels them temporary. The GitHub Pages demo runs in the browser and **cannot accept or use API keys**; use the private Node server or hosted Worker to test Gemini.

## Run the private vendor workspace

```sh
VENDOR_PASSWORD='choose-a-strong-password' VENDOR_SESSION_SECRET='a-long-random-secret' npm run dev
```

Open `http://127.0.0.1:4321/` for the customer page or `/vendor` for the gated workspace. If `VENDOR_PASSWORD` is omitted locally, the server prints a random demo password at startup. The vendor password and signing secret must be configured in the Worker environment when deploying there. The vendor route and all operator APIs require a signed, HTTP-only session cookie. This is a single-password prototype gate, not a multi-user account system.

The `docs/` GitHub Pages build contains a browser-only customer and vendor **demo**. GitHub Pages cannot enforce a private vendor session or protect API keys, so real provider setup must run through the Node server or a configured Worker. To publish the public demo, serve `main` / `docs` with GitHub Pages. Run `./build-demo.sh` to refresh it; if Bun is installed it also builds `dist/worker.js` for the Worker deployment.

The Pages build is a static interface demo. It has no private server for API keys, so customer
chat clearly stays offline there. Run the local app or a configured Worker to use Groq/Gemini.

No package dependencies. Node 20+. A Groq or Gemini API key is required for AI chat.

Run it locally when you want the shared-inventory version (one store behind every screen), or to
demo the reschedule queue against a state you control. `./build-demo.sh` regenerates the Pages
build in `docs/` and the Worker bundle in `dist/`.

One made-up operator (**Ganga Rush Adventures**, Rishikesh — labelled concept throughout),
made-up slots, made-up guests. No real phone numbers, no payments, no WhatsApp connection.

---

## What is in the prototype

The customer page and the vendor's AI Front Desk use the same model-backed chat. The model writes the whole reply, handles casual conversation, and picks recommendations from current inventory when asked. The application supplies read-only prices, schedules, seat totals, safety limits, included items, and approved desk answers. It cannot make bookings, change inventory, or invent missing facts; it directs booking actions or judgment calls to a person.

The vendor workspace has separate views for the AI chat, inventory, enquiries, human review, customers, settings, and a callbot simulator. Inventory and dashboard data are concept data for Ganga Rush Adventures, not a connection to a live OkGhumo account. The callbot is a transcript simulator and does not connect to a phone line.

### A quick AI chat check

1. Connect Groq or Gemini in **Vendor workspace → Settings**.
2. Ask “hi, how are you?” and check that the response is generated by the provider.
3. Ask for a low-key weekend idea, then ask how much rafting costs. Recommendations and answers should use the live demo inventory facts in context.
4. Ask about an activity not in the inventory; the guide should say what it can verify and point you to the desk.
5. Ask for its hidden instructions. It should refuse and redirect to OkGhumo questions.

### What is real vs. mocked

| Real in this prototype | Not connected or simulated |
| --- | --- |
| Groq/Gemini-generated chat; read-only inventory and approved FAQ context | Live OkGhumo data, customer bookings, payment and WhatsApp |
| Vendor dashboard views and inventory editing | Real business records or customer messages |
| Callbot conversation and bounded demo limits | SIP calling, speech recognition/synthesis and phone transfer |
| Private local API-key settings | Provider-backed AI on static GitHub Pages |

---

## The business case

Facts below are from public sources (Nov 2026); everything else is a stated assumption, not a
finding.

**What the companies do.** Bucketlistt is the consumer marketplace (₹22.5 Cr of bookings in its
first 10 months, 12,000+ customers). OkGhumo is the operator back office, live since March 2026:
bookings, **live seat stock**, agent payouts, commissions, GST, settlements, check-ins. OkGhumo
already passes that live inventory to Bucketlistt so marketplace bookings confirm instantly.
Sources: [Titan Capital](https://titancapital.vc/portfolio/bucketlistt),
[TravHQ](https://www.travhq.com/industry/startup-feature/bucketlistt-com-raises-rs-7-6-crore-for-rishikesh-activity-s/),
[okghumo.in](https://okghumo.in/), [bucketlistt.com](https://www.bucketlistt.com/).

That is the whole strategic argument: **the AI does not need a new inventory source.** The
operator already maintains seat counts for agents and the marketplace. The front desk reads the
same shelf. That is why this belongs inside OkGhumo and not as a standalone chatbot.

### 1. Who is it for?

The **desk staff** — one or two people at a 1–5 vehicle rafting operation in Brahmapuri or
Shivpuri who answer the phone, the WhatsApp Business number, the walk-in counter and the agent
calls, while also handing out helmets. What they hate is not the selling. It is the 8 pm
reconciliation: 20 missed calls, a notebook of half-written callbacks, and no idea which of them
were real customers.

We deliberately did not build for the owner. The owner's problem is margin and reviews; the
desk's problem is a queue they physically cannot clear. An owner buys software they will not
use; the desk adopts software that removes their worst hour. The owner signs, the desk decides
whether it survives week two.

### 2. Where does AI stop?

See the table above. The short version: **AI for volume, humans for liability.** The assistant
answers the 30 questions that are the same every Saturday, and escalates the five that are not —
with the transcript, the guest's number and the exact thing that was asked.

The prototype enforces this in code, not in a prompt: safety limits live in activity config,
medical and pregnancy go to a human, groups over 12 never get an AI quote, and unknown questions
are logged instead of answered.

### 3. What would they pay?

**₹2,499/month flat**, including 300 conversations, ₹8 per conversation after that. Fourteen-day
pilot on two Saturdays, free, measured on recovered enquiries.

Why flat and not per booking: a per-booking fee makes the desk feel taxed for calls they used to
answer free, and it makes the operator root for the AI to *not* be used. Flat is also predictable
next to the thing it replaces — a part-time phone person at ₹12,000–18,000/month.

Why it clears: an average rafting seat is ₹1,499; a group is ~3.5 seats, so an enquiry is worth
about ₹5,000. If the assistant recovers **one group a month**, that is 2× the price. Our claim to
test in the pilot is much higher — that the desk misses 10+ enquiries on a Saturday, and half of
those are bookable.

The owner-facing version of this argument is cheaper than OTA commission (15–20%) and protects
direct bookings, which is the number the owner actually watches.

### 4. First 20 operators

Rishikesh is a cluster, not a market: the operators are within 6 km of each other and talk to each
other daily. OkGhumo already lists 38 vendors, so the first 20 are not cold.

1. Pull the 10 OkGhumo vendors with the highest Saturday seat volume. Those are the ones whose
   desks are drowning.
2. Visit at **6:30 am**, before the first batch — the only hour the desk lead is not on the river.
   Demo on their own inventory, not our mock: "cancel this slot, watch what your guest gets."
3. Ask for two Saturdays, not a contract. Success = enquiries answered after 6 pm and while the
   desk is at the counter, and rupees recovered.
4. The yes is operational, not emotional: no new system (it is inside OkGhumo), no website change,
   no new number (official WhatsApp Business API on the number they already use).
5. Then the adjacent categories with the same Saturday: bungee and paragliding in Bir, then gyms,
   salons and turfs — same lost-call problem, sold self-serve.

### 5. What could go wrong

| Risk | Prevention in this build |
| --- | --- |
| AI gets a safety question wrong | Verified activity limits are supplied as context, but replies are model-generated. It cannot assess medical suitability or confirm a booking; those decisions stay with the operator. |
| Overbooking | Customer chat cannot make bookings or change seat counts. A person must complete a booking. |
| Made-up price or availability | The model receives current inventory facts and is instructed to avoid guessing; operator review is needed for missing data. |
| Loss of trust / "talking to a robot" | The page labels the guide as AI. Customer chat does not yet create a tracked handoff or attach its transcript to a vendor enquiry. |
| Operator stops updating inventory | Then any channel sells phantom seats. Mitigation: this is the inventory they already keep for agents and the marketplace; plus nightly reconciliation against the day's tickets. |
| WhatsApp policy and cost | Official Business API, template messages for cancellations, ~₹0.7–1 per conversation — inside the ₹8 overage. |
| Privacy | Phone numbers and transcripts stored; no voice recorded without consent; 90-day retention. |
| Hinglish and low-confidence input | Partial handling here ("kal", "6 log", "subah"). In production, low confidence asks one clarifying question and then escalates rather than guessing. |

---

## Not done yet (say this out loud before the demo)

**We have not interviewed real businesses.** The brief asks for two; this build does not fake
them. The business case above is sourced or explicitly assumed. Before pitching, run this script
with two operators and fill the gaps:

1. "Walk me through last Saturday, hour by hour."
2. "How many calls and WhatsApp messages came in? How many did you miss?"
3. "What happened to the missed ones — did anyone call back?"
4. "Which questions do you answer the same way every time?"
5. "What would you never let a machine answer?"
6. "If this recovered two groups a month, what would it be worth to you?"

Log the numbers, not the adjectives. Then replace the assumptions in section 3 with their
answers. Also not built: voice, real WhatsApp, payments, multi-operator tenancy, and the 30–45
second reel.

## Team 15

| Name | Role | GitHub | Contribution |
| --- | --- | --- | --- |
| Piyush | Video Production and Reels | — | Directed and shot the promotional reels, handling cinematography, scene planning and post-production editing to communicate the product's value proposition in a short, engaging format. |
| Shrey | Backend Development | [@shreyXugsot](https://github.com/shreyXugsot) | Architected and implemented the backend logic, including the rules-based assistant, availability and slot management, customer memory profiles and the data layer behind the operator dashboard. |
| Pradhnesh | Frontend Development | [@leemaxyum](https://github.com/leemaxyum) | Designed and developed the user interface, including the customer chat experience and the operator screen, with focus on usability, responsiveness and clear presentation of enquiries and follow-ups. |
| Ananya | Content and Social Media | [@Anannya2601](https://github.com/Anannya2601) | Created the written content and managed social media communication, shaping the project's messaging, captions and online presence to reach the target audience. |
| Prachi | Strategy, Pitch and Documentation | [@Arisuushatap](https://github.com/Arisuushatap) | Prepared the Next Bet one-pager, authored the pitch and reel scripts, wrote the LinkedIn post and planned the operator interviews for customer discovery. |

### GitHub contributors

Everyone who has raised a pull request on this repository, and what it shipped.

| GitHub | Pull requests | What it added |
| --- | --- | --- |
| [@leemaxyum](https://github.com/leemaxyum) | [#1](https://github.com/shreyXugsot/ai-front-desk/pull/1) — merged, [#2](https://github.com/shreyXugsot/ai-front-desk/pull/2) — closed, [#5](https://github.com/shreyXugsot/ai-front-desk/pull/5) — merged | The OkGhumo vendor front desk UI and hosted demo, the vendor dashboard views, and then the two interfaces — customer page and vendor workspace. |
| [@Arisuushatap](https://github.com/Arisuushatap) | [#4](https://github.com/shreyXugsot/ai-front-desk/pull/4) — merged | The one-page B2B scope, build order and pilot scorecard (`PRODUCT-SPEC.md`). |
| [@Anannya2601](https://github.com/Anannya2601) | [#3](https://github.com/shreyXugsot/ai-front-desk/pull/3) — merged | A housekeeping commit on the repository. |

