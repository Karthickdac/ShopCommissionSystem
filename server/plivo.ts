// Plivo adapter for AI Collection Call — pure helpers (unit-tested).
// Secrets are env-only (PLIVO_AUTH_ID / PLIVO_AUTH_TOKEN /
// COLLECTION_CALL_CALLER_ID); nothing here reads or stores them.
// Plivo <Speak> basic voices (MAN/WOMAN) do not list Tamil (ta-IN), so
// natural Tamil male/female audio is delivered via <Play> when
// COLLECTION_CALL_AUDIO_MALE_URL / _FEMALE_URL (HTTPS mp3/wav, may contain
// {callId}) is configured; otherwise <Speak voice=MAN|WOMAN language=ta-IN>
// is the fallback and must be verified on the owner test call.
import { createHmac, timingSafeEqual } from "crypto";
import type { CallVoice } from "@shared/ai-collection-call";

export const xmlEsc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function plivoAudioUrl(env: Record<string, string | undefined>, voice: CallVoice, callId?: number): string | null {
  const raw = env[voice === "male" ? "COLLECTION_CALL_AUDIO_MALE_URL" : "COLLECTION_CALL_AUDIO_FEMALE_URL"];
  if (!raw) return null;
  const url = raw.replaceAll("{callId}", String(callId ?? "")).replaceAll("{voice}", voice);
  return url.startsWith("https://") ? url : null; // Plivo <Play> requires HTTPS
}

/** Outbound call API body. Plivo expects numbers as country-code digits. */
export function plivoCallBody(args: {
  from: string; to: string; answerUrl: string; hangupUrl: string; ringUrl: string;
}) {
  const digits = (n: string) => n.replace(/\D/g, "");
  return {
    from: digits(args.from),
    to: digits(args.to),
    answer_url: args.answerUrl,
    answer_method: "POST",
    hangup_url: args.hangupUrl,
    hangup_method: "POST",
    ring_url: args.ringUrl,
    ring_method: "POST",
    ring_timeout: 30,
  };
}

/** Answer XML: Tamil Play audio (male/female) or Speak fallback, inside
 *  GetDigits for DTMF 1/2/3/4/9. No digit -> Redirect to the DTMF action
 *  with no Digits so a no_response outcome is recorded. */
export function plivoAnswerXml(args: {
  script: string; voice: CallVoice; voiceId?: string; audioUrl?: string | null; actionUrl: string;
}): string {
  const voice = args.voiceId && ["MAN", "WOMAN"].includes(args.voiceId)
    ? args.voiceId : args.voice === "male" ? "MAN" : "WOMAN";
  const prompt = args.audioUrl
    ? `<Play>${xmlEsc(args.audioUrl)}</Play>`
    : `<Speak voice="${voice}" language="ta-IN">${xmlEsc(args.script)}</Speak>`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<GetDigits action="${xmlEsc(args.actionUrl)}" method="POST" numDigits="1" timeout="8" digitTimeout="2" validDigits="12349" retries="1">${prompt}</GetDigits>` +
    `<Redirect method="POST">${xmlEsc(args.actionUrl)}</Redirect></Response>`;
}

export function plivoThanksXml(voice: CallVoice): string {
  const v = voice === "male" ? "MAN" : "WOMAN";
  return `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Speak voice="${v}" language="ta-IN">நன்றி. உங்கள் பதில் பதிவு செய்யப்பட்டது.</Speak><Hangup/></Response>`;
}

/** Plivo X-Plivo-Signature-V3 validation:
 *  base = fullUrl + "." + sorted POST params (name+value) + "." + nonce
 *  (no params: fullUrl + "." + nonce), HMAC-SHA256 with Auth Token, base64.
 *  Header may hold a comma-separated list (multiple active tokens). */
export function plivoSignatureValid(args: {
  method: string; url: string; params?: Record<string, unknown>;
  nonce?: string | null; signature?: string | null; authToken?: string | null;
}): boolean {
  if (!args.nonce || !args.signature || !args.authToken) return false;
  let base = args.url;
  if (args.method.toUpperCase() === "POST" && args.params && Object.keys(args.params).length) {
    const sorted = Object.keys(args.params).sort()
      .map((k) => `${k}${String(args.params![k] ?? "")}`).join("");
    base = `${base}.${sorted}`;
  }
  base = `${base}.${args.nonce}`;
  const expected = createHmac("sha256", args.authToken).update(base).digest("base64");
  return args.signature.split(",").map((s) => s.trim()).some((sig) => {
    const a = Buffer.from(expected), b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

/** Map Plivo hangup/ring callback params to our call status/outcome. */
export function plivoStatusMapping(params: Record<string, unknown>): {
  status: "calling" | "completed" | "no_answer" | "failed";
  outcome: string | null; terminal: boolean;
} {
  const s = String(params.CallStatus ?? "").toLowerCase();
  const cause = String(params.HangupCause ?? params.HangupCauseName ?? "").toUpperCase();
  if (s === "ringing" || s === "in-progress" || s === "queued")
    return { status: "calling", outcome: null, terminal: false };
  if (s === "busy" || cause === "USER_BUSY")
    return { status: "no_answer", outcome: "busy", terminal: true };
  if (s === "no-answer" || s === "timeout" || cause === "NO_ANSWER" || cause === "ORIGINATOR_CANCEL")
    return { status: "no_answer", outcome: "no_answer", terminal: true };
  if (s === "failed" || s === "canceled" || s === "cancelled")
    return { status: "failed", outcome: null, terminal: true };
  // completed / NORMAL_CLEARING / anything else terminal
  return { status: "completed", outcome: null, terminal: true };
}
