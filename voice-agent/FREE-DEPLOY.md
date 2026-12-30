# Free hosting for the Pipecat voice agent (checked 30 Dec 2026)

## Recommendation: Railway Free first, Render Free fallback

Both are truly free with **no credit card**, run the existing `Dockerfile`,
give a public HTTPS domain (Plivo connects `wss://<domain>/voice-agent/stream`),
and support long WebSockets while awake. Both **sleep when idle** — acceptable
for outbound collection calls because SandhaiBook can **pre-warm** the agent
(`GET /health`, wait for 200) before telling Plivo to dial. Never dial cold:
Plivo's stream would time out during wake-up.

| Host | Free offer | Card | Sleep | Fit |
|---|---|---|---|---|
| **Railway Free** | $5 usage credit/month (raised from $1, Dec 2026), 1 vCPU / 0.5 GB per service, 1 project / 3 services, no custom domain. New accounts also get a 30-day $5 trial (2 vCPU / 1 GB). | No | Sleeps after ~5–10 min without outbound traffic | **Primary.** Credit covers a mostly-sleeping agent; usage is metered, so keep it asleep between batches. |
| **Render Free** | 512 MB / 0.1 CPU, 750 instance-hours/month, 5 GB bandwidth | No | Spins down after 15 min idle, ~1 min wake | **Fallback.** 0.1 CPU is tight for Pipecat + Silero VAD; test latency on owner call. |
| Northflank Sandbox | 2 services always-on, ~$20/mo resources | **Yes** (verification) | Never | Best free always-on, but card required. Upgrade path if card OK. |
| Oracle Always Free | ARM VM 2 OCPU / 12 GB, always-on | **Yes** (Indian cards often fail) | Never (idle reclaim possible) | Most powerful free, hardest signup. |
| Koyeb | 1 free service exists, but new accounts must start Pro $29/mo + card (Feb 2026 change) | Yes | Scale-to-zero 1 h | Not free for new users. |
| Fly.io | No free tier for new orgs; ~$2–4/mo smallest machine | Yes | Auto-stop | Paid. |
| Hugging Face Spaces | Docker Spaces now need PRO $9/mo | Yes | 48 h | Paid for Docker. |
| Pipecat Cloud | $0.01/active min (agent-1x), payment method required | Yes | Reserved = paid | Cheap paid, not free. |

512 MB caution: Pipecat + Silero VAD + Sarvam clients must fit. If the
container OOMs or voice latency is poor on Railway/Render free, the next step
is Northflank Sandbox (card, always-on) or Railway Hobby $5/mo — not a code
change, same Docker image.

## Railway steps (Karthick, ~5 min)

1. railway.com → Login with GitHub (Karthickdac). No card.
2. New Project → Deploy from GitHub repo → `ShopCommissionSystem`.
3. Service → Settings → Root Directory: `voice-agent`
   (build uses `voice-agent/Dockerfile` + `railway.json` healthcheck).
4. Service → Variables: add the env list below.
5. Service → Settings → Networking → Generate Domain.
   Note the domain, e.g. `sandhaibook-voice.up.railway.app`.
6. Set `VOICE_AGENT_PUBLIC_WS_URL=wss://<domain>/voice-agent/stream` in Railway.
7. In Vercel env add `VOICE_AGENT_WS_URL=wss://<domain>`,
   same `VOICE_AGENT_SHARED_SECRET`, `COLLECTION_CALL_WEBHOOK_SECRET` → redeploy.
8. Open `https://<domain>/health` — expect ok. Then owner test call.

## Render steps (fallback)

1. render.com → Sign up with GitHub. No card for free.
2. New → Blueprint → connect `ShopCommissionSystem`,
   Blueprint path `voice-agent/render.yaml`.
3. Fill the prompted secret env vars; deploy (plan: free).
4. Domain is `https://sandhaibook-voice-agent.onrender.com`;
   set `VOICE_AGENT_PUBLIC_WS_URL=wss://sandhaibook-voice-agent.onrender.com/voice-agent/stream`.
5. Same Vercel env step as Railway 7. Open `/health`, then owner test call.

## Env vars (agent service)

```
PLIVO_AUTH_ID=
PLIVO_AUTH_TOKEN=
SARVAM_API_KEY=
SARVAM_TTS_MODEL=bulbul:v3
SARVAM_TTS_VOICE_MALE=ratan
SARVAM_TTS_VOICE_FEMALE=ishita
SANDHAIBOOK_APP_URL=https://sandhaibook.vercel.app
VOICE_AGENT_SHARED_SECRET=   # same value in Vercel, generate a long random string
VOICE_AGENT_PUBLIC_WS_URL=wss://<domain>/voice-agent/stream
VOICE_LLM_REPHRASE=off
# PORT is injected by Railway/Render; bot.py already reads it.
```

Secrets go only into Railway/Render/Vercel env screens — never chat or git.

## Limitations to tell shops

- First call after idle needs pre-warm (~30–60 s); batch approval should
  warm the agent before dialling the first customer.
- One free instance = one/few concurrent calls; batches run sequentially.
- Free tiers are not production SLA; if calls become daily revenue work,
  move the same image to Northflank/Railway Hobby/VPS.
