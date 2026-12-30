"""Conversational collection-call engine (deterministic guardrails).
Mirror of shared/voice-agent.ts. Balance/shop data come ONLY from the
call record fetched from SandhaiBook — never invented here."""
import re
from datetime import date, timedelta

ANGRY = ["கோபம்", "எரிச்சல்", "தொந்தரவு", "angry", "stop calling", "அழைக்காத", "விடுங்க", "சும்மா இரு"]
ABUSE = re.compile(r"(கொலை|அடிப்பேன்|சாதி|threat|kill)", re.I)


def inr(paise):
    n = str(round(paise / 100))
    if len(n) > 3:  # Indian grouping 1,26,582
        head, tail = n[:-3], n[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        n = ",".join(parts + [tail])
    return f"{n} ரூபாய்"


def greeting(ctx):
    firm = ("என்னண்ணே இது? சரக்கு எடுக்கும்போது மட்டும் அவசரம். பணம் குடுக்கும்போது மட்டும், ஏன் இவ்ளோ லேட்டு?"
            if ctx.get("tone") == "scolding" else
            "கொஞ்சம் கேளுங்கண்ணே. இன்னும் தள்ளிப்போடாதீங்க." if ctx.get("tone") == "firm"
            else "முழுசா முடியலைன்னா பரவாயில்லை, கொஞ்சமாவது கட்டுங்க.")
    return (f"அண்ணே, வணக்கம். {ctx['shopName']} கடையில இருந்து பேசுறேன். {ctx['customerName']} அண்ணேதானே? "
            f"உங்க நிலுவை {inr(ctx['balancePaise'])}ண்ணே. {ctx['oldestDays']} நாளா அப்படியே நிக்குது. {firm} "
            "சொல்லுங்கண்ணே, எப்ப கட்டுறீங்க? முழுசா முடியலைன்னா, முடிஞ்ச அளவு கொஞ்சமாவது கட்டலாம்.")


def short_greeting(ctx):
    """Pipeline greeting after the instant opening: core facts + question
    only (~8s). The full greeting() monologue (~25s) queued replies
    behind it -- live call 7 (2026-12-30): 5 transcripts/replies, caller
    heard none before hanging up at 18s."""
    firm = ("சரக்கு எடுக்கும்போது மட்டும் அவசரம், பணம் குடுக்கும்போது ஏன் இவ்ளோ லேட்டு?"
            if ctx.get("tone") == "scolding" else
            "இன்னும் தள்ளிப்போடாதீங்கண்ணே." if ctx.get("tone") == "firm"
            else "முடிஞ்ச அளவு கொஞ்சமாவது கட்டுங்க.")
    return (f"{ctx['shopName']} கடையில இருந்து பேசுறேன். {ctx['customerName']} அண்ணே, "
            f"உங்க நிலுவை {inr(ctx['balancePaise'])}. {ctx['oldestDays']} நாளா நிக்குது. {firm} "
            "சொல்லுங்கண்ணே, எப்ப கட்டுறீங்க?")


def spoken_date(iso_date):
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", iso_date or "")
    return f"{int(m.group(3))}ஆம் தேதி" if m else (iso_date or "")


def parse_amount_paise(s):
    m = re.search(r"(?:₹|rs\.?|rupees?|ரூபாய்)?\s*(\d{3,7})(?:\s*(?:₹|rs|rupees?|ரூபாய்))?",
                  s.replace(",", ""), re.I)
    if not m:
        return None
    v = int(m.group(1))
    return v * 100 if 100 <= v <= 10000000 else None


def parse_date(s, today=None):
    today = today or date.today()
    t = s.lower()
    has = lambda ws: any(w in t for w in ws)
    if has(["இன்று", "இன்னைக்கு", "today", "innai", "indru", "iniki"]):
        return today.isoformat()
    if has(["நாளை", "naalai", "nalai", "tomorrow"]):
        return (today + timedelta(days=1)).isoformat()
    for names, dow in [(["ஞாயிறு", "sunday"], 6), (["திங்கள்", "monday"], 0),
                       (["செவ்வாய்", "tuesday"], 1), (["புதன்", "wednesday"], 2),
                       (["வியாழன்", "thursday"], 3), (["வெள்ளி", "friday"], 4),
                       (["சனி", "saturday"], 5)]:
        if has(names):
            diff = (dow - today.weekday()) % 7 or 7
            return (today + timedelta(days=diff)).isoformat()
    m = re.search(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b", t)
    if m:
        y = int(m.group(3)) if m.group(3) else today.year
        if y < 100:
            y += 2000
        try:
            return date(y, int(m.group(2)), int(m.group(1))).isoformat()
        except ValueError:
            pass
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th|ஆம் தேதி|ம் தேதி)\b", t)
    if m:
        day = int(m.group(1))
        try:
            d = date(today.year, today.month, day)
        except ValueError:
            d = today
        if d < today:
            d = date(today.year + (today.month == 12), today.month % 12 + 1, min(day, 28))
        return d.isoformat()
    m = re.search(r"(\d{1,2})\s*(?:நாட்களில்|நாளில்|days?)", t)
    if m:
        return (today + timedelta(days=int(m.group(1)))).isoformat()
    return None


def sanitize(text, allowed_paise):
    out = text[:600]

    def repl(m):
        v = int(re.sub(r"\D", "", m.group(0)) or 0) * 100
        return m.group(0) if v in allowed_paise else ""
    out = re.sub(r"₹?\s*[\d,]+\s*(?:ரூபாய்|rupees?)?", repl, out, flags=re.I)
    if ABUSE.search(out):
        out = "மன்னிக்கவும் அண்ணே, அமைதியாகப் பேசலாம்."
    return re.sub(r"\s+", " ", out).strip()


class Conversation:
    def __init__(self, ctx):
        self.ctx = ctx
        self.stage = "greet"
        self.pending = None
        self.outcome = None
        self.promised_date = None
        self.promised_amount_paise = None
        self.utr = None
        self.escalated = False
        self.turns = 0
        self.angry = False
        self.transcript = []

    def result(self):
        return {"outcome": self.outcome or "no_response",
                "promisedDate": self.promised_date,
                "promisedAmountPaise": self.promised_amount_paise,
                "utr": self.utr, "escalated": self.escalated,
                "transcript": self.transcript}

    def turn(self, raw, today=None):
        """Returns (reply_text, done, send_whatsapp_link)."""
        today = today or date.today()
        self.turns += 1
        s = f" {raw.strip().lower()} "
        has = lambda ws: any(w in s for w in ws)
        if has(ANGRY):
            self.angry = True
        calm = "மன்னிச்சுக்கோங்கண்ணே. தொந்தரவு பண்ண வரலை. ஒரு நிமிஷம், அமைதியா கேளுங்க. " if self.angry else ""
        self.transcript.append({"role": "customer", "text": raw.strip()})

        def done(text, outcome, link=False):
            self.stage, self.outcome = "done", outcome
            self.transcript.append({"role": "agent", "text": text})
            return text, True, link

        def ask(text):
            self.transcript.append({"role": "agent", "text": text})
            return text, False, False

        if self.stage == "awaiting_utr":
            m = re.search(r"\d{12}", re.sub(r"\D", "", raw))
            if m:
                self.utr = m.group(0)
                return done(f"{calm}நன்றி அண்ணே, UTR {self.utr} பதிவு செய்துவிட்டேன். கடையில் சரிபார்த்து உறுதி செய்வார்கள்.", "already_paid")
            return done(f"{calm}சரி அண்ணே, UTR இல்லாவிட்டாலும் கடையில் சரிபார்க்கச் சொல்கிறேன்.", "already_paid")
        if self.stage == "confirm_promise" and self.pending:
            if has(["ஆமாம்", "ஆமா", "சரி", "ok", "yes", "confirm", "உறுதி", "கண்டிப்பாக", "kandippa"]):
                p = self.pending
                self.promised_date, self.promised_amount_paise = p.get("date"), p.get("amountPaise")
                amt = inr(p["amountPaise"]) if p.get("amountPaise") else "தொகை"
                return done(f"{calm}சரிங்கண்ணே, எழுதி வச்சுட்டேன். {spoken_date(p.get('date'))} அன்னைக்கு {amt} கட்டுறீங்க. வாட்ஸ்அப்ல லிங்க் அனுப்புறேன்.", p["outcome"], True)
            if has(["இல்லை", "மாற்ற", "no", "illa"]):
                self.stage, self.pending = "awaiting", None
                return ask(f"{calm}சரி அண்ணே, எந்த தேதியில், எவ்வளவு செலுத்த முடியும்? சொல்லுங்கள்.")
        if has(["வேண்டாம்", "opt out", "optout", "அழைக்க வேண்டாம்", "call pannaadha", "call pannadha"]):
            return done("மன்னிக்கவும் அண்ணே. இனி இந்த எண்ணுக்கு அழைக்க மாட்டோம். பதிவு செய்துவிட்டேன்.", "opted_out")
        if has(["தவறான எண்", "wrong number", "நான் இல்லை", "vera aalu", "வேறு ஆள்"]):
            return done("மன்னிக்கவும், தவறான எண்ணாகப் பதிவு செய்கிறேன். இனி அழைக்க மாட்டோம்.", "wrong_number")
        if has(["ஏற்கனவே செலுத்த", "செலுத்திவிட்டேன்", "already paid", "pay panniten", "கட்டிட்டேன்", "kattiten"]):
            self.stage = "awaiting_utr"
            return ask(f"{calm}சரிங்கண்ணே. செக் பண்ண UTR நம்பர் இருந்தா சொல்லுங்க, இல்லையென்றால் 'இல்லை' என்று சொல்லுங்கள்.")
        if has(["சந்தேகம்", "தவறு", "கணக்கு சரியில்லை", "dispute", "wrong amount", "balance wrong", "எப்படி இவ்வளவு"]):
            self.escalated = True
            return done(f"{calm}சரி அண்ணே, கணக்கை கடை உரிமையாளர் நேரடியாகச் சரிபார்க்கச் சொல்கிறேன். அவர் உங்களைத் தொடர்பு கொள்வார்.", "dispute")
        if has(["முதலாளி", "owner", "மேனேஜர்", "manager", "நேரடியாக பேச", "escalate", "புகார்", "complaint"]):
            self.escalated = True
            return done(f"{calm}சரி அண்ணே, உரிமையாளரிடம் உடனே சொல்கிறேன். அவர் தொடர்பு கொள்வார்.", "escalated")
        if has(["இணைப்பு", "link", "whatsapp", "வாட்ஸ்அப்", "upi", "qr"]):
            return done(f"{calm}சரிங்கண்ணே, வாட்ஸ்அப்ல லிங்க் அனுப்புறேன். முழுசாவது கட்டலாம், கொஞ்சமாவது கட்டலாம்.", "payment_link_requested", True)
        if has(["பிறகு அழை", "call back", "callback", "busy", "வேலையாக இருக்கிறேன்", "அப்புறம் பேச"]):
            self.stage = "awaiting"
            return ask(f"{calm}சரி அண்ணே, எப்போது செலுத்த முடியும் என்று மட்டும் சொல்லிவிடுங்கள், பதிவு செய்துவிடுகிறேன்.")
        d = parse_date(s, today)
        amount = parse_amount_paise(s)
        if d or amount or has(["பகுதி", "partial", "konjam", "கொஞ்சம்", "முடிந்த அளவு"]):
            outcome = ("partial_promised" if amount and amount < self.ctx["balancePaise"]
                       else "promised_today" if d == today.isoformat()
                       else "promised_tomorrow" if d == (today + timedelta(days=1)).isoformat()
                       else "promised_date")
            self.pending = {"outcome": outcome, "date": d or (today + timedelta(days=1)).isoformat(),
                            "amountPaise": amount}
            self.stage = "confirm_promise"
            amt = inr(amount) if amount else inr(self.ctx["balancePaise"])
            return ask(f"{calm}சரிங்கண்ணே, {spoken_date(self.pending['date'])} அன்னைக்கு {amt} கட்டுறீங்க, சரிதானே? ஆமான்னு சொல்லுங்க.")
        if self.turns >= 6:
            return done(f"{calm}சரி அண்ணே, வாட்ஸ்அப்பில் விவரம் அனுப்புகிறேன். நன்றி.", "no_response", True)
        self.stage = "awaiting"
        return ask(f"{calm}புரியலைண்ணே. இன்னைக்கா, நாளைக்கா, இல்லை வேற தேதியா? அதை மட்டும் சொல்லுங்க. கொஞ்சம் கொஞ்சமாவும் கட்டலாம். உங்கள் நிலுவை {inr(self.ctx['balancePaise'])}.")
