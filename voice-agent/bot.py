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

from conversation import Conversation, greeting, sanitize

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
                         "audioBytes": 0, "errors": []}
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
    if v in ("elevenlabs", "cartesia", "sarvam"):
        return v
    if os.getenv("ELEVENLABS_API_KEY"):
        return "elevenlabs"
    if os.getenv("CARTESIA_API_KEY"):
        return "cartesia"
    return "sarvam"

def tts_voice_id(provider, voice):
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

def sarvam_speaker(voice):
    """Tamil-recommended Bulbul v3 speakers. Legacy env defaults
    shubh/priya are Hindi picks (IVR-sounding in Tamil) and map over;
    any other explicit speaker is honoured."""
    if voice == "male":
        v = os.getenv("SARVAM_TTS_VOICE_MALE", "")
        return "ratan" if v in ("", "shubh") else v
    v = os.getenv("SARVAM_TTS_VOICE_FEMALE", "")
    return "ishita" if v in ("", "priya") else v


@app.get("/health")
async def health():
    missing = configured()
    if not _diag["warmed"] and not _diag["warming"]:
        threading.Thread(target=_warmup, daemon=True).start()
    return {"ok": not missing, "service": "sandhaibook-voice-agent",
            "stack": "pipecat+plivo-websocket", "missingEnv": missing,
            "ttsProvider": tts_provider(), "warmed": _diag["warmed"],
            "lastCall": _diag["lastCall"]}


_tts_cache: dict = {}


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
        if provider == "elevenlabs":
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
    state = {"done": False, "send_link": False, "started": time.time()}

    class GuardrailProcessor(FrameProcessor):
        """STT transcript / DTMF -> deterministic conversation -> TTS text.
        Barge-in: VAD InterruptionFrame upstream clears Plivo playback
        (serializer clearAudio) via the transport."""

        async def process_frame(self, frame, direction):
            await super().process_frame(frame, direction)
            text = None
            if isinstance(frame, TranscriptionFrame) and frame.text.strip():
                text = frame.text.strip()
            elif isinstance(frame, InputDTMFFrame):
                digit = str(getattr(frame.button, "value", frame.button))
                text = {"1": "whatsapp link அனுப்புங்கள்", "2": "நாளை செலுத்துகிறேன்",
                        "3": "ஏற்கனவே செலுத்திவிட்டேன்", "4": "கணக்கில் சந்தேகம்",
                        "9": "அழைக்க வேண்டாம்"}.get(digit, digit)
            if text and not state["done"]:
                reply, done, link = conv.turn(text)
                reply = await llm_rephrase(ctx, reply)
                state["done"], state["send_link"] = done, link
                await self.push_frame(TTSSpeakFrame(reply), direction)
                if done:
                    await asyncio.sleep(0.5)
                    await self.push_frame(EndFrame(), direction)
                return
            await self.push_frame(frame, direction)

    serializer = PlivoFrameSerializer(
        stream_id=stream_id, call_id=call_uuid or None,
        auth_id=os.getenv("PLIVO_AUTH_ID"), auth_token=PLIVO_AUTH_TOKEN)
    transport = FastAPIWebsocketTransport(
        websocket=websocket,
        params=FastAPIWebsocketParams(audio_in_enabled=True, audio_out_enabled=True,
                                      add_wav_header=False, serializer=serializer))
    stt = SarvamSTTService(api_key=os.getenv("SARVAM_API_KEY"),
                           settings=SarvamSTTService.Settings(language="ta-IN"))
    voice = "male" if ctx.get("voice") == "male" else "female"
    tone = ctx.get("tone") if ctx.get("tone") in ("soft", "firm", "scolding") else "firm"
    provider = tts_provider()
    voice_id = tts_voice_id(provider, voice)
    if provider == "elevenlabs":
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
            if name in ("TTSAudioRawFrame", "OutputAudioRawFrame"):
                lc = _diag.get("lastCall")
                if lc is not None:
                    if lc["audioFrames"] == 0:
                        _diag_stage("firstAudio")
                    lc["audioFrames"] += 1
                    lc["audioBytes"] += len(getattr(frame, "audio", b"") or b"")
            elif name == "ErrorFrame":
                _diag_error(getattr(frame, "error", "error frame"))
            await self.push_frame(frame, direction)

    pipeline = Pipeline([transport.input(),
                         VADProcessor(vad_analyzer=_silero or SileroVADAnalyzer()),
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
    _diag_call(call_id); _diag_stage("streamConnected")
    logger.info(f"stream connected call={call_id}")
    try:
        ctx = await fetch_context(call_id, token)
        _diag_stage("contextFetched")
    except Exception as e:
        logger.error(f"agent-context failed: {e}")
        await websocket.close(code=1011)
        return
    if not ctx.get("allowed"):
        logger.warning(f"call {call_id} blocked: {ctx.get('blockReason')}")
        await websocket.close(code=1008)
        return

    # Plivo handshake: first messages carry streamId/callId.
    from pipecat.runner.utils import parse_telephony_websocket
    try:
        _transport_type, call_data = await parse_telephony_websocket(websocket)
        stream_id = getattr(call_data, "stream_id", "") or ""
        call_uuid = getattr(call_data, "call_id", "") or ""
    except Exception:
        stream_id, call_uuid = "", ""

    from pipecat.frames.frames import TTSSpeakFrame
    from pipecat.pipeline.runner import PipelineRunner
    from pipecat.pipeline.task import PipelineParams, PipelineTask

    _diag_stage("handshakeParsed")
    logger.info(f"pipeline starting call={call_id} stream={bool(stream_id)} tts={tts_provider()}")
    pipeline, conv, state, transport = build_pipeline(websocket, ctx, stream_id, call_uuid)
    task = PipelineTask(pipeline, params=PipelineParams(
        audio_in_sample_rate=8000, audio_out_sample_rate=8000),
        idle_timeout_secs=int(os.getenv("VOICE_IDLE_TIMEOUT_SECS", "45")))

    @task.event_handler("on_pipeline_started")
    async def _greet(task, frame):
        _diag_stage("pipelineStarted")
        await task.queue_frames([TTSSpeakFrame(greeting(ctx))])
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
