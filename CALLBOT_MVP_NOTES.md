# OkGhumo AI Call Agent — MVP Notes

## Goal

Add a low-cost, testable phone-agent path to the existing OkGhumo front desk. The call agent should answer routine adventure questions, help with booking enquiries, and hand calls to a person when needed. This is a hackathon MVP and does not claim phone service is free.

## What was added

- A vendor **AI Callbot** workspace view with a typed call simulator, optional browser read-aloud, recent call list, and a comparison against the supplied ₹9/min hosted estimate.
- A call-flow service in `lib/callbot.mjs` that uses the configured Groq or Gemini model for its opening greeting and every normal caller response, grounded in read-only operator facts.
- Server and Worker endpoints:
  - `POST /api/callbot/start` — start a simulated/gateway call.
  - `POST /api/callbot/turn` — submit a speech-to-text transcript and get the next response.
  - `POST /api/callbot/end` — end the call.
  - `GET /api/callbot/calls` — vendor-only call history and summary metrics.
- Replies return an action (`speak`, `transfer`, or `hangup`) and text for a voice gateway to speak.
- Optional `CALLBOT_BRIDGE_TOKEN` bearer authentication for a private SIP/voice gateway. The vendor UI uses the existing signed vendor session.
- Caller IDs are masked in vendor call history.
- Cost and abuse controls: 180 seconds per call, 8 caller turns, 3 calls per caller per hour, and 5 concurrent calls. The MVP keeps call state in memory.
- Documentation for the gateway handoff and the distinction between this call-flow MVP and a complete phone system.

## What is not connected yet

This repo does not receive SIP/RTP audio, run speech recognition (STT), synthesize a phone voice (TTS), or execute a real phone transfer/hangup. The simulator accepts typed transcripts. Browser speech synthesis is only a local preview. A SIP provider or PBX plus a voice gateway must bridge audio and call these endpoints before a real demo call works.

## Suggested call flow

1. Caller reaches a test number or a number forwarded to a SIP gateway.
2. Gateway sends the caller identity to `/api/callbot/start`.
3. Gateway performs STT and sends each recognized utterance to `/api/callbot/turn`.
4. Gateway speaks the returned `say` text when `action` is `speak`.
5. Gateway transfers to the configured human destination on `transfer`, or ends the call on `hangup`.
6. The gateway must provide any required recording notice and report actual telephony, STT, TTS, LLM, and server costs.

## Tel-Agent readiness notes

The current Tel-Agent README describes a SIP phone channel on its `main` branch. Its tagged v0.1.0 release notes say phone was not included in that release. The README describes local Ollama, Whisper, and Piper components as a v1.1 step, so confirm the exact build before choosing it for the live demo. Tel-Agent's AGPL-3.0 license also says network operators of modified versions must publish their modifications; review that before integrating a modified deployment.

References:

- [Tel-Agent repository](https://github.com/Dpro-at/Tel-Agent)
- [Tel-Agent releases](https://github.com/Dpro-at/Tel-Agent/releases)
- [Tel-Agent architecture and phone requirements](https://github.com/Dpro-at/Tel-Agent#architecture)
- [Tel-Agent specification](https://github.com/Dpro-at/Tel-Agent/blob/main/docs/SPEC.md)
- [Jio call-forwarding instructions](https://www.jio.com/help/faq/mobile/services/hd-voice/how-can-i-activate-call-forwarding-service/)

## Cost claim and pilot plan

The provided hosted estimate implies ₹9 per minute, so 100 minutes would be ₹900 before any other costs. The simulator displays this only as a comparison baseline; it is not measured savings. A fair pilot should compare:

- SIP number/trunk and call-forwarding charges.
- Server or GPU costs, including idle time.
- STT, LLM, and TTS usage.
- Actual answered minutes and typical/maximum call duration.
- Repeated, prank, abusive, and silent calls under the caps and handoff rules.

Start with a test number and demo inventory. Do not route a live business line until transfers, limits, latency, and costs have been measured.

## Verification performed

- Added tests for desk-rule answers, human transfer, ended-call behavior, duration and repeat limits, bridge-token access, masked caller IDs, and private call-history access.
- The full test suite passed: 22 tests.
- The demo build, JavaScript syntax checks, and `git diff --check` passed.
- A real provider check confirmed the locally saved Groq key works and generated a natural greeting. The local customer chat also generated a recommendation from the demo inventory and refused a prompt-extraction attempt.

## Files touched

- `lib/callbot.mjs`
- `server.mjs`
- `worker.mjs`
- `public/vendor.html`
- `public/app.js`
- `public/styles.css`
- `test/callbot.test.mjs`
- `test/vendor-gate.test.mjs`
- `README.md`
- `build-demo.sh`
- Generated `docs/` demo files
- `.env.example`

## Publishing status

The MVP was previously added to the fork branch `leemaxyum/ai-front-desk:codex/gemini-youth-chat`, based on `shreyXugsot/ai-front-desk`. The latest chatbot cleanup is now on that same branch.
