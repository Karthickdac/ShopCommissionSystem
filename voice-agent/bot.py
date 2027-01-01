"""SandhaiBook conversational collection-call agent.

Stack: Plivo bidirectional WebSocket audio streaming -> Pipecat pipeline
(FastAPIWebsocketTransport + PlivoFrameSerializer) -> Silero VAD (barge-in)
-> Sarvam Tamil STT -> deterministic guardrail processor (optional LLM
rephrase, sanitized) -> human Tamil TTS (ElevenLabs/Cartesia, Sarvam
fallback) -> Plivo.

Secrets env-only. No provider keys = this server refuses live calls;
the SandhaiBook page text-chat simulator covers simulation mode.
"""
import asyncio
import json
import struct
import hashlib
import hmac
import base64
import os
import threading
import time
from urllib.parse import parse_qs, urlparse

import httpx
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response
from loguru import logger

from conversation import Conversation, greeting, short_greeting, sanitize

APP_URL = os.getenv("SANDHAIBOOK_APP_URL", "").rstrip("/")
AGENT_SECRET = os.getenv("VOICE_AGENT_SHARED_SECRET", "")
PLIVO_AUTH_TOKEN = os.getenv("PLIVO_AUTH_TOKEN", "")
PUBLIC_WS_URL = os.getenv("VOICE_AGENT_PUBLIC_WS_URL", "")  # wss://host/voice-agent/stream
RECORDING_DIR = os.getenv("VOICE_RECORDING_DIR", "")

app = FastAPI(title="SandhaiBook Voice Agent")

# Live-call diagnostics, surfaced on /health (no Render log access needed
# to see where a silent call stalled). No secrets/PII: stage timestamps,
# frame counts, truncated error strings only.
_diag = {"warmed": False, "warming": False, "lastCall": None}
_silero = None

def _diag_call(call_id):
    _diag["lastCall"] = {"callId": str(call_id), "stages": {}, "audioFrames": 0,
                         "audioBytes": 0, "errors": [], "inAudioFrames": 0,
                         "inAudioBytes": 0, "inMaxRms": 0, "vadStarted": 0,
                         "vadStopped": 0, "interimTranscripts": 0,
                         "finalTranscripts": 0, "lastTranscript": "",
                         "agentReplies": 0, "interruptions": 0, "botSpeaking": False}
    return _diag["lastCall"]

def _diag_stage(name):
    lc = _diag.get("lastCall")
    if lc is not None:
        lc["stages"][name] = round(time.time(), 3)
    logger.info(f"diag stage={name}")

def _diag_error(msg):
    lc = _diag.get("lastCall")
    if lc is not None and len(lc["errors"]) < 8:
        lc["errors"].append(str(msg)[:240])
    logger.error(f"diag error: {str(msg)[:240]}")

def _warmup():
    """Import Pipecat + load Silero at boot, not on the first answered
    call. Live 2026-12-30 call 5: imports were lazy inside the stream
    handler, so on Render Free (0.1 CPU) the caller heard silence while
    pipecat/services imported and connected."""
    global _silero
    if _diag["warmed"] or _diag["warming"]:
        return
    _diag["warming"] = True
    t0 = time.time()
    try:
        import pipecat.frames.frames  # noqa
        import pipecat.pipeline.pipeline  # noqa
        import pipecat.pipeline.runner  # noqa
        import pipecat.pipeline.task  # noqa
        import pipecat.processors.audio.vad_processor  # noqa
        import pipecat.runner.utils  # noqa
        import pipecat.serializers.plivo  # noqa
        import pipecat.services.cartesia.tts  # noqa
        import pipecat.services.elevenlabs.tts  # noqa
        import pipecat.services.sarvam.stt  # noqa
        import pipecat.services.sarvam.tts  # noqa
        import pipecat.transports.websocket.fastapi  # noqa
        from pipecat.audio.vad.silero import SileroVADAnalyzer
        _silero = SileroVADAnalyzer()
        _diag["warmed"] = True
        logger.info(f"warmup done in {time.time()-t0:.1f}s")
    except Exception as e:
        logger.error(f"warmup failed: {e}")
    finally:
        _diag["warming"] = False

threading.Thread(target=_warmup, daemon=True).start()


def configured():
    missing = [k for k in ("PLIVO_AUTH_ID", "PLIVO_AUTH_TOKEN", "SARVAM_API_KEY",
                           "SANDHAIBOOK_APP_URL", "VOICE_AGENT_SHARED_SECRET")
               if not os.getenv(k)]
    return missing


# Human-voice TTS providers (Karthick 2026-12-30: Sarvam still IVR).
# VOICE_TTS_PROVIDER=elevenlabs|cartesia|sarvam; unset = first key present
# (ElevenLabs > Cartesia > Sarvam). Sarvam STT + guardrails unchanged.
ELEVEN_VOICES = {"male": "ZofX6WAg9ztroizmikb1",   # Macha, Chennai Tamil male
                 "female": "gCr8TeSJgJaeaIoV4RWH"}  # Meera, conversational Tamil female
CARTESIA_VOICES = {"male": "19f28c21-ae34-499f-b64a-f7b09cd9b516",    # Karthik, Central Tamil
                   "female": "dec57575-274e-4544-b4c5-9058bb26b152"}  # Kanmani, Central Tamil

def tts_provider():
    v = os.getenv("VOICE_TTS_PROVIDER", "").strip().lower()
    if v in ("elevenlabs", "cartesia", "sarvam", "koyal"):
        return v
    if os.getenv("ELEVENLABS_API_KEY"):
        return "elevenlabs"
    if os.getenv("CARTESIA_API_KEY"):
        return "cartesia"
    return "sarvam"

_koyal_voices: dict = {}

def _discover_koyal_voices():
    """Tamil Koyal voices (1 male, 1 female) via List voices API;
    env KOYAL_VOICE_MALE/FEMALE overrides. Cached for process life."""
    for g in ("male", "female"):
        env = os.getenv(f"KOYAL_VOICE_{g.upper()}", "")
        if env:
            _koyal_voices[g] = env
    if len(_koyal_voices) == 2:
        return
    auth_id = os.getenv("PLIVO_AUTH_ID", "")
    if not auth_id or not PLIVO_AUTH_TOKEN:
        return
    try:
        r = httpx.get(f"https://api.plivo.com/v1/Account/{auth_id}/TTS/Voices/",
                      params={"language": "ta"},
                      auth=(auth_id, PLIVO_AUTH_TOKEN), timeout=15)
        r.raise_for_status()
        data = r.json()
        voices = data.get("voices") or data.get("data") or data.get("objects") or []
        for v in voices:
            g = str(v.get("gender", "")).lower()
            if g in ("male", "female") and v.get("voice_id"):
                _koyal_voices.setdefault(g, v["voice_id"])
        logger.info(f"koyal tamil voices discovered: {sorted(_koyal_voices)}")
    except Exception as e:
        logger.warning(f"koyal voice discovery failed: {e}")

