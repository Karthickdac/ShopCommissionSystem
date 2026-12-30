// Real Tamil voice preview via Sarvam Bulbul TTS. Tamil-recommended
// speakers ratan (male) / ishita (female) — shubh/priya are the Hindi
// picks and sounded like IVR in Tamil (Karthick, 2026-12-30). Never browser speechSynthesis — phones without a Tamil
// voice read the Tamil script in a robotic English voice.
//
// Two routes, first configured wins:
//  1. SARVAM_API_KEY in this app's env (Vercel) -> Sarvam REST directly.
//  2. Render voice-agent POST /tts-preview (key lives there), called
//     server-to-server with the VOICE_AGENT_SHARED_SECRET header.
// Secrets env-only; audio cached in-memory per script+voice.
import { createHash } from "crypto";
import type { CallTone, CallVoice } from "@shared/ai-collection-call";

// Legacy env values shubh/priya (old defaults in Render/Vercel) map to the
// Tamil picks so a deploy fixes the voice without an env edit; any other
// explicit speaker is honoured.
export const sarvamSpeaker = (voice: CallVoice, env: Record<string, string | undefined> = process.env as any) => {
  const v = voice === "male" ? env.SARVAM_TTS_VOICE_MALE : env.SARVAM_TTS_VOICE_FEMALE;
  if (voice === "male") return !v || v === "shubh" ? "ratan" : v;
  return !v || v === "priya" ? "ishita" : v;
};

// Conversational pace (Sarvam: 1.0 = natural, 1.1+ = IVR/news brisk).
export const sarvamPace = (tone: CallTone) => tone === "soft" ? 0.94 : tone === "scolding" ? 1.0 : 0.98;
export const sarvamPitch = (voice: CallVoice) => voice === "male" ? -0.05 : 0.0;

export function sarvamTtsBody(text: string, voice: CallVoice, tone: CallTone,
  env: Record<string, string | undefined> = process.env as any) {
  return {
    text: text.slice(0, 2500),
    target_language_code: "ta-IN",
    language_code: "ta-IN",
    model: env.SARVAM_TTS_MODEL || "bulbul:v3",
    speaker: sarvamSpeaker(voice, env),
    pace: sarvamPace(tone),
    pitch: sarvamPitch(voice),
    loudness: 1.05,
    temperature: 0.72,
    speech_sample_rate: 24000,
    output_audio_codec: "mp3",
    enable_preprocessing: true,
  };
}

/** https base of the voice agent from its wss:// URL, or null. */
export function voiceAgentHttpsBase(env: Record<string, string | undefined> = process.env as any): string | null {
  const ws = env.VOICE_AGENT_WS_URL || "";
  if (!ws.startsWith("wss://") || !env.VOICE_AGENT_SHARED_SECRET) return null;
  return `https://${ws.slice("wss://".length).replace(/\/.*$/, "")}`;
}

export function ttsPreviewRoute(env: Record<string, string | undefined> = process.env as any):
  "sarvam_direct" | "voice_agent" | "unconfigured" {
  if (env.SARVAM_API_KEY) return "sarvam_direct";
  if (voiceAgentHttpsBase(env)) return "voice_agent";
  return "unconfigured";
}

const cache = new Map<string, { audio: Buffer; at: number }>();
const CACHE_MAX = 40, CACHE_TTL_MS = 6 * 3600_000;

export async function synthesizeTamilPreview(args: {
  text: string; voice: CallVoice; tone: CallTone;
  fetchFn?: typeof fetch; env?: Record<string, string | undefined>;
}): Promise<{ audio: Buffer; contentType: string; speaker: string; route: string; cached: boolean }> {
  const env = args.env ?? (process.env as any);
  const fetchFn = args.fetchFn ?? fetch;
  const route = ttsPreviewRoute(env);
  if (route === "unconfigured")
    throw Object.assign(new Error(
      "Tamil voice preview not configured: set SARVAM_API_KEY, or VOICE_AGENT_WS_URL + VOICE_AGENT_SHARED_SECRET"),
      { status: 503 });
  const speaker = sarvamSpeaker(args.voice, env);
  const key = createHash("sha256").update(`${speaker}|${args.tone}|${args.text}`).digest("hex");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS)
    return { audio: hit.audio, contentType: "audio/mpeg", speaker, route, cached: true };

  let audio: Buffer;
  if (route === "sarvam_direct") {
    const res = await fetchFn("https://api.sarvam.ai/text-to-speech", {
      method: "POST", signal: AbortSignal.timeout(45_000),
      headers: { "Content-Type": "application/json", "api-subscription-key": env.SARVAM_API_KEY! },
      body: JSON.stringify(sarvamTtsBody(args.text, args.voice, args.tone, env)),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok || !body?.audios?.length)
      throw Object.assign(new Error(`Sarvam TTS failed (${res.status})`), { status: 502 });
    audio = Buffer.from(body.audios.join(""), "base64");
  } else {
    // Render free tier sleeps: first call may take ~1 min to wake.
    const res = await fetchFn(`${voiceAgentHttpsBase(env)}/tts-preview`, {
      method: "POST", signal: AbortSignal.timeout(90_000),
      headers: { "Content-Type": "application/json",
        "x-voice-agent-secret": env.VOICE_AGENT_SHARED_SECRET! },
      body: JSON.stringify({ text: args.text, voice: args.voice, tone: args.tone }),
    });
    if (!res.ok)
      throw Object.assign(new Error(`Voice agent TTS preview failed (${res.status})`), { status: 502 });
    audio = Buffer.from(await res.arrayBuffer());
  }
  if (audio.length < 1000)
    throw Object.assign(new Error("Tamil voice preview returned empty audio"), { status: 502 });
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { audio, at: Date.now() });
  return { audio, contentType: "audio/mpeg", speaker, route, cached: false };
}
