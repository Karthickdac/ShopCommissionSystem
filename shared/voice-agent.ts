// Conversational collection-call engine (deterministic guardrails).
// Mirror: voice-agent/conversation.py (Pipecat agent). Balance/shop data
// come ONLY from the call record passed in — never invented here.
import type { CallTone, CallVoice } from "./ai-collection-call";

export interface AgentContext {
  shopName: string; customerName: string; balancePaise: number;
  oldestDays: number; tone: CallTone; voice: CallVoice; payByDate?: string | null;
}
export type AgentOutcome =
  | "payment_link_requested" | "promised_today" | "promised_tomorrow" | "promised_date"
  | "partial_promised" | "already_paid" | "dispute" | "escalated" | "wrong_number"
  | "opted_out" | "no_response" | "callback_requested";
export interface AgentState {
  stage: "greet" | "awaiting" | "confirm_promise" | "awaiting_utr" | "done";
  pending?: { outcome: AgentOutcome; date?: string; amountPaise?: number };
  outcome?: AgentOutcome; promisedDate?: string; promisedAmountPaise?: number;
  utr?: string; escalated?: boolean; turns: number; angry: boolean;
}
export const newAgentState = (): AgentState => ({ stage: "greet", turns: 0, angry: false });
export interface AgentReply { text: string; state: AgentState; done: boolean; sendWhatsappLink: boolean }

