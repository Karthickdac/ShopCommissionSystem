# SandhaiBook Voice Agent — Pipecat + Plivo WebSocket

Conversational Tamil collection calls. Plivo bidirectional audio streaming
→ Pipecat pipeline (Silero VAD barge-in → Sarvam Tamil STT → deterministic
guardrail conversation, optional sanitized LLM rephrase → Sarvam Tamil
male/female TTS) → Plivo. Outcomes/transcript/recording ref post back to
SandhaiBook; WhatsApp payment link is sent by SandhaiBook.

## Run on Hostinger VPS (Docker)
```bash
cd voice-agent
cp .env.example .env   # fill secrets on the VPS only
docker compose up -d --build
curl http://127.0.0.1:7860/health
```
Put TLS in front (Caddy example included) so Plivo can reach
`wss://voice.<domain>/voice-agent/stream`. Firewall: only 80/443 public;
7860 stays localhost-bound via compose.

## Plivo console steps (workspace: automystics, free trial, NUMBER + APP exist)
No CLI needed.
1. Plivo Console → **Voice → Applications** → open your existing APP.
2. **Answer URL**: `https://sandhaibook.vercel.app/api/collection-calls/voice/0`
   — placeholder only; SandhaiBook places outbound calls via API with a
   per-call signed answer URL, which overrides the app answer URL.
   Set **Answer Method = POST**. (For a pure inbound test this URL will
   reject unsigned calls — expected.)
3. **Hangup URL**: leave blank (SandhaiBook sets per-call hangup/ring
   status callbacks via API). If the console requires one, use
   `https://sandhaibook.vercel.app/api/health`.
4. **Phone Numbers → Purchased numbers** → your NUMBER → **Application**:
   select the APP above → Save. This links the number to the app.
5. Copy **Auth ID / Auth Token** from Console home (do not paste in chat).
   Trial note: trial accounts can usually call only verified numbers and
   may prepend a trial message — verify your own mobile first for the
   owner test call; KYC is approved for +918065584191; still do owner test call first.
6. Caller ID for outbound = **+918065584191** (KYC approved) — set as
   `COLLECTION_CALL_CALLER_ID=+918065584191` in Vercel env.

## Environment variables
Vercel (SandhaiBook): `COLLECTION_CALL_PROVIDER=plivo`,
`PLIVO_AUTH_ID`, `PLIVO_AUTH_TOKEN`, `COLLECTION_CALL_CALLER_ID=+918065584191`,
`VOICE_AGENT_WS_URL=wss://voice.<domain>`,
`VOICE_AGENT_SHARED_SECRET=<long random, same as VPS>`,
`COLLECTION_CALL_WEBHOOK_SECRET=<long random>`.
VPS `voice-agent/.env`: see `.env.example` (Plivo, Sarvam, optional LLM,
`SANDHAIBOOK_APP_URL`, same shared secret, public WS URL).

Without Plivo/agent env, SandhaiBook stays in **SIMULATION** (text-chat
simulator on the AI Call page). With Plivo but no agent WS URL, calls use
the XML Speak/GetDigits fallback. With both, answer XML returns
`<Stream bidirectional keepCallAlive mulaw>` to this agent.

## Guardrails
Shop approval before any call, calling hours + daily cap enforced in
SandhaiBook and re-checked at agent-context fetch, opt-out/wrong-number
never called again, balance only from SandhaiBook data, scolding tone is
firm but never abusive, anger de-escalates, promise is confirmed back,
dispute/escalation goes to owner, transcript + outcome saved per call.
