import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildCallScript, callEligibility, normalizeMobile, outcomeForDtmf,
  providerFromEnv, voiceIdFor, VOICE_PROFILES, withinCallingHours,
} from "../shared/ai-collection-call";

const base = { shopName: "RA Fisheries", customerName: "மு.ராஜ்", balancePaise: 12658200, oldestDays: 45, payByDate: "2026-12-31" };

test("3 tones x male/female voices: personalised Tamil, partial payment, DTMF", () => {
  for (const voice of ["male", "female"] as const) {
    for (const tone of ["soft", "firm", "scolding"] as const) {
      const s = buildCallScript({ ...base, tone, voice });
      assert.match(s, /RA Fisheries/);
      assert.match(s, /மு\.ராஜ்/);
      assert.match(s, /1,26,582 ரூபாய்/);
      assert.match(s, /45 நாள/);
      assert.match(s, /கொஞ்சமாவது/); // partial payment wording, spoken Tamil
      assert.match(s, /ஒண்ணு அழுத்துங்க/);
      assert.match(s, /ஒம்போது அழுத்துங்க/);
    }
  }
  assert.match(buildCallScript({ ...base, tone: "scolding", voice: "male" }), /என்னண்ணே இது/);
  assert.doesNotMatch(buildCallScript({ ...base, tone: "scolding", voice: "female" }),
    /கொலை|அடிப்பேன்|சாதி/); // no threats/abuse
});

test("male and female natural Tamil voice profiles + provider ids", () => {
  assert.equal(VOICE_PROFILES.male.language, "ta-IN");
  assert.equal(VOICE_PROFILES.female.language, "ta-IN");
  assert.notEqual(VOICE_PROFILES.male.nameEn, VOICE_PROFILES.female.nameEn);
  assert.equal(voiceIdFor("plivo", "male"), "MAN");
  assert.equal(voiceIdFor("plivo", "female"), "WOMAN");
  assert.equal(voiceIdFor("plivo", "female", { COLLECTION_CALL_VOICE_FEMALE_ID: "ta-female-neural" }), "ta-female-neural");
  assert.equal(voiceIdFor("exotel", "male", { COLLECTION_CALL_VOICE_MALE_ID: "ta-male-neural" }), "ta-male-neural");
});

test("guardrails: mobile, opt-out, daily cap, answered cap, hours IST", () => {
  assert.equal(normalizeMobile("+91 98765 43210"), "9876543210");
  assert.equal(normalizeMobile(""), null); // RA imported customers: mobile missing
  assert.equal(callEligibility({ mobile: null, balancePaise: 100, attemptsToday: 0 }).reason, "mobile_missing");
  assert.equal(callEligibility({ mobile: "9876543210", balancePaise: 100, optedOut: true, attemptsToday: 0 }).reason, "opted_out");
  assert.equal(callEligibility({ mobile: "9876543210", balancePaise: 100, attemptsToday: 2 }).reason, "daily_cap");
  assert.equal(callEligibility({ mobile: "9876543210", balancePaise: 100, attemptsToday: 1, answeredToday: 1 }).reason, "already_answered_today");
  assert.equal(callEligibility({ mobile: "9876543210", balancePaise: 100, attemptsToday: 1 }).eligible, true);
  // 04:00 UTC = 09:30 IST inside; 15:00 UTC = 20:30 IST outside 9-19
  assert.equal(withinCallingHours(new Date("2026-12-30T04:00:00Z")), true);
  assert.equal(withinCallingHours(new Date("2026-12-30T15:00:00Z")), false);
});

test("DTMF outcomes", () => {
  assert.equal(outcomeForDtmf("1"), "payment_link_requested");
  assert.equal(outcomeForDtmf("2"), "promised_tomorrow");
  assert.equal(outcomeForDtmf("3"), "already_paid");
  assert.equal(outcomeForDtmf("4"), "dispute");
  assert.equal(outcomeForDtmf("9"), "opted_out");
  assert.equal(outcomeForDtmf(""), "no_response");
});

