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
const addDays = (n: number, now = new Date()) => iso(new Date(now.getTime() + n * 86400_000));

export function greeting(ctx: AgentContext): string {
  const firm = ctx.tone === "scolding"
    ? "என்ன அண்ணே இது, சரக்கு எடுக்கும்போது அவசரம், பணம் கொடுக்கும்போது ஏன் இவ்வளவு தாமதம்?"
    : ctx.tone === "firm" ? "கேளுங்கள், இனியும் தள்ளிப்போடாதீர்கள்." : "உங்கள் ஒத்துழைப்பை எதிர்பார்க்கிறோம்.";
  return `வணக்கம் ${ctx.customerName} அண்ணே, ${ctx.shopName} கடையிலிருந்து பேசுகிறோம். ` +
    `உங்கள் நிலுவை ${inr(ctx.balancePaise)}, ${ctx.oldestDays} நாட்களாக உள்ளது. ${firm} ` +
    `முழுத் தொகையோ முடிந்த பகுதித் தொகையோ எப்போது செலுத்துவீர்கள்? சொல்லுங்கள், கேட்கிறேன்.`;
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
  const calm = state.angry ? "மன்னிக்கவும் அண்ணே, தொந்தரவு செய்ய விரும்பவில்லை. அமைதியாக ஒரு நிமிடம் கேளுங்கள். " : "";

  if (state.stage === "awaiting_utr") {
    const utr = raw.replace(/\D/g, "").match(/\d{12}/)?.[0];
    if (utr) { state.utr = utr; return done(`${calm}நன்றி அண்ணே, UTR ${utr} பதிவு செய்துவிட்டேன். கடையில் சரிபார்த்து உறுதி செய்வார்கள்.`, "already_paid"); }
    return done(`${calm}சரி அண்ணே, UTR இல்லாவிட்டாலும் கடையில் சரிபார்க்கச் சொல்கிறேன்.`, "already_paid");
  }
  if (state.stage === "confirm_promise" && state.pending) {
    if (has(s, ["ஆமாம்", "ஆமா", "சரி", "ok", "yes", "confirm", "உறுதி", "கண்டிப்பாக", "kandippa"])) {
      const p = state.pending;
      state.promisedDate = p.date; state.promisedAmountPaise = p.amountPaise;
      return done(`${calm}உறுதி செய்ததற்கு நன்றி அண்ணே. ${p.date ?? ""} அன்று ${p.amountPaise ? inr(p.amountPaise) : "தொகை"} செலுத்துவதாகப் பதிவு செய்துவிட்டேன். வாட்ஸ்அப்பில் கட்டண இணைப்பு அனுப்புகிறேன்.`, p.outcome, true);
    }
    if (has(s, ["இல்லை", "மாற்ற", "no", "illa"])) {
      state.stage = "awaiting"; state.pending = undefined;
      return ask(`${calm}சரி அண்ணே, எந்த தேதியில், எவ்வளவு செலுத்த முடியும்? சொல்லுங்கள்.`);
    }
  }
  // Terminal intents first
  if (has(s, ["வேண்டாம்", "opt out", "optout", "அழைக்க வேண்டாம்", "call pannaadha", "call pannadha", "தொலைபேசி வேண்டாம்"]))
    return done("மன்னிக்கவும் அண்ணே. இனி இந்த எண்ணுக்கு அழைக்க மாட்டோம். பதிவு செய்துவிட்டேன்.", "opted_out");
  if (has(s, ["தவறான எண்", "wrong number", "நான் இல்லை", "vera aalu", "வேறு ஆள்"]))
    return done("மன்னிக்கவும், தவறான எண்ணாகப் பதிவு செய்கிறேன். இனி அழைக்க மாட்டோம்.", "wrong_number");
  if (has(s, ["ஏற்கனவே செலுத்த", "செலுத்திவிட்டேன்", "already paid", "pay panniten", "கட்டிட்டேன்", "kattiten"])) {
    state.stage = "awaiting_utr";
    return ask(`${calm}நன்றி அண்ணே. சரிபார்க்க UTR எண் இருந்தால் சொல்லுங்கள், இல்லையென்றால் 'இல்லை' என்று சொல்லுங்கள்.`);
  }
  if (has(s, ["சந்தேகம்", "தவறு", "கணக்கு சரியில்லை", "dispute", "wrong amount", "அதிகம்", "balance wrong", "எப்படி இவ்வளவு"])) {
    state.escalated = true;
    return done(`${calm}சரி அண்ணே, கணக்கை கடை உரிமையாளர் நேரடியாகச் சரிபார்க்கச் சொல்கிறேன். அவர் உங்களைத் தொடர்பு கொள்வார்.`, "dispute");
  }
  if (has(s, ["முதலாளி", "owner", "மேனேஜர்", "manager", "நேரடியாக பேச", "escalate", "புகார்", "complaint"])) {
    state.escalated = true;
    return done(`${calm}சரி அண்ணே, உரிமையாளரிடம் உடனே சொல்கிறேன். அவர் தொடர்பு கொள்வார்.`, "escalated");
  }
  if (has(s, ["இணைப்பு", "link", "whatsapp", "வாட்ஸ்அப்", "upi", "qr"]))
    return done(`${calm}சரி அண்ணே, வாட்ஸ்அப்பில் கட்டண இணைப்பு அனுப்புகிறேன். முழுத் தொகையோ பகுதித் தொகையோ செலுத்தலாம்.`, "payment_link_requested", true);
  if (has(s, ["பிறகு அழை", "call back", "callback", "busy", "வேலையாக இருக்கிறேன்", "அப்புறம் பேச"])) {
    state.stage = "awaiting";
    return ask(`${calm}சரி அண்ணே, எப்போது செலுத்த முடியும் என்று மட்டும் சொல்லிவிடுங்கள், பதிவு செய்துவிடுகிறேன்.`);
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
    return ask(`${calm}சரி அண்ணே, ${state.pending.date} அன்று ${amount ? inr(amount) : inr(ctx.balancePaise)} செலுத்துவீர்கள், சரியா? 'ஆமாம்' என்று சொல்லுங்கள்.`);
  }
  if (state.turns >= 6)
    return done(`${calm}சரி அண்ணே, வாட்ஸ்அப்பில் விவரம் அனுப்புகிறேன். நன்றி.`, "no_response", true);
  state.stage = "awaiting";
  return ask(`${calm}புரியவில்லை அண்ணே. இன்று, நாளை, அல்லது ஒரு தேதி சொல்லுங்கள். பகுதித் தொகையும் செலுத்தலாம். உங்கள் நிலுவை ${inr(ctx.balancePaise)}.`);
}
