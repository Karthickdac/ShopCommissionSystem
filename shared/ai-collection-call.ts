// AI Collection Call — pure script/guardrail logic (shared client+server).
export type CallTone = "soft" | "firm" | "scolding";
export type CallVoice = "male" | "female";
export const CALL_TONES: CallTone[] = ["soft", "firm", "scolding"];
export const CALL_VOICES: CallVoice[] = ["male", "female"];

export interface VoiceProfile {
  id: CallVoice; nameEn: string; nameTa: string; descriptionEn: string; descriptionTa: string;
  // Provider voice identifiers (env can override per deployment). Natural
  // Tamil neural voices, not robotic defaults, wherever provider supports.
  plivoVoice: string; twilioVoice: string; exotelVoice: string; language: string;
  previewPitch: number; previewRate: number;
}
export const VOICE_PROFILES: Record<CallVoice, VoiceProfile> = {
  male: {
    id: "male", nameEn: "Ratan — Natural Tamil Male", nameTa: "ரதன் — இயல்பான தமிழ் ஆண் குரல்",
    descriptionEn: "Warm, firm market-owner style male voice", descriptionTa: "அன்பாகவும் உறுதியாகவும் பேசும் ஆண் குரல்",
    plivoVoice: "MAN", twilioVoice: "Polly.Aditi", exotelVoice: "male", language: "ta-IN",
    previewPitch: 0.82, previewRate: 0.94,
  },
  female: {
    id: "female", nameEn: "Ishita — Natural Tamil Female", nameTa: "இஷிதா — இயல்பான தமிழ் பெண் குரல்",
    descriptionEn: "Clear, polite but firm female voice", descriptionTa: "தெளிவாகவும் மரியாதையாகவும் உறுதியாகவும் பேசும் பெண் குரல்",
    plivoVoice: "WOMAN", twilioVoice: "Polly.Aditi", exotelVoice: "female", language: "ta-IN",
    previewPitch: 1.08, previewRate: 0.96,
  },
};