test("provider abstraction: no env = simulation, incomplete env = simulation", () => {
  assert.equal(providerFromEnv({}).provider, "simulation");
  const partial = providerFromEnv({ COLLECTION_CALL_PROVIDER: "plivo", PLIVO_AUTH_ID: "x" });
  assert.equal(partial.provider, "simulation");
  assert.ok(partial.missing.includes("PLIVO_AUTH_TOKEN"));
  const ok = providerFromEnv({ COLLECTION_CALL_PROVIDER: "plivo", PLIVO_AUTH_ID: "x",
    PLIVO_AUTH_TOKEN: "y", COLLECTION_CALL_CALLER_ID: "+914400000000" });
  assert.deepEqual([ok.provider, ok.configured], ["plivo", true]);
  const exo = providerFromEnv({ COLLECTION_CALL_PROVIDER: "exotel", EXOTEL_API_KEY: "a",
    EXOTEL_API_TOKEN: "b", EXOTEL_ACCOUNT_SID: "c", COLLECTION_CALL_CALLER_ID: "+91" });
  assert.equal(exo.provider, "exotel");
});

import { agentTurn, greeting, newAgentState, parseDate, sanitizeAgentText } from "../shared/voice-agent";
import { plivoAnswerXml, plivoCallBody, plivoCallbackDecision, plivoSignatureValid, plivoStatusMapping } from "../server/plivo";
import { createHmac } from "crypto";

const actx = { shopName: "RA Fisheries", customerName: "மு.ராஜ்", balancePaise: 12658200,
  oldestDays: 45, tone: "scolding" as const, voice: "male" as const };

test("voice agent: greeting uses data balance, promise confirm flow", () => {
  assert.match(greeting(actx), /1,26,582 ரூபாய்/);
  let r = agentTurn(actx, newAgentState(), "நாளை 5000 செலுத்துகிறேன்");
  assert.equal(r.state.stage, "confirm_promise");
  r = agentTurn(actx, r.state, "ஆமாம்");
  assert.equal(r.done, true); assert.equal(r.state.outcome, "partial_promised");
  assert.equal(r.state.promisedAmountPaise, 500000); assert.equal(r.sendWhatsappLink, true);
});

test("voice agent: intents today/date/paid-UTR/dispute/wrong/opt-out/de-escalate", () => {
  const run = (msgs: string[]) => { let st = newAgentState(); let r: any;
    for (const m of msgs) { r = agentTurn(actx, st, m); st = r.state; } return r; };
  assert.equal(run(["இன்று செலுத்துகிறேன்", "சரி"]).state.outcome, "promised_today");
  assert.equal(run(["வெள்ளிக்கிழமை செலுத்துகிறேன்", "ok"]).state.outcome, "promised_date");
  const paid = run(["ஏற்கனவே செலுத்திவிட்டேன்", "UTR 123456789012"]);
  assert.equal(paid.state.outcome, "already_paid"); assert.equal(paid.state.utr, "123456789012");
  assert.equal(run(["கணக்கில் சந்தேகம்"]).state.escalated, true);
  assert.equal(run(["wrong number"]).state.outcome, "wrong_number");
  assert.equal(run(["அழைக்க வேண்டாம்"]).state.outcome, "opted_out");
  assert.match(run(["தொந்தரவு செய்யாதீங்க, கோபம் வருது"]).text, /மன்னிச்சுக்கோங்க/);
  assert.ok(parseDate("5th date pay pandren"));
  assert.doesNotMatch(sanitizeAgentText("நீங்கள் 999999 ரூபாய் தரணும்", [12658200]), /999999/);
});

