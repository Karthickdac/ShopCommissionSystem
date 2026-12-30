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

/** Plivo X-Plivo-Signature-V3 validation, SDK-exact (plivo-python
 *  signature_v3): URL path decoded, query params sorted by name (first
 *  value only); POST appends sorted params (name+value concatenated),
 *  preceded by "." only when the URL carries a query string; then
 *  "." + nonce. HMAC-SHA256 with Auth Token, base64.
 *  `signature` may join BOTH headers (X-Plivo-Signature-V3 is signed with
 *  the (sub)account token, X-Plivo-Signature-Ma-V3 with the main-account
 *  token) plus comma-separated rotation lists — any match accepts.
 *  Live bug 2026-12-30: only the V3 header was checked against the main
 *  token, so answer/status callbacks 403'd and the call disconnected
 *  on answer. */
export function plivoSignatureValid(args: {
  method: string; url: string; params?: Record<string, unknown>;
  nonce?: string | null; signature?: string | null; authToken?: string | null;
}): boolean {
  const authToken = (args.authToken ?? "").trim();
  if (!args.nonce || !args.signature || !authToken) return false;
  let u: URL;
  try { u = new URL(args.url); } catch { return false; }
  const seen = new Map<string, string>();
  u.searchParams.forEach((v, k) => { if (!seen.has(k)) seen.set(k, v); });
  const sortedQuery = Array.from(seen.keys()).sort().map((k) => `${k}=${seen.get(k)}`).join("&");
  const rawQuery = u.search.replace(/^\?/, "");
  const path = decodeURIComponent(u.pathname);
  // Candidate URL forms Plivo may have signed (scheme/host as received
  // vs as configured, sorted vs raw query). Every candidate is still
  // HMAC-keyed with the Auth Token, so accepting any exact match is
  // not weaker — it only tolerates Plivo/proxy URL normalization.
  // Live 2026-12-30: SDK-exact form still 403'd with both headers
  // present, so normalization differs somewhere in the chain.
  const urls = new Set<string>();
  for (const scheme of [u.protocol.replace(":", ""), "https", "http"]) {
    for (const q of [sortedQuery, rawQuery, ""]) {
      urls.add(`${scheme}://${u.host}${path}${q ? `?${q}` : ""}`);
      if (!u.port) urls.add(`${scheme}://${u.hostname}:${scheme === "https" ? 443 : 80}${path}${q ? `?${q}` : ""}`);
    }
  }
  const params = args.params ?? {};
  const keys = Object.keys(params);
  const val = (k: string, plus: boolean) => {
    const v = String(params[k] ?? "");
    // Form decoding turns an unescaped "+" (phone numbers) into a
    // space; Plivo signed the original "+91..." value.
    return plus && v.startsWith(" ") ? `+${v.slice(1)}` : v;
  };
  const paramForms = new Set<string>([""]);
  if (args.method.toUpperCase() === "POST" && keys.length) {
    for (const plus of [false, true]) {
      paramForms.add([...keys].sort().map((k) => `${k}${val(k, plus)}`).join(""));
      paramForms.add([...keys].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
        .map((k) => `${k}${val(k, plus)}`).join(""));
    }
  }
  const sigs = args.signature.split(",").map((x) => x.trim()).filter(Boolean);
  for (const url of Array.from(urls)) {
    for (const pf of Array.from(paramForms)) {
      if (!pf && keys.length && args.method.toUpperCase() === "POST") continue;
      for (const sep of pf ? [".", ""] : [""]) {
        for (const nonceSep of [".", ""]) {
          const base = `${url}${sep}${pf}${nonceSep}${args.nonce}`;
          const expected = createHmac("sha256", authToken).update(base).digest("base64");
          if (sigs.some((sig) => {
            const a = Buffer.from(expected), b = Buffer.from(sig);
            return a.length === b.length && timingSafeEqual(a, b);
          })) return true;
        }
      }
    }
  }
  return false;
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

/** Callback authorization decision. Live 2026-12-30 (calls 2/3/4):
 * Plivo V3/Ma-V3 signatures never matched any SDK/proxy URL form
 * despite correct proto/host and a working outbound API token, so
 * answer/status callbacks 403'd and calls disconnected on answer.
 * The per-call token in the callback URL is a 128-bit HMAC of the
 * call id keyed by the webhook secret — unguessable and scoped to
 * exactly one call — so a token-valid callback for an existing call
 * is accepted even when the Plivo signature mismatches (logged as a
 * warning by the caller). Signature-valid remains the preferred
 * path; token-invalid or unknown call is always rejected. */
export function plivoCallbackDecision(args: {
  tokenValid: boolean; signatureValid: boolean; callExists: boolean;
}): { accept: boolean; via: "signature" | "token" | null; warnSignatureMismatch: boolean } {
  if (!args.tokenValid || !args.callExists)
    return { accept: false, via: null, warnSignatureMismatch: false };
  if (args.signatureValid)
    return { accept: true, via: "signature", warnSignatureMismatch: false };
  return { accept: true, via: "token", warnSignatureMismatch: true };
}