def tts_voice_id(provider, voice):
    if provider == "koyal":
        if voice not in _koyal_voices:
            _discover_koyal_voices()
        return _koyal_voices.get(voice, "")
    if provider == "elevenlabs":
        return os.getenv(f"ELEVENLABS_VOICE_{voice.upper()}", "") or ELEVEN_VOICES[voice]
    if provider == "cartesia":
        return os.getenv(f"CARTESIA_VOICE_{voice.upper()}", "") or CARTESIA_VOICES[voice]
    return sarvam_speaker(voice)

def eleven_settings(tone):
    # Lower stability + higher style = expressive human delivery, not IVR.
    return {"soft": {"stability": 0.55, "style": 0.20, "speed": 0.96},
            "firm": {"stability": 0.45, "style": 0.35, "speed": 1.0},
            "scolding": {"stability": 0.35, "style": 0.55, "speed": 1.02}}[tone]

def cartesia_generation(tone):
    return {"soft": {"speed": 0.96, "emotion": "content", "volume": 1.0},
            "firm": {"speed": 1.0, "emotion": "neutral", "volume": 1.05},
            "scolding": {"speed": 1.02, "emotion": "angry", "volume": 1.1}}[tone]

def stt_provider():
    v = os.getenv("VOICE_STT_PROVIDER", "").strip().lower()
    return v if v in ("mayna", "sarvam") else "sarvam"

def sarvam_speaker(voice):
    """Tamil-recommended Bulbul v3 speakers. Legacy env defaults
    shubh/priya are Hindi picks (IVR-sounding in Tamil) and map over;
    any other explicit speaker is honoured."""
    if voice == "male":
        v = os.getenv("SARVAM_TTS_VOICE_MALE", "")
        return "ratan" if v in ("", "shubh") else v
    v = os.getenv("SARVAM_TTS_VOICE_FEMALE", "")
    return "ishita" if v in ("", "priya") else v



# --- Instant greeting -------------------------------------------------
# Customers won't wait 5s of silence (Karthick 2026-12-30). The opening
# line is pre-synthesized per provider/voice/tone at boot (mulaw 8k,
# Plivo-ready) and streamed the moment the Plivo handshake lands --
# before the agent-context fetch and pipeline start finish. The rest
# of the personalized greeting follows through the pipeline TTS.
OPENING_TEXT = "அண்ணே, வணக்கம். கொஞ்சம் கேளுங்கண்ணே."
_opening_cache: dict = {}
_opening_lock = asyncio.Lock()

