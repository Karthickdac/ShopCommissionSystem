from conversation import Conversation, greeting, sanitize
CTX = {"shopName": "RA Fisheries", "customerName": "மு.ராஜ்", "balancePaise": 12658200,
       "oldestDays": 45, "tone": "scolding", "voice": "male"}
def run(msgs):
    c = Conversation(CTX); r = None
    for m in msgs: r = c.turn(m)
    return c, r
def test_greeting_balance():
    assert "1,26,582" in greeting(CTX)
def test_partial_promise_confirm():
    c, r = run(["நாளை 5000 செலுத்துகிறேன்", "ஆமாம்"])
    assert r[1] and r[2] and c.outcome == "partial_promised" and c.promised_amount_paise == 500000
def test_intents():
    assert run(["இன்று செலுத்துகிறேன்", "சரி"])[0].outcome == "promised_today"
    c, _ = run(["ஏற்கனவே செலுத்திவிட்டேன்", "123456789012"])
    assert c.outcome == "already_paid" and c.utr == "123456789012"
    assert run(["கணக்கில் சந்தேகம்"])[0].escalated
    assert run(["wrong number"])[0].outcome == "wrong_number"
    assert run(["அழைக்க வேண்டாம்"])[0].outcome == "opted_out"
    assert "மன்னிக்கவும்" in run(["தொந்தரவு, கோபம்"])[1][0]
    assert "999999" not in sanitize("999999 ரூபாய் தரணும்", [12658200])


def test_tts_provider_switch(monkeypatch):
    import bot
    for k in ("VOICE_TTS_PROVIDER", "ELEVENLABS_API_KEY", "CARTESIA_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    assert bot.tts_provider() == "sarvam"
    monkeypatch.setenv("CARTESIA_API_KEY", "x")
    assert bot.tts_provider() == "cartesia"
    monkeypatch.setenv("ELEVENLABS_API_KEY", "x")
    assert bot.tts_provider() == "elevenlabs"
    monkeypatch.setenv("VOICE_TTS_PROVIDER", "cartesia")
    assert bot.tts_provider() == "cartesia"
    assert bot.tts_voice_id("elevenlabs", "female") == "gCr8TeSJgJaeaIoV4RWH"
    assert bot.tts_voice_id("cartesia", "male") == "19f28c21-ae34-499f-b64a-f7b09cd9b516"
    assert bot.eleven_settings("scolding")["stability"] < bot.eleven_settings("soft")["stability"]
    assert bot.cartesia_generation("scolding")["emotion"] == "angry"