const inr = (p: number) => `${Math.round(p / 100).toLocaleString("en-IN")} ரூபாய்`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const spokenDate = (isoDate?: string) => {
  const m = (isoDate ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[3])}ஆம் தேதி` : (isoDate ?? "");
};
const addDays = (n: number, now = new Date()) => iso(new Date(now.getTime() + n * 86400_000));

export function greeting(ctx: AgentContext): string {
  const firm = ctx.tone === "scolding"
    ? "என்னண்ணே இது? சரக்கு எடுக்கும்போது மட்டும் அவசரம். பணம் குடுக்கும்போது மட்டும், ஏன் இவ்ளோ லேட்டு?"
    : ctx.tone === "firm" ? "கொஞ்சம் கேளுங்கண்ணே. இன்னும் தள்ளிப்போடாதீங்க."
    : "முழுசா முடியலைன்னா பரவாயில்லை, கொஞ்சமாவது கட்டுங்க.";
  return `அண்ணே, வணக்கம். ${ctx.shopName} கடையில இருந்து பேசுறேன். ${ctx.customerName} அண்ணேதானே? ` +
    `உங்க நிலுவை ${inr(ctx.balancePaise)}ண்ணே. ${ctx.oldestDays} நாளா அப்படியே நிக்குது. ${firm} ` +
    `சொல்லுங்கண்ணே, எப்ப கட்டுறீங்க? முழுசா முடியலைன்னா, முடிஞ்ச அளவு கொஞ்சமாவது கட்டலாம்.`;
}

const has = (s: string, words: string[]) => words.some((w) => s.includes(w));
export function parseAmountPaise(s: string): number | null {
  const m = s.replace(/,/g, "").match(/(?:₹|rs\.?|rupees?|ரூபாய்)?\s*(\d{3,7})(?:\s*(?:₹|rs|rupees?|ரூபாய்))?/i);
  if (!m) return null;
  const v = Number(m[1]);
  return v >= 100 && v <= 10000000 ? v * 100 : null;
}
export function parseDate(s: string, now = new Date()): string | null {
  const t = s.toLowerCase();
  if (has(t, ["இன்று", "இன்னைக்கு", "today", "innai", "indru", "iniki"])) return iso(now);
  if (has(t, ["நாளை", "naalai", "nalai", "tomorrow"])) return addDays(1, now);
  const days: [string[], number][] = [
    [["ஞாயிறு", "sunday"], 0], [["திங்கள்", "monday"], 1], [["செவ்வாய்", "tuesday"], 2],
    [["புதன்", "wednesday"], 3], [["வியாழன்", "thursday"], 4], [["வெள்ளி", "friday"], 5], [["சனி", "saturday"], 6]];
  for (const [names, dow] of days) if (has(t, names)) {
    let diff = (dow - now.getDay() + 7) % 7; if (diff === 0) diff = 7;
    return addDays(diff, now);
  }
  const dm = t.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (dm) {
    const y = dm[3] ? Number(dm[3].length === 2 ? `20${dm[3]}` : dm[3]) : now.getFullYear();
    const d = new Date(Date.UTC(y, Number(dm[2]) - 1, Number(dm[1])));
    if (!Number.isNaN(d.getTime())) return iso(d);
  }
  const nth = t.match(/\b(\d{1,2})(?:st|nd|rd|th|ஆம் தேதி|ம் தேதி)\b/);
  if (nth) {
    const day = Number(nth[1]);
    let d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day));
    if (d.getTime() < now.getTime() - 86400_000) d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, day));
    return iso(d);
  }
  const inDays = t.match(/(\d{1,2})\s*(?:நாட்களில்|நாளில்|days?)/);
  if (inDays) return addDays(Number(inDays[1]), now);
  return null;
}

const ANGRY = ["கோபம்", "எரிச்சல்", "தொந்தரவு", "angry", "stop calling", "அழைக்காத", "விடுங்க", "சும்மா இரு"];
const ABUSE_GUARD = /(கொலை|அடிப்பேன்|சாதி|threat|kill)/i;
/** Strip invented money/abuse from any LLM-drafted reply. */
export function sanitizeAgentText(text: string, allowedPaise: number[]): string {
  let out = text.slice(0, 600);
  out = out.replace(/₹?\s*[\d,]+\s*(?:ரூபாய்|rupees?)?/gi, (m) => {
    const v = Number(m.replace(/[^\d]/g, "")) * 100;
    return allowedPaise.includes(v) ? m : "";
  });
  if (ABUSE_GUARD.test(out)) out = "மன்னிக்கவும் அண்ணே, அமைதியாகப் பேசலாம்.";
  return out.replace(/\s+/g, " ").trim();
}

export function agentTurn(ctx: AgentContext, stateIn: AgentState, raw: string, now = new Date()): AgentReply {
  const state: AgentState = { ...stateIn, turns: stateIn.turns + 1 };
  const s = ` ${raw.trim().toLowerCase()} `;
  const done = (text: string, outcome: AgentOutcome, link = false): AgentReply => {
    state.stage = "done"; state.outcome = outcome;
    return { text, state, done: true, sendWhatsappLink: link };
  };
  const ask = (text: string): AgentReply => ({ text, state, done: false, sendWhatsappLink: false });
  if (has(s, ANGRY)) state.angry = true;
  const calm = state.angry ? "மன்னிச்சுக்கோங்கண்ணே. தொந்தரவு பண்ண வரலை. ஒரு நிமிஷம், அமைதியா கேளுங்க. " : "";

  if (state.stage === "awaiting_utr") {
    const utr = raw.replace(/\D/g, "").match(/\d{12}/)?.[0];
    if (utr) { state.utr = utr; return done(`${calm}சரிங்கண்ணே, UTR ${utr} எழுதி வச்சுட்டேன். கடையில செக் பண்ணி சொல்லிடுவாங்க.`, "already_paid"); }
    return done(`${calm}சரிங்கண்ணே, UTR இல்லைன்னாலும் கடையில செக் பண்ணச் சொல்றேன்.`, "already_paid");
  }
  if (state.stage === "confirm_promise" && state.pending) {
    if (has(s, ["ஆமாம்", "ஆமா", "சரி", "ok", "yes", "confirm", "உறுதி", "கண்டிப்பாக", "kandippa"])) {
      const p = state.pending;
      state.promisedDate = p.date; state.promisedAmountPaise = p.amountPaise;
      return done(`${calm}சரிங்கண்ணே, எழுதி வச்சுட்டேன். ${spokenDate(p.date)} அன்னைக்கு ${p.amountPaise ? inr(p.amountPaise) : "பணம்"} கட்டுறீங்க. வாட்ஸ்அப்ல லிங்க் அனுப்புறேன்.`, p.outcome, true);
    }
    if (has(s, ["இல்லை", "மாற்ற", "no", "illa"])) {
      state.stage = "awaiting"; state.pending = undefined;
      return ask(`${calm}சரிங்கண்ணே, எந்த தேதியில, எவ்ளோ கட்ட முடியும்? சொல்லுங்க.`);
    }
  }
  // Terminal intents first
  if (has(s, ["வேண்டாம்", "opt out", "optout", "அழைக்க வேண்டாம்", "call pannaadha", "call pannadha", "தொலைபேசி வேண்டாம்"]))
    return done("மன்னிச்சுக்கோங்கண்ணே. இனி இந்த நம்பருக்கு கால் பண்ண மாட்டோம். எழுதி வச்சுட்டேன்.", "opted_out");
  if (has(s, ["தவறான எண்", "wrong number", "நான் இல்லை", "vera aalu", "வேறு ஆள்"]))
    return done("மன்னிச்சுக்கோங்க. தப்பான நம்பர்னு எழுதி வச்சுட்டேன். இனி கால் பண்ண மாட்டோம்.", "wrong_number");
  if (has(s, ["ஏற்கனவே செலுத்த", "செலுத்திவிட்டேன்", "already paid", "pay panniten", "கட்டிட்டேன்", "kattiten"])) {
    state.stage = "awaiting_utr";
    return ask(`${calm}சரிங்கண்ணே. செக் பண்ண UTR நம்பர் இருந்தா சொல்லுங்க. இல்லைன்னா, இல்லைன்னு சொல்லிடுங்க.`);
  }
  if (has(s, ["சந்தேகம்", "தவறு", "கணக்கு சரியில்லை", "dispute", "wrong amount", "அதிகம்", "balance wrong", "எப்படி இவ்வளவு"])) {
    state.escalated = true;
    return done(`${calm}சரிங்கண்ணே, கணக்கை முதலாளியே நேரடியா செக் பண்ணச் சொல்றேன். அவரே உங்களுக்கு கால் பண்ணுவாரு.`, "dispute");
  }
  if (has(s, ["முதலாளி", "owner", "மேனேஜர்", "manager", "நேரடியாக பேச", "escalate", "புகார்", "complaint"])) {
    state.escalated = true;
    return done(`${calm}சரிங்கண்ணே, முதலாளிகிட்ட உடனே சொல்றேன். அவரே கால் பண்ணுவாரு.`, "escalated");
  }
  if (has(s, ["இணைப்பு", "link", "whatsapp", "வாட்ஸ்அப்", "upi", "qr"]))
    return done(`${calm}சரிங்கண்ணே, வாட்ஸ்அப்ல லிங்க் அனுப்புறேன். முழுசாவது கட்டலாம், கொஞ்சமாவது கட்டலாம்.`, "payment_link_requested", true);
  if (has(s, ["பிறகு அழை", "call back", "callback", "busy", "வேலையாக இருக்கிறேன்", "அப்புறம் பேச"])) {
    state.stage = "awaiting";
    return ask(`${calm}சரிங்கண்ணே, எப்ப கட்ட முடியும்னு மட்டும் சொல்லிடுங்க. எழுதி வச்சுடுறேன்.`);
  }
  // Promise: date and/or partial amount
  const date = parseDate(s, now);
  const amount = parseAmountPaise(s);
  const partialWord = has(s, ["பகுதி", "partial", "konjam", "கொஞ்சம்", "முடிந்த அளவு"]);
  if (date || amount || partialWord) {
    const outcome: AgentOutcome = amount && amount < ctx.balancePaise ? "partial_promised"
      : date === iso(now) ? "promised_today" : date === addDays(1, now) ? "promised_tomorrow" : "promised_date";
    state.pending = { outcome, date: date ?? addDays(1, now), amountPaise: amount ?? undefined };
    state.stage = "confirm_promise";
    return ask(`${calm}சரிங்கண்ணே, ${spokenDate(state.pending.date)} அன்னைக்கு ${amount ? inr(amount) : inr(ctx.balancePaise)} கட்டுறீங்க, சரிதானே? ஆமான்னு சொல்லுங்க.`);
  }
  if (state.turns >= 6)
    return done(`${calm}சரிங்கண்ணே, வாட்ஸ்அப்ல விவரம் அனுப்புறேன்.`, "no_response", true);
  state.stage = "awaiting";
  return ask(`${calm}புரியலைண்ணே. இன்னைக்கா, நாளைக்கா, இல்லை வேற தேதியா? அதை மட்டும் சொல்லுங்க. கொஞ்சம் கொஞ்சமாவும் கட்டலாம். உங்க நிலுவை ${inr(ctx.balancePaise)}ண்ணே.`);
}