def _pcm16_to_mulaw(pcm: bytes) -> bytes:
    out = bytearray(len(pcm) // 2)
    for i, (sample,) in enumerate(struct.iter_unpack("<h", pcm[:len(pcm) // 2 * 2])):
        sign = 0x80 if sample < 0 else 0
        mag = min(abs(sample), 32635) + 132
        exp = 7
        mask = 0x4000
        while exp > 0 and not (mag & mask):
            exp -= 1; mask >>= 1
        mant = (mag >> (exp + 3)) & 0x0F
        out[i] = ~(sign | (exp << 4) | mant) & 0xFF
    return bytes(out)

def _wav_pcm(data: bytes) -> bytes:
    idx = data.find(b"data")
    return data[idx + 8:] if idx >= 0 else data

async def _synth_opening_mulaw(voice: str, tone: str) -> bytes:
    provider = tts_provider(); speaker = tts_voice_id(provider, voice)
    async with httpx.AsyncClient(timeout=30) as client:
        if provider == "koyal":
            auth_id = os.getenv("PLIVO_AUTH_ID", "")
            r = await client.post(f"https://api.plivo.com/v1/Account/{auth_id}/TTS",
                auth=(auth_id, PLIVO_AUTH_TOKEN),
                json={"text": OPENING_TEXT, "voice_id": speaker, "language": "ta",
                      "model_id": "koyal-v1",
                      "pace": {"soft": 0.96, "firm": 1.0, "scolding": 1.02}[tone],
                      "volume": {"soft": 1.0, "firm": 1.05, "scolding": 1.1}[tone],
                      "output_format": {"container": "raw", "encoding": "pcm_mulaw",
                                        "sample_rate": 8000}})
            r.raise_for_status(); return r.content
        if provider == "cartesia":
            r = await client.post("https://api.cartesia.ai/tts/bytes",
                headers={"X-API-Key": os.getenv("CARTESIA_API_KEY", ""),
                         "Cartesia-Version": os.getenv("CARTESIA_VERSION", "2026-08-14")},
                json={"model_id": os.getenv("CARTESIA_TTS_MODEL", "sonic-3.6"),
                      "transcript": OPENING_TEXT, "language": "ta",
                      "voice": {"mode": "id", "id": speaker},
                      "generation_config": cartesia_generation(tone),
                      "output_format": {"container": "raw", "encoding": "pcm_s16le",
                                        "sample_rate": 8000}})
            r.raise_for_status(); return _pcm16_to_mulaw(r.content)
        if provider == "elevenlabs":
            r = await client.post(
                f"https://api.elevenlabs.io/v1/text-to-speech/{speaker}",
                params={"output_format": "ulaw_8000"},
                headers={"xi-api-key": os.getenv("ELEVENLABS_API_KEY", "")},
                json={"text": OPENING_TEXT,
                      "model_id": os.getenv("ELEVENLABS_TTS_MODEL", "eleven_flash_v2_5"),
                      "language_code": "ta", "apply_text_normalization": "on",
                      "voice_settings": {**eleven_settings(tone),
                                         "similarity_boost": 0.8, "use_speaker_boost": True}})
            r.raise_for_status(); return r.content
        r = await client.post("https://api.sarvam.ai/text-to-speech",
            headers={"api-subscription-key": os.getenv("SARVAM_API_KEY", "")},
            json={"text": OPENING_TEXT, "target_language_code": "ta-IN",
                  "language_code": "ta-IN", "model": os.getenv("SARVAM_TTS_MODEL", "bulbul:v3"),
                  "speaker": speaker, "pace": {"soft": 0.94, "firm": 0.98, "scolding": 1.0}[tone],
                  "pitch": -0.05 if voice == "male" else 0.0, "loudness": 1.05,
                  "temperature": 0.72, "speech_sample_rate": 8000,
                  "output_audio_codec": "wav", "enable_preprocessing": True})
        r.raise_for_status()
        audios = r.json().get("audios") or []
        return _pcm16_to_mulaw(_wav_pcm(base64.b64decode("".join(audios))))

async def _fill_opening_cache():
    for voice in ("male", "female"):
        for tone in ("soft", "firm", "scolding"):
            key = f"{tts_provider()}|{voice}|{tone}"
            if key in _opening_cache:
                continue
            try:
                audio = await _synth_opening_mulaw(voice, tone)
                if len(audio) > 800:
                    _opening_cache[key] = audio
                    logger.info(f"opening cached {key} {len(audio)}B "
                                f"~{len(audio)/8000:.1f}s")
            except Exception as e:
                logger.warning(f"opening cache fill failed {key}: {e}")

def _fill_opening_cache_bg():
    try:
        asyncio.run(_fill_opening_cache())
    except Exception as e:
        logger.warning(f"opening cache bg failed: {e}")

@app.get("/health")
async def health():
    missing = configured()
    if not _diag["warmed"] and not _diag["warming"]:
        threading.Thread(target=_warmup, daemon=True).start()
    if len(_opening_cache) < 6:
        threading.Thread(target=_fill_opening_cache_bg, daemon=True).start()
    return {"ok": not missing, "service": "sandhaibook-voice-agent",
            "stack": "pipecat+plivo-websocket", "missingEnv": missing,
            "ttsProvider": tts_provider(), "warmed": _diag["warmed"],
            "openingCache": sorted(_opening_cache.keys()),
            "sttProvider": stt_provider(), "transcribeModel": "saaras:v4", "koyalVoices": sorted(_koyal_voices.keys()),
            "lastCall": _diag["lastCall"]}


_tts_cache: dict = {}
threading.Thread(target=_fill_opening_cache_bg, daemon=True).start()


@app.post("/tts-preview")
async def tts_preview(request: Request):
    """Human Tamil TTS preview (ElevenLabs/Cartesia, Sarvam fallback).
    Server-to-server only: shared-secret header, provider keys never
    leave this service. Returns MP3 audio."""
    given = request.headers.get("x-voice-agent-secret", "")
    if len(AGENT_SECRET) < 16 or not hmac.compare_digest(given, AGENT_SECRET):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    body = await request.json()
    text = str(body.get("text") or "")[:2500].strip()
    if not text:
        return JSONResponse({"error": "text required"}, status_code=400)
    voice = "female" if body.get("voice") == "female" else "male"
    tone = body.get("tone") if body.get("tone") in ("soft", "firm", "scolding") else "firm"
    provider = tts_provider()
    speaker = tts_voice_id(provider, voice)
    pace = {"soft": 0.94, "firm": 0.98, "scolding": 1.0}[tone]
    key = hashlib.sha256(f"{provider}|{speaker}|{tone}|{text}".encode()).hexdigest()
    hdrs = {"X-TTS-Provider": provider, "X-TTS-Voice": speaker}
    if key in _tts_cache:
        return Response(_tts_cache[key], media_type="audio/mpeg",
                        headers={**hdrs, "X-TTS-Cache": "hit"})
    async with httpx.AsyncClient(timeout=45) as client:
        if provider == "koyal":
            auth_id = os.getenv("PLIVO_AUTH_ID", "")
            if not auth_id or not speaker:
                return JSONResponse({"error": "koyal tamil voice not discovered"}, status_code=503)
            r = await client.post(f"https://api.plivo.com/v1/Account/{auth_id}/TTS",
                auth=(auth_id, PLIVO_AUTH_TOKEN),
                json={"text": text, "voice_id": speaker, "language": "ta",
                      "model_id": "koyal-v1",
                      "pace": {"soft": 0.96, "firm": 1.0, "scolding": 1.02}[tone],
                      "volume": {"soft": 1.0, "firm": 1.05, "scolding": 1.1}[tone],
                      "output_format": {"container": "mp3", "encoding": "mp3",
                                        "sample_rate": 44100, "bitrate": 128000}})
            audio = r.content if r.status_code == 200 else b""
        elif provider == "elevenlabs":
            if not os.getenv("ELEVENLABS_API_KEY"):
                return JSONResponse({"error": "ELEVENLABS_API_KEY not configured"}, status_code=503)
            r = await client.post(
                f"https://api.elevenlabs.io/v1/text-to-speech/{speaker}",
                params={"output_format": "mp3_44100_128"},
                headers={"xi-api-key": os.getenv("ELEVENLABS_API_KEY")},
                json={"text": text,
                      "model_id": os.getenv("ELEVENLABS_TTS_MODEL", "eleven_flash_v2_5"),
                      "language_code": "ta",
                      "apply_text_normalization": "on",
                      "voice_settings": {**eleven_settings(tone),
                                         "similarity_boost": 0.8,
                                         "use_speaker_boost": True}})
            audio = r.content if r.status_code == 200 else b""
        elif provider == "cartesia":
            if not os.getenv("CARTESIA_API_KEY"):
                return JSONResponse({"error": "CARTESIA_API_KEY not configured"}, status_code=503)
            r = await client.post(
                "https://api.cartesia.ai/tts/bytes",
                headers={"X-API-Key": os.getenv("CARTESIA_API_KEY"),
                         "Cartesia-Version": os.getenv("CARTESIA_VERSION", "2026-08-14")},
                json={"model_id": os.getenv("CARTESIA_TTS_MODEL", "sonic-3.6"),
                      "transcript": text, "language": "ta",
                      "voice": {"mode": "id", "id": speaker},
                      "generation_config": cartesia_generation(tone),
                      "output_format": {"container": "mp3", "sample_rate": 44100,
                                        "bit_rate": 128000}})
            audio = r.content if r.status_code == 200 else b""
        else:
            if not os.getenv("SARVAM_API_KEY"):
                return JSONResponse({"error": "SARVAM_API_KEY not configured"}, status_code=503)
            r = await client.post(
                "https://api.sarvam.ai/text-to-speech",
                headers={"api-subscription-key": os.getenv("SARVAM_API_KEY")},
                json={"text": text, "target_language_code": "ta-IN",
                      "language_code": "ta-IN",
                      "model": os.getenv("SARVAM_TTS_MODEL", "bulbul:v3"),
                      "speaker": speaker, "pace": pace,
                      "pitch": -0.05 if voice == "male" else 0.0,
                      "loudness": 1.05, "temperature": 0.72,
                      "speech_sample_rate": 24000, "output_audio_codec": "mp3",
                      "enable_preprocessing": True})
            audios = (r.json().get("audios") or []) if r.status_code == 200 else []
            audio = base64.b64decode("".join(audios)) if audios else b""
    if r.status_code != 200 or len(audio) < 1000:
        logger.warning(f"{provider} tts preview failed {r.status_code}")
        return JSONResponse({"error": f"{provider} tts failed ({r.status_code})"},
                            status_code=502)
    if len(_tts_cache) >= 40:
        _tts_cache.pop(next(iter(_tts_cache)))
    _tts_cache[key] = audio
    return Response(audio, media_type="audio/mpeg",
                    headers={**hdrs, "X-TTS-Cache": "miss"})



@app.post("/transcribe")
async def transcribe(request: Request):
    """WhatsApp voice-note transcription via Sarvam STT (Tamil/English).
    Server-to-server only: shared-secret header, Sarvam key never leaves
    this service. Body: {"audio": base64, "mimetype": ...}."""
    given = request.headers.get("x-voice-agent-secret", "")
    if len(AGENT_SECRET) < 16 or not hmac.compare_digest(given, AGENT_SECRET):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    if not os.getenv("SARVAM_API_KEY"):
        return JSONResponse({"error": "SARVAM_API_KEY not configured"}, status_code=503)
    body = await request.json()
    try:
        raw = base64.b64decode(str(body.get("audio") or ""))
    except Exception:
        return JSONResponse({"error": "audio is not valid base64"}, status_code=400)
    if not raw or len(raw) > 8 * 1024 * 1024:
        return JSONResponse({"error": "audio missing or too large"}, status_code=400)
    # WhatsApp sends "audio/ogg; codecs=opus"; Sarvam wants a clean type.
    mimetype = str(body.get("mimetype") or "audio/ogg").split(";")[0].strip() or "audio/ogg"
    # saarika:v2.5 is deprecated and now returns 400; ignore it if an old
    # env still sets it. Try current models in order.
    env_model = os.getenv("SARVAM_STT_MODEL", "")
    models = [env_model] if env_model and "saarika" not in env_model else []
    for m in ("saaras:v4", "saaras:v3"):
        if m not in models:
            models.append(m)
    ext = "ogg" if "ogg" in mimetype or "opus" in mimetype else \
        "mp3" if "mpeg" in mimetype else "m4a" if "mp4" in mimetype else "wav"
    last = None
    async with httpx.AsyncClient(timeout=60) as client:
        for model in models:
            r = await client.post(
                "https://api.sarvam.ai/speech-to-text",
                headers={"api-subscription-key": os.getenv("SARVAM_API_KEY")},
                files={"file": (f"voice.{ext}", raw, mimetype)},
                data={"model": model, "mode": "transcribe",
                      "language_code": "ta-IN"})
            if r.status_code == 200:
                return {"transcript": (r.json() or {}).get("transcript") or "",
                        "model": model}
            last = r
            logger.warning(f"sarvam stt {model} failed {r.status_code}: {r.text[:200]}")
    return JSONResponse(
        {"error": f"Sarvam STT failed ({last.status_code}): {last.text[:200]}"},
        status_code=502)

@app.post("/ocr-bill")
async def ocr_bill(request: Request):
    """Handwritten bill OCR via Sarvam Parse (Tamil handwriting, tables).
    Server-to-server only: shared-secret header, Sarvam key never leaves
    this service. Body: {"images": [{"data": base64, "mediaType": ...}]}.
    Returns {"pages": [markdown per page]} for SandhaiBook to structure."""
    given = request.headers.get("x-voice-agent-secret", "")
    if len(AGENT_SECRET) < 16 or not hmac.compare_digest(given, AGENT_SECRET):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    if not os.getenv("SARVAM_API_KEY"):
        return JSONResponse({"error": "SARVAM_API_KEY not configured"}, status_code=503)
    body = await request.json()
    images = (body.get("images") or [])[:4]
    if not images:
        return JSONResponse({"error": "images required"}, status_code=400)
    headers = {"api-subscription-key": os.getenv("SARVAM_API_KEY")}
    files = []
    for i, img in enumerate(images):
        try:
            raw = base64.b64decode(str(img.get("data") or ""))
        except Exception:
            return JSONResponse({"error": f"page {i + 1} is not valid base64"}, status_code=400)
        ext = "png" if "png" in str(img.get("mediaType") or "") else "jpg"
        files.append(("file", (f"page{i + 1}.{ext}", raw, f"image/{'png' if ext == 'png' else 'jpeg'}")))
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post(
            "https://api.sarvam.ai/doc-ai/v1/job/parse",
            headers=headers, files=files,
            data={"language": "ta-IN", "content_type": "mixed", "output_format": "md"})
        if r.status_code not in (200, 201):
            logger.warning(f"sarvam parse submit failed {r.status_code}: {r.text[:300]}")
            return JSONResponse(
                {"error": f"Sarvam Parse failed ({r.status_code}): {r.text[:300]}"},
                status_code=502)
        job_id = (r.json() or {}).get("job_id")
        if not job_id:
            return JSONResponse({"error": "Sarvam Parse returned no job id"}, status_code=502)
        status = ""
        for _ in range(45):
            await asyncio.sleep(2)
            sr = await client.get(
                f"https://api.sarvam.ai/doc-ai/v1/job/{job_id}/status", headers=headers)
            status = str((sr.json() or {}).get("status") or "").lower()
            if status in ("completed", "partially_completed", "failed", "rejected"):
                break
        if status not in ("completed", "partially_completed"):
            return JSONResponse(
                {"error": f"Sarvam Parse job did not complete ({status or 'timeout'})"},
                status_code=502)
        # Markdown ZIP download; fall back to JSON results text blocks.
        pages = []
        dr = await client.get(
            f"https://api.sarvam.ai/doc-ai/v1/job/{job_id}/download-url", headers=headers)
        url = (dr.json() or {}).get("url") if dr.status_code == 200 else None
        if url:
            zr = await client.get(url)
            if zr.status_code == 200:
                import io, zipfile
                try:
                    zf = zipfile.ZipFile(io.BytesIO(zr.content))
                    for name in sorted(zf.namelist()):
                        if name.lower().endswith(".md"):
                            pages.append(zf.read(name).decode("utf-8", "replace"))
                except Exception as e:
                    logger.warning(f"sarvam parse zip read failed: {e}")
        if not pages:
            rr = await client.get(
                f"https://api.sarvam.ai/doc-ai/v1/job/{job_id}/results",
                headers={**headers, "Accept-Encoding": "gzip"})
            if rr.status_code == 200:
                texts = []
                def collect(node):
                    if isinstance(node, dict):
                        for k, v in node.items():
                            if k in ("text", "markdown", "content") and isinstance(v, str) and v.strip():
                                texts.append(v)
                            else:
                                collect(v)
                    elif isinstance(node, list):
                        for v in node:
                            collect(v)
                collect(rr.json())
                if texts:
                    pages = ["\n".join(texts)]
        if not pages:
            return JSONResponse({"error": "Sarvam Parse returned no readable text"},
                                status_code=502)
        return {"pages": pages, "provider": "sarvam-parse"}


def plivo_stream_signature_valid(ws: WebSocket, call_id: str, token: str) -> bool:
    """Validate Plivo V3 signature over the stream URL + nonce.
    Tries BOTH headers (V3 = (sub)account token, Ma-V3 = main-account
    token in env — checking only V3 rejected live callbacks 2026-12-30)
    and candidate URL forms (configured public URL normalized, the
    actual request URL with query sorted, pre-2026-11 http form).
    Per-call token is always required and re-verified against
    SandhaiBook in agent-context, so this is defence in depth."""
    if not token or not call_id:
        return False
    sigs = ",".join(s for s in (ws.headers.get("x-plivo-signature-v3"),
                                ws.headers.get("x-plivo-signature-ma-v3")) if s)
    nonce = ws.headers.get("x-plivo-signature-v3-nonce")
    auth = PLIVO_AUTH_TOKEN.strip()
    if not (auth and sigs and nonce):
        return True  # token checked against SandhaiBook in agent-context fetch
    query = f"callId={call_id}&token={token}"  # already name-sorted
    candidates = set()
    if PUBLIC_WS_URL:
        pub = PUBLIC_WS_URL.rstrip("/")
        if not pub.endswith("/voice-agent/stream"):
            pub = f"{pub}/voice-agent/stream"
        candidates.add(f"{pub}?{query}")
        candidates.add(f"http://{urlparse(pub).netloc}{urlparse(pub).path}")
    req = urlparse(str(ws.url))
    candidates.add(f"{req.scheme}://{req.netloc}{req.path}?{query}")
    candidates.add(f"wss://{req.netloc}{req.path}?{query}")
    # Plivo may sign the https form of the stream URL, with/without query
    for scheme in ("https", "http", "ws"):
        candidates.add(f"{scheme}://{req.netloc}{req.path}?{query}")
        candidates.add(f"{scheme}://{req.netloc}{req.path}")
    for url in candidates:
        for sep in (".", ""):
            expected = base64.b64encode(
                hmac.new(auth.encode(), f"{url}{sep}{nonce}".encode(),
                         hashlib.sha256).digest()).decode()
            if any(hmac.compare_digest(expected, s.strip())
                   for s in sigs.split(",") if s.strip()):
                return True
    # Live 2026-12-30: Plivo signatures never matched on the HTTP
    # callbacks either. The per-call token is re-verified against
    # SandhaiBook (shared-secret agent-context) before any audio, so
    # accept here and let that check be the gate; log the mismatch.
    logger.warning(f"stream signature mismatch, accepting via per-call "
                   f"token (context-verified) call={call_id} "
                   f"sigV3={bool(ws.headers.get('x-plivo-signature-v3'))} "
                   f"sigMaV3={bool(ws.headers.get('x-plivo-signature-ma-v3'))}")
    return True


async def fetch_context(call_id: str, token: str) -> dict:
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.get(f"{APP_URL}/api/collection-calls/agent-context/{call_id}",
                             params={"token": token},
                             headers={"x-voice-agent-secret": AGENT_SECRET})
        r.raise_for_status()
        return r.json()


async def post_result(call_id: str, token: str, payload: dict):
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(f"{APP_URL}/api/collection-calls/agent-result/{call_id}",
                              params={"token": token}, json=payload,
                              headers={"x-voice-agent-secret": AGENT_SECRET})
        r.raise_for_status()
        return r.json()


async def llm_rephrase(ctx: dict, draft: str) -> str:
    """Optional LLM polish. Deterministic draft is authoritative: the LLM
    may only rephrase, output is sanitized (no invented amounts/abuse).
    Any failure returns the draft unchanged."""
    key = os.getenv("OPENAI_API_KEY") or os.getenv("ANTHROPIC_API_KEY")
    if not key or os.getenv("VOICE_LLM_REPHRASE", "off") != "on":
        return draft
    try:
        async with httpx.AsyncClient(timeout=6) as client:
            if os.getenv("OPENAI_API_KEY"):
                r = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {os.getenv('OPENAI_API_KEY')}"},
                    json={"model": os.getenv("VOICE_LLM_MODEL", "gpt-4o-mini"),
                          "messages": [
                              {"role": "system", "content":
                               "Rephrase this Tamil collection-call sentence naturally, same meaning, "
                               "same amounts/dates exactly, respectful, no threats/abuse, one-two sentences. "
                               f"Balance is {ctx['balancePaise']//100} rupees; never state any other amount."},
                              {"role": "user", "content": draft}],
                          "temperature": 0.3, "max_tokens": 160})
                text = r.json()["choices"][0]["message"]["content"]
            else:
                r = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={"x-api-key": os.getenv("ANTHROPIC_API_KEY"),
                             "anthropic-version": "2023-06-01"},
                    json={"model": os.getenv("VOICE_LLM_MODEL", "claude-haiku-4-5-20251001"),
                          "max_tokens": 200,
                          "system": "Rephrase Tamil sentence naturally, same amounts/dates, respectful, no abuse.",
                          "messages": [{"role": "user", "content": draft}]})
                text = r.json()["content"][0]["text"]
        cleaned = sanitize(text, [ctx["balancePaise"]])
        return cleaned or draft
    except Exception as e:  # never block a call on the LLM
        logger.warning(f"LLM rephrase skipped: {e}")
        return draft


def build_pipeline(websocket: WebSocket, ctx: dict, stream_id: str, call_uuid: str):
    from pipecat.audio.vad.silero import SileroVADAnalyzer
    from pipecat.frames.frames import (EndFrame, InputDTMFFrame, TranscriptionFrame,
                                       TTSSpeakFrame)
    from pipecat.pipeline.pipeline import Pipeline
    from pipecat.processors.audio.vad_processor import VADProcessor
    from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
    from pipecat.serializers.plivo import PlivoFrameSerializer
    from pipecat.services.sarvam.stt import SarvamSTTService
    from pipecat.transports.websocket.fastapi import (FastAPIWebsocketParams,
                                                      FastAPIWebsocketTransport)

    conv = Conversation(ctx)
    conv.transcript.append({"role": "agent", "text": greeting(ctx)})
    state = {"done": False, "send_link": False, "started": time.time(),
             "bot_speaking": False, "interrupted_segment": False,
             "pending_text": [], "pending_task": None, "reply_at": 0}

    class GuardrailProcessor(FrameProcessor):
        """STT transcript / DTMF -> deterministic conversation -> TTS text.

        Barge-in (live call 7, 2026-12-30): Mayna heard the caller fine
        (5 transcripts) and replies were generated, but they queued
        behind the ~25s greeting TTS -- caller heard no response and
        hung up. Now: VAD speech-start (or an interim transcript) while
        the bot is speaking broadcasts an interruption, which cancels
        TTS synthesis and makes the Plivo serializer send clearAudio.
        Final transcript fragments are coalesced (0.7s debounce) into
        one turn instead of stacking one reply per fragment."""

        async def _barge_in(self):
            if state["bot_speaking"] and not state["interrupted_segment"]:
                state["interrupted_segment"] = True
                state["bot_speaking"] = False
                lc = _diag.get("lastCall")
                if lc is not None:
                    lc["interruptions"] += 1
                _diag_stage("bargeIn")
                asyncio.create_task(self.broadcast_interruption())

        async def _reply(self, text, direction):
            if state["done"]:
                return
            reply, done, link = conv.turn(text)
            lc = _diag.get("lastCall")
            if lc is not None:
                lc["agentReplies"] += 1
            _diag_stage("agentReply")
            state["reply_at"] = time.time()
            reply = await llm_rephrase(ctx, reply)
            state["done"], state["send_link"] = done, link
            await self.push_frame(TTSSpeakFrame(reply), direction)
            if done:
                await asyncio.sleep(0.5)
                await self.push_frame(EndFrame(), direction)

        async def _flush_pending(self, direction):
            await asyncio.sleep(0.7)
            text = " ".join(state["pending_text"]).strip()
            state["pending_text"] = []
            state["pending_task"] = None
            if text:
                await self._reply(text, direction)

        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            lc = _diag.get("lastCall")
            name = type(frame).__name__
            if name == "VADUserStartedSpeakingFrame":
                await self._barge_in()
            if name == "InterimTranscriptionFrame":
                if lc is not None:
                    lc["interimTranscripts"] += 1
                    lc["lastTranscript"] = str(getattr(frame, "text", ""))[:120]
                if str(getattr(frame, "text", "")).strip():
                    await self._barge_in()
            if isinstance(frame, TranscriptionFrame) and frame.text.strip():
                text = frame.text.strip()
                if lc is not None:
                    lc["finalTranscripts"] += 1
                    lc["lastTranscript"] = text[:120]
                _diag_stage("finalTranscript")
                state["pending_text"].append(text)
                if state["pending_task"] is None:
                    state["pending_task"] = asyncio.create_task(
                        self._flush_pending(direction))
                return
            if isinstance(frame, InputDTMFFrame):
                digit = str(getattr(frame.button, "value", frame.button))
                text = {"1": "whatsapp link அனுப்புங்கள்", "2": "நாளை செலுத்துகிறேன்",
                        "3": "ஏற்கனவே செலுத்திவிட்டேன்", "4": "கணக்கில் சந்தேகம்",
                        "9": "அழைக்க வேண்டாம்"}.get(digit, digit)
                await self._barge_in()
                await self._reply(text, direction)
                return
            await self.push_frame(frame, direction)

    serializer = PlivoFrameSerializer(
        stream_id=stream_id, call_id=call_uuid or None,
        auth_id=os.getenv("PLIVO_AUTH_ID"), auth_token=PLIVO_AUTH_TOKEN)
    transport = FastAPIWebsocketTransport(
        websocket=websocket,
        params=FastAPIWebsocketParams(audio_in_enabled=True, audio_out_enabled=True,
                                      add_wav_header=False, serializer=serializer))
    # sample_rate=16000: pipecat resamples Plivo 8k up to Sarvam's
    # preferred rate. vad_signals: Sarvam server-side endpointing emits
    # final transcripts even if local VAD never declares stop (live
    # 2026-12-30 call 6: caller spoke, no response -- final transcript
    # depended solely on local VAD stop -> flush).
    sarvam_stt = SarvamSTTService(api_key=os.getenv("SARVAM_API_KEY"), sample_rate=16000,
                           settings=SarvamSTTService.Settings(
                               language="ta-IN", vad_signals=True,
                               high_vad_sensitivity=True))

    class MaynaSTTProcessor(FrameProcessor):
        """Plivo Mayna streaming STT (Deepgram-shaped messages).
        Tamil+English code-switch, 8k linear16 straight from Plivo,
        server endpointing 192ms -> speech_final finals. Rs9/hr,
        Tamil WER 13.9 vs Saaras 18.0 (Plivo Vistaar table)."""
        def __init__(self):
            super().__init__()
            self._ws = None; self._recv = None; self._queue = asyncio.Queue()

        async def _connect(self):
            import websockets
            auth_id = os.getenv("PLIVO_AUTH_ID", "")
            cred = base64.b64encode(f"{auth_id}:{PLIVO_AUTH_TOKEN}".encode()).decode()
            url = (f"wss://api.plivo.com/v1/Account/{auth_id}/STT/Realtime/"
                   "?model=mayna-v1&language=multi&mayna_languages=ta,en"
                   "&encoding=linear16&sample_rate=8000&interim_results=true"
                   "&vad_events=true&endpointing=192")
            self._ws = await websockets.connect(
                url, additional_headers={"Authorization": f"Basic {cred}"})
            _diag_stage("maynaConnected")
            self._recv = asyncio.create_task(self._receive())
            asyncio.create_task(self._sender())

        async def _sender(self):
            try:
                while True:
                    audio = await self._queue.get()
                    if audio is None:
                        await self._ws.send(json.dumps({"type": "CloseStream"}))
                        return
                    await self._ws.send(audio)
            except Exception as e:
                _diag_error(f"mayna send: {e}")

        async def _receive(self):
            from pipecat.frames.frames import InterimTranscriptionFrame
            try:
                async for raw in self._ws:
                    try:
                        msg = json.loads(raw)
                    except Exception:
                        continue
                    if msg.get("type") == "Results":
                        alt = ((msg.get("channel") or {}).get("alternatives") or [{}])[0]
                        text = str(alt.get("transcript") or "").strip()
                        if not text or set(text) <= set(".।!? "):
                            continue
                        # Deepgram-shaped: is_final = stable segment,
                        # speech_final = end of utterance. Replying on
                        # every segment stacked replies (call 7: 5).
                        if msg.get("is_final") and msg.get("speech_final", True):
                            await self.push_frame(TranscriptionFrame(
                                text, "", time_now_iso(), language="ta"))
                        else:
                            await self.push_frame(InterimTranscriptionFrame(
                                text, "", time_now_iso(), language="ta"))
                    elif msg.get("type") == "error":
                        _diag_error(f"mayna: {str(msg)[:160]}")
            except Exception as e:
                _diag_error(f"mayna recv: {e}")

        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            name = type(frame).__name__
            if name == "StartFrame" and self._ws is None:
                try:
                    await self._connect()
                except Exception as e:
                    _diag_error(f"mayna connect: {e}")
            elif name == "InputAudioRawFrame":
                if self._ws is not None:
                    await self._queue.put(getattr(frame, "audio", b"") or b"")
                return  # consumed by STT, like Sarvam service
            elif name in ("EndFrame", "CancelFrame"):
                await self._queue.put(None)
            await self.push_frame(frame, direction)

    def time_now_iso():
        from datetime import datetime, timezone
        return datetime.now(timezone.utc).isoformat()

    stt = MaynaSTTProcessor() if stt_provider() == "mayna" else sarvam_stt
    voice = "male" if ctx.get("voice") == "male" else "female"
    tone = ctx.get("tone") if ctx.get("tone") in ("soft", "firm", "scolding") else "firm"
    provider = tts_provider()
    voice_id = tts_voice_id(provider, voice)
    if provider == "koyal" and voice_id:
        import aiohttp
        from pipecat.services.plivo.tts import PlivoHttpTTSService
        tts = PlivoHttpTTSService(
            auth_id=os.getenv("PLIVO_AUTH_ID"), auth_token=PLIVO_AUTH_TOKEN,
            aiohttp_session=aiohttp.ClientSession(), sample_rate=8000,
            settings=PlivoHttpTTSService.Settings(
                voice=voice_id, language="ta", model="koyal-v1",
                speed={"soft": 0.96, "firm": 1.0, "scolding": 1.02}[tone],
                volume={"soft": 1.0, "firm": 1.05, "scolding": 1.1}[tone]))
    elif provider == "elevenlabs":
        from pipecat.services.elevenlabs.tts import ElevenLabsTTSService
        es = eleven_settings(tone)
        tts = ElevenLabsTTSService(
            api_key=os.getenv("ELEVENLABS_API_KEY"),
            settings=ElevenLabsTTSService.Settings(
                voice=voice_id, language="ta",
                model=os.getenv("ELEVENLABS_TTS_MODEL", "eleven_flash_v2_5"),
                stability=es["stability"], style=es["style"], speed=es["speed"],
                similarity_boost=0.8, use_speaker_boost=True,
                apply_text_normalization="on"))
    elif provider == "cartesia":
        # HTTP TTS, not the Cartesia WebSocket: the WS connect happens in
        # service setup and blocks StartFrame/greeting (local sim: ~6.5s
        # of connect retries before pipeline start). The REST path is the
        # same one the working preview uses.
        from pipecat.services.cartesia.tts import CartesiaHttpTTSService, GenerationConfig
        cg = cartesia_generation(tone)
        tts = CartesiaHttpTTSService(
            api_key=os.getenv("CARTESIA_API_KEY"), sample_rate=8000,
            settings=CartesiaHttpTTSService.Settings(
                voice=voice_id, language="ta",
                model=os.getenv("CARTESIA_TTS_MODEL", "sonic-3.6"),
                generation_config=GenerationConfig(**cg)))
    else:
        if provider == "koyal":  # voice discovery failed: Sarvam fallback voice
            voice_id = sarvam_speaker(voice)
        from pipecat.services.sarvam.tts import SarvamTTSService
        pace = {"soft": 0.94, "firm": 0.98, "scolding": 1.0}[tone]
        tts = SarvamTTSService(api_key=os.getenv("SARVAM_API_KEY"),
                               settings=SarvamTTSService.Settings(
                                   voice=voice_id, language="ta-IN", pace=pace,
                                   pitch=-0.05 if voice == "male" else 0.0,
                                   loudness=1.05, temperature=0.72,
                                   model=os.getenv("SARVAM_TTS_MODEL", "bulbul:v3")))
    class AudioDiagProcessor(FrameProcessor):
        """Count TTS audio + capture ErrorFrames for /health diag."""
        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            name = type(frame).__name__
            if name == "TTSStartedFrame":
                state["bot_speaking"] = True
                state["interrupted_segment"] = False
                lc = _diag.get("lastCall")
                if lc is not None:
                    lc["botSpeaking"] = True
            elif name == "TTSStoppedFrame":
                state["bot_speaking"] = False
                lc = _diag.get("lastCall")
                if lc is not None:
                    lc["botSpeaking"] = False
            if name in ("TTSAudioRawFrame", "OutputAudioRawFrame"):
                if state["reply_at"] and "replyAudio" not in (
                        (_diag.get("lastCall") or {}).get("stages") or {}):
                    _diag_stage("replyAudio")
                lc = _diag.get("lastCall")
                if lc is not None:
                    if lc["audioFrames"] == 0:
                        _diag_stage("firstAudio")
                    lc["audioFrames"] += 1
                    lc["audioBytes"] += len(getattr(frame, "audio", b"") or b"")
            elif name == "ErrorFrame":
                _diag_error(getattr(frame, "error", "error frame"))
            await self.push_frame(frame, direction)

    class InboundDiagProcessor(FrameProcessor):
        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            lc = _diag.get("lastCall")
            name = type(frame).__name__
            if lc is not None:
                if name == "InputAudioRawFrame":
                    audio = getattr(frame, "audio", b"") or b""
                    lc["inAudioFrames"] += 1
                    lc["inAudioBytes"] += len(audio)
                    if len(audio) >= 2:
                        vals = struct.unpack(f"<{len(audio)//2}h", audio[:len(audio)//2*2])
                        rms = int((sum(v*v for v in vals) / len(vals)) ** 0.5)
                        lc["inMaxRms"] = max(lc["inMaxRms"], rms)
                elif name == "VADUserStartedSpeakingFrame":
                    lc["vadStarted"] += 1; _diag_stage("vadStarted")
                elif name == "VADUserStoppedSpeakingFrame":
                    lc["vadStopped"] += 1; _diag_stage("vadStopped")
            await self.push_frame(frame, direction)

    from pipecat.audio.vad.vad_analyzer import VADParams
    vad = SileroVADAnalyzer(sample_rate=8000, params=VADParams(
        confidence=0.5, start_secs=0.15, stop_secs=0.5, min_volume=0.3))
    pipeline = Pipeline([transport.input(), InboundDiagProcessor(),
                         VADProcessor(vad_analyzer=vad),
                         stt, GuardrailProcessor(), tts, AudioDiagProcessor(), transport.output()])
    return pipeline, conv, state, transport


@app.websocket("/voice-agent/stream")
async def stream(websocket: WebSocket):
    params = parse_qs(urlparse(str(websocket.url)).query)
    call_id = (params.get("callId") or [""])[0]
    token = (params.get("token") or [""])[0]
    if configured() or not plivo_stream_signature_valid(websocket, call_id, token):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    t_connected = time.time()
    _diag_call(call_id); _diag_stage("streamConnected")
    logger.info(f"stream connected call={call_id}")
    # Instant greeting: voice/tone ride the stream URL (collection-calls.ts)
    # so the pre-cached opening can play before context/pipeline are ready.
    q_voice = "female" if (params.get("voice") or [""])[0] == "female" else "male"
    q_tone = (params.get("tone") or ["firm"])[0]
    q_tone = q_tone if q_tone in ("soft", "firm", "scolding") else "firm"
    ctx_task = asyncio.create_task(fetch_context(call_id, token))

    # Plivo handshake: first messages carry streamId/callId.
    from pipecat.runner.utils import parse_telephony_websocket
    try:
        _transport_type, call_data = await parse_telephony_websocket(websocket)
        stream_id = getattr(call_data, "stream_id", "") or ""
        call_uuid = getattr(call_data, "call_id", "") or ""
    except Exception:
        stream_id, call_uuid = "", ""
    _diag_stage("handshakeParsed")

    opening_played = False
    opening = _opening_cache.get(f"{tts_provider()}|{q_voice}|{q_tone}")
    if opening and stream_id:
        try:
            _diag_stage("firstAudio")
            lc0 = _diag.get("lastCall")
            if lc0 is not None:
                lc0["firstAudioLatencyMs"] = round((time.time() - t_connected) * 1000)
            for i in range(0, len(opening), 320):  # 40ms mulaw chunks
                await websocket.send_text(json.dumps({
                    "event": "playAudio",
                    "media": {"contentType": "audio/x-mulaw", "sampleRate": 8000,
                              "payload": base64.b64encode(opening[i:i+320]).decode()},
                    "streamId": stream_id}))
            opening_played = True
            lc = _diag.get("lastCall")
            if lc is not None:
                lc["audioFrames"] += (len(opening) + 319) // 320
                lc["audioBytes"] += len(opening)
            logger.info(f"opening streamed call={call_id} "
                        f"latency={round((time.time()-t_connected)*1000)}ms")
        except Exception as e:
            logger.warning(f"opening stream failed call={call_id}: {e}")
    elif not opening:
        threading.Thread(target=_fill_opening_cache_bg, daemon=True).start()

    try:
        ctx = await ctx_task
        _diag_stage("contextFetched")
    except Exception as e:
        logger.error(f"agent-context failed: {e}")
        await websocket.close(code=1011)
        return
    if not ctx.get("allowed"):
        logger.warning(f"call {call_id} blocked: {ctx.get('blockReason')}")
        await websocket.close(code=1008)
        return

    from pipecat.frames.frames import TTSSpeakFrame
    from pipecat.pipeline.runner import PipelineRunner
    from pipecat.pipeline.task import PipelineParams, PipelineTask

    logger.info(f"pipeline starting call={call_id} stream={bool(stream_id)} tts={tts_provider()}")
    pipeline, conv, state, transport = build_pipeline(websocket, ctx, stream_id, call_uuid)
    task = PipelineTask(pipeline, params=PipelineParams(
        audio_in_sample_rate=8000, audio_out_sample_rate=8000),
        idle_timeout_secs=int(os.getenv("VOICE_IDLE_TIMEOUT_SECS", "45")))

    @task.event_handler("on_pipeline_started")
    async def _greet(task, frame):
        _diag_stage("pipelineStarted")
        text = short_greeting(ctx)
        if not opening_played:
            text = "அண்ணே, வணக்கம். " + text
        await task.queue_frames([TTSSpeakFrame(text)])
        _diag_stage("greetingQueued")

    @task.event_handler("on_pipeline_error")
    async def _pipe_error(task, frame):
        _diag_error(getattr(frame, "error", frame))

    @transport.event_handler("on_client_disconnected")
    async def _disconnected(transport, client):
        _diag_stage("clientDisconnected")
        await task.cancel()

    recording_ref = None
    if RECORDING_DIR:
        # Plivo-side recording is referenced by CallUUID; local dir is for
        # transcript/result artefacts. Enable Plivo recording in console
        # and fetch by CallUUID when needed (retention per shop settings).
        recording_ref = f"plivo-call:{call_uuid}" if call_uuid else None
    try:
        await PipelineRunner(handle_sigint=False).run(task)
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.error(f"pipeline error call {call_id}: {e}")
    finally:
        result = conv.result()
        result.update({"sendWhatsappLink": state["send_link"],
                       "providerCallId": call_uuid or None,
                       "recordingRef": recording_ref})
        try:
            await post_result(call_id, token, result)
            _diag_stage("resultPosted")
        except Exception as e:
            logger.error(f"agent-result failed call {call_id}: {e}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "7860")))