test("plivo adapter: call body, answer XML Play/Speak+GetDigits, signature, status", () => {
  const body = plivoCallBody({ from: "+914400000000", to: "+919876543210",
    answerUrl: "https://x/voice/1?token=t", hangupUrl: "https://x/status/1?token=t", ringUrl: "https://x/status/1?token=t" });
  assert.equal(body.from, "914400000000"); assert.equal(body.hangup_method, "POST");
  const xml = plivoAnswerXml({ script: "வணக்கம் <test>", voice: "female", actionUrl: "https://x/dtmf/1?token=t" });
  assert.match(xml, /GetDigits[^>]*validDigits="12349"/);
  assert.match(xml, /Speak voice="WOMAN" language="ta-IN"/);
  assert.doesNotMatch(xml, /<test>/);
  const play = plivoAnswerXml({ script: "s", voice: "male", audioUrl: "https://cdn/x.mp3", actionUrl: "https://x/d" });
  assert.match(play, /<Play>https:\/\/cdn\/x\.mp3<\/Play>/);
  const url = "https://x/status/1?token=t", params = { CallStatus: "completed", CallUUID: "abc" };
  const base = `${url}.CallStatuscompletedCallUUIDabc.nonce1`;
  const sig = createHmac("sha256", "tok").update(base).digest("base64");
  assert.equal(plivoSignatureValid({ method: "POST", url, params, nonce: "nonce1", signature: sig, authToken: "tok" }), true);
  assert.equal(plivoSignatureValid({ method: "POST", url, params, nonce: "nonce1", signature: "bad", authToken: "tok" }), false);
  // Live 2026-12-30: V3 header signed with subaccount token, Ma-V3 with
  // main token — joining both headers must accept via Ma-V3.
  const subSig = createHmac("sha256", "sub-tok").update(base).digest("base64");
  assert.equal(plivoSignatureValid({ method: "POST", url, params, nonce: "nonce1",
    signature: `${subSig},${sig}`, authToken: "tok" }), true);
  // SDK form: no query string -> no dot before sorted POST params.
  const noQueryBase = "https://x/status/1CallStatuscompleted.nonce2";
  const noQuerySig = createHmac("sha256", "tok").update(noQueryBase).digest("base64");
  assert.equal(plivoSignatureValid({ method: "POST", url: "https://x/status/1",
    params: { CallStatus: "completed" }, nonce: "nonce2", signature: noQuerySig, authToken: "tok" }), true);
  // Query params are sorted by name before signing.
  const sortedBase = "https://x/voice/1?a=1&token=abc.CallUUIDu.nonce3";
  const sortedSig = createHmac("sha256", "tok").update(sortedBase).digest("base64");
  assert.equal(plivoSignatureValid({ method: "POST", url: "https://x/voice/1?token=abc&a=1",
    params: { CallUUID: "u" }, nonce: "nonce3", signature: sortedSig, authToken: "tok" }), true);
  // Live 2026-12-30 round 2: SDK form still rejected with both headers.
  // Tolerate Plivo/proxy normalization: https-signed while app sees http,
  // no dot before params, "+" phone decoded as leading space.
  const vBase = "https://x/voice/3?token=abcCallUUIDuFrom+918065584191.nonce4";
  const vSig = createHmac("sha256", "tok").update(vBase).digest("base64");
  assert.equal(plivoSignatureValid({ method: "POST", url: "http://x/voice/3?token=abc",
    params: { CallUUID: "u", From: " 918065584191" }, nonce: "nonce4", signature: vSig, authToken: "tok" }), true);
  // Live calls 2/3/4: signature never matched -> token-valid callback
  // for an existing call accepted with warning; token/call gates hold.
  assert.deepEqual(plivoCallbackDecision({ tokenValid: true, signatureValid: false, callExists: true }),
    { accept: true, via: "token", warnSignatureMismatch: true });
  assert.equal(plivoCallbackDecision({ tokenValid: true, signatureValid: true, callExists: true }).via, "signature");
  assert.equal(plivoCallbackDecision({ tokenValid: false, signatureValid: true, callExists: true }).accept, false);
  assert.equal(plivoCallbackDecision({ tokenValid: true, signatureValid: false, callExists: false }).accept, false);
  assert.equal(plivoStatusMapping({ CallStatus: "busy" }).outcome, "busy");
  assert.equal(plivoStatusMapping({ CallStatus: "no-answer" }).status, "no_answer");
});