export const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: paise % 100 ? 2 : 0 })}`;
const inrSpoken = (paise: number) => `${Math.round(paise / 100).toLocaleString("en-IN")} ரூபாய்`;

export interface ScriptInput {
  shopName: string; customerName: string; balancePaise: number; oldestDays: number;
  payByDate?: string | null; tone: CallTone; voice: CallVoice;
}
/** Personalised spoken-Tamil call script (colloquial, short sentences,
 *  pauses — written/formal Tamil reads like IVR). Scolding = firm
 *  video/reel style, never abusive/threatening. */
export function buildCallScript(i: ScriptInput): string {
  const amount = inrSpoken(i.balancePaise);
  const days = Math.max(0, Math.floor(i.oldestDays));
  const payBy = i.payByDate && /^\d{4}-\d{2}-\d{2}$/.test(i.payByDate)
    ? `${Number(i.payByDate.slice(8))}ஆம் தேதிக்குள்ள` : "இன்னைக்கு சாயங்காலத்துக்குள்ள";
  const identity = `அண்ணே, வணக்கம். ${i.shopName} கடையில இருந்து பேசுறேன். ${i.customerName} அண்ணேதானே?`;
  const dtmf = " வாட்ஸ்அப்ல பணம் கட்டுற லிங்க் வேணும்னா, ஒண்ணு அழுத்துங்க. நாளைக்கு கட்டுறேன்னா, ரெண்டு. ஏற்கனவே கட்டிட்டீங்கன்னா, மூணு. கணக்குல சந்தேகம்னா, நாலு. இந்த கால் வேண்டாம்னா, ஒம்போது அழுத்துங்க.";
  if (i.tone === "soft") {
    return `${identity} உங்க கணக்குல ${amount} நிலுவை இருக்குண்ணே. ${days} நாளா அப்படியே நிக்குது. முழுசா முடியலைன்னா பரவாயில்லை. முடிஞ்ச அளவு கொஞ்சமாவது, ${payBy} கட்டிடுங்க. அவ்ளோதான் கேக்குறேன்.${dtmf}`;
  }
  if (i.tone === "firm") {
    return `${identity} கொஞ்சம் கேளுங்கண்ணே. உங்க நிலுவை ${amount}. ${days} நாள் ஆயிடுச்சு. இன்னும் தள்ளிப்போடாதீங்க. ${payBy}, முழுசாவது கட்டுங்க, இல்லைன்னா கொஞ்சமாவது கண்டிப்பா கட்டுங்க. கணக்கு முடிஞ்சாதானே, அடுத்த சரக்கு எடுக்கவும் வசதியா இருக்கும்.${dtmf}`;
  }
  return `${identity} என்னண்ணே இது? சரக்கு எடுக்கும்போது மட்டும் அவசரம். பணம் குடுக்கும்போது மட்டும், ஏன் இவ்ளோ லேட்டு? உங்க நிலுவை ${amount}ண்ணே. ${days} நாளா அப்படியே நிக்குது. நாங்களும் கடை நடத்தணும். சப்ளையருக்கு பணம் குடுக்கணும். இனி நாளை, நாளைன்னு சொல்லாதீங்க. ${payBy}, முழுப் பணத்தையாவது கட்டுங்க. முடியலைன்னா, முடிஞ்ச அளவு கொஞ்சமாவது கட்டிடுங்க. பணம் வந்தா கணக்கும் சுத்தமாகும், நம்ம உறவும் நல்லா இருக்கும்.${dtmf}`;
}

export type DtmfOutcome =
  | "payment_link_requested" | "promised_tomorrow" | "already_paid"
  | "dispute" | "opted_out" | "no_response";
export function outcomeForDtmf(digit?: string | null): DtmfOutcome {
  switch ((digit ?? "").trim()) {
    case "1": return "payment_link_requested";
    case "2": return "promised_tomorrow";
    case "3": return "already_paid";
    case "4": return "dispute";
    case "9": return "opted_out";
    default: return "no_response";
  }
}

/** IST hour for a date (Asia/Kolkata, no DST). */
export function istHour(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(now)) % 24;
}
export function withinCallingHours(now: Date, startHour = 9, endHour = 19): boolean {
  const h = istHour(now);
  return h >= startHour && h < endHour;
}
export function normalizeMobile(raw?: string | null): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}
export interface Eligibility { eligible: boolean; reason?: string }
export function callEligibility(args: {
  mobile?: string | null; balancePaise: number; optedOut?: boolean;
  attemptsToday: number; answeredToday?: number; maxAttemptsPerDay?: number;
}): Eligibility {
  if (!normalizeMobile(args.mobile)) return { eligible: false, reason: "mobile_missing" };
  if (args.balancePaise <= 0) return { eligible: false, reason: "no_balance" };
  if (args.optedOut) return { eligible: false, reason: "opted_out" };
  if ((args.answeredToday ?? 0) >= 1) return { eligible: false, reason: "already_answered_today" };
  if (args.attemptsToday >= (args.maxAttemptsPerDay ?? 2)) return { eligible: false, reason: "daily_cap" };
  return { eligible: true };
}
export type TelephonyProvider = "simulation" | "exotel" | "plivo" | "twilio";
export function providerFromEnv(env: Record<string, string | undefined>): {
  provider: TelephonyProvider; configured: boolean; missing: string[];
} {
  const wanted = (env.COLLECTION_CALL_PROVIDER || "simulation").toLowerCase() as TelephonyProvider;
  if (!["exotel", "plivo", "twilio"].includes(wanted)) return { provider: "simulation", configured: false, missing: [] };
  const required: Record<string, string[]> = {
    exotel: ["EXOTEL_API_KEY", "EXOTEL_API_TOKEN", "EXOTEL_ACCOUNT_SID", "COLLECTION_CALL_CALLER_ID"],
    plivo: ["PLIVO_AUTH_ID", "PLIVO_AUTH_TOKEN", "COLLECTION_CALL_CALLER_ID"],
    twilio: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "COLLECTION_CALL_CALLER_ID"],
  };
  const missing = required[wanted].filter((k) => !env[k]);
  return missing.length
    ? { provider: "simulation", configured: false, missing }
    : { provider: wanted, configured: true, missing: [] };
}
export function voiceIdFor(provider: TelephonyProvider, voice: CallVoice, env: Record<string, string | undefined> = {}): string {
  const override = env[voice === "male" ? "COLLECTION_CALL_VOICE_MALE_ID" : "COLLECTION_CALL_VOICE_FEMALE_ID"];
  if (override) return override;
  const p = VOICE_PROFILES[voice];
  return provider === "plivo" ? p.plivoVoice : provider === "twilio" ? p.twilioVoice : p.exotelVoice;
}
