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
    id: "male", nameEn: "Arun — Natural Tamil Male", nameTa: "அருண் — இயல்பான தமிழ் ஆண் குரல்",
    descriptionEn: "Warm, firm market-owner style male voice", descriptionTa: "அன்பாகவும் உறுதியாகவும் பேசும் ஆண் குரல்",
    plivoVoice: "MAN", twilioVoice: "Polly.Aditi", exotelVoice: "male", language: "ta-IN",
    previewPitch: 0.82, previewRate: 0.94,
  },
  female: {
    id: "female", nameEn: "Priya — Natural Tamil Female", nameTa: "பிரியா — இயல்பான தமிழ் பெண் குரல்",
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
/** Personalised Tamil call script. Scolding = firm video/reel style,
 *  never abusive, threatening, caste/family/personal insults. */
export function buildCallScript(i: ScriptInput): string {
  const amount = inrSpoken(i.balancePaise);
  const days = Math.max(0, Math.floor(i.oldestDays));
  const payBy = i.payByDate ? ` ${i.payByDate} க்குள்` : " இன்றே";
  const identity = `வணக்கம் ${i.customerName} அண்ணே, ${i.shopName} கடையிலிருந்து பேசுகிறோம்.`;
  const dtmf = " பணம் செலுத்தும் இணைப்பு வாட்ஸ்அப்பில் வேண்டுமென்றால் ஒன்றை அழுத்தவும். நாளை செலுத்துவீர்கள் என்றால் இரண்டை அழுத்தவும். ஏற்கனவே செலுத்திவிட்டீர்கள் என்றால் மூன்றை அழுத்தவும். கணக்கில் சந்தேகம் இருந்தால் நான்கை அழுத்தவும். இந்த அழைப்புகள் வேண்டாம் என்றால் ஒன்பதை அழுத்தவும்.";
  if (i.tone === "soft") {
    return `${identity} உங்கள் கணக்கில் ${amount} நிலுவை இருக்கிறது. ${days} நாட்களாக நிலுவையில் உள்ளது. முழுத் தொகையும் முடியாவிட்டால், முடிந்த பகுதித் தொகையை${payBy} செலுத்துங்கள். உங்கள் ஒத்துழைப்புக்கு நன்றி.${dtmf}`;
  }
  if (i.tone === "firm") {
    return `${identity} கேளுங்கள், உங்கள் நிலுவை ${amount}. ${days} நாட்கள் ஆகிவிட்டது. இனியும் தள்ளிப்போடாதீர்கள்.${payBy} முழுத் தொகையையோ, குறைந்தபட்சம் ஒரு பகுதித் தொகையையோ கண்டிப்பாகச் செலுத்துங்கள். கணக்கை முடித்தால்தான் அடுத்த சரக்கு எடுக்க வசதியாக இருக்கும்.${dtmf}`;
  }
  // Exact scolding tone (reel style), respectful boundary retained.
  return `${identity} என்ன அண்ணே இது? சரக்கு எடுக்கும்போது மட்டும் அவசரம், பணம் கொடுக்கும்போது மட்டும் ஏன் இவ்வளவு தாமதம்? உங்கள் நிலுவை ${amount}, ${days} நாட்களாக அப்படியே நிற்கிறது. நாங்களும் கடை நடத்த வேண்டும், சப்ளையருக்கு பணம் கொடுக்க வேண்டும். இனி 'நாளை, நாளை' என்று சொல்லாதீர்கள்.${payBy} முழுப் பணத்தையோ, முடிந்த பகுதிப் பணத்தையோ செலுத்திவிடுங்கள். பணம் வந்தால் கணக்கு சுத்தமாகும், உறவும் நன்றாக இருக்கும்.${dtmf}`;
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