import { sarvamSpeaker, sarvamTtsBody, synthesizeTamilPreview, ttsPreviewRoute, voiceAgentHttpsBase } from "../server/sarvam-tts";

test("sarvam preview: Tamil ratan/ishita, ta-IN, conversational pace, routes", async () => {
  assert.equal(sarvamSpeaker("male", {}), "ratan");
  assert.equal(sarvamSpeaker("male", { SARVAM_TTS_VOICE_MALE: "shubh" }), "ratan"); // legacy Hindi pick maps over
  assert.equal(sarvamSpeaker("male", { SARVAM_TTS_VOICE_MALE: "rohan" }), "rohan");
  assert.equal(sarvamSpeaker("female", {}), "ishita");
  assert.equal(sarvamSpeaker("female", { SARVAM_TTS_VOICE_FEMALE: "priya" }), "ishita");
  const body = sarvamTtsBody("வணக்கம், நிலுவை 5000 ரூபாய்.", "female", "scolding", {});
  assert.equal(body.speaker, "ishita");
  assert.equal(body.target_language_code, "ta-IN");
  assert.equal(body.model, "bulbul:v3");
  assert.equal(body.pace, 1.0); assert.equal(body.temperature, 0.72);
  assert.equal(ttsPreviewRoute({}), "unconfigured");
  assert.equal(ttsPreviewRoute({ SARVAM_API_KEY: "k" }), "sarvam_direct");
  assert.equal(ttsPreviewRoute({ VOICE_AGENT_WS_URL: "wss://voice.example.com",
    VOICE_AGENT_SHARED_SECRET: "s" }), "voice_agent");
  assert.equal(voiceAgentHttpsBase({ VOICE_AGENT_WS_URL: "wss://shopcommissionsystem.onrender.com",
    VOICE_AGENT_SHARED_SECRET: "s" }), "https://shopcommissionsystem.onrender.com");
  // Direct route: mocked Sarvam, Tamil script + speaker asserted, audio decoded
  const mp3 = Buffer.alloc(2048, 7);
  let seen: any = null;
  const out = await synthesizeTamilPreview({
    text: "வணக்கம் அண்ணே, நிலுவை 5000 ரூபாய் இன்றே செலுத்துங்கள்.",
    voice: "male", tone: "firm", env: { SARVAM_API_KEY: "test-key" },
    fetchFn: (async (url: string, init: any) => {
      seen = { url, body: JSON.parse(init.body), key: init.headers["api-subscription-key"] };
      return { ok: true, status: 200, json: async () => ({ audios: [mp3.toString("base64")] }) };
    }) as any,
  });
  assert.equal(seen.url, "https://api.sarvam.ai/text-to-speech");
  assert.equal(seen.body.speaker, "ratan");
  assert.match(seen.body.text, /வணக்கம்/);
  assert.equal(out.audio.length, 2048);
  assert.equal(out.speaker, "ratan");
  // Voice-agent route: shared-secret header, MP3 bytes passthrough
  let agentSeen: any = null;
  const out2 = await synthesizeTamilPreview({
    text: "வணக்கம், பகுதித் தொகையாவது செலுத்துங்கள்.",
    voice: "female", tone: "soft",
    env: { VOICE_AGENT_WS_URL: "wss://voice.example.com", VOICE_AGENT_SHARED_SECRET: "sekret" },
    fetchFn: (async (url: string, init: any) => {
      agentSeen = { url, secret: init.headers["x-voice-agent-secret"], body: JSON.parse(init.body) };
      return { ok: true, status: 200, arrayBuffer: async () => mp3.buffer.slice(0) };
    }) as any,
  });
  assert.equal(agentSeen.url, "https://voice.example.com/tts-preview");
  assert.equal(agentSeen.secret, "sekret");
  assert.equal(agentSeen.body.voice, "female");
  assert.equal(out2.route, "voice_agent");
  await assert.rejects(() => synthesizeTamilPreview({
    text: "வணக்கம்", voice: "male", tone: "firm", env: {} }), /not configured/);
});
