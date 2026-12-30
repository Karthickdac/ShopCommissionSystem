"""SandhaiBook conversational collection-call agent.

Stack: Plivo bidirectional WebSocket audio streaming -> Pipecat pipeline
(FastAPIWebsocketTransport + PlivoFrameSerializer) -> Silero VAD (barge-in)
-> Sarvam Tamil STT -> deterministic guardrail processor (optional LLM
rephrase, sanitized) -> Sarvam Tamil TTS (male/female) -> Plivo.

Secrets env-only. No provider keys = this server refuses live calls;
the SandhaiBook page text-chat simulator covers simulation mode.
"""
import asyncio
import hashlib
import hmac
import base64
import os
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


def configured():
    missing = [k for k in ("PLIVO_AUTH_ID", "PLIVO_AUTH_TOKEN", "SARVAM_API_KEY",
                           "SANDHAIBOOK_APP_URL", "VOICE_AGENT_SHARED_SECRET")
               if not os.getenv(k)]
    return missing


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
    return {"ok": not missing, "service": "sandhaibook-voice-agent",
            "stack": "pipecat+plivo-websocket", "missingEnv": missing}


_tts_cache: dict = {}


@app.post("/tts-preview")
async def tts_preview(request: Request):
    """Real Sarvam Tamil TTS preview (Tamil picks ratan / ishita) for the
    SandhaiBook page. Server-to-server only: shared-secret header, the
    Sarvam key never leaves this service. Returns MP3 audio."""
    given = request.headers.get("x-voice-agent-secret", "")
    if len(AGENT_SECRET) < 16 or not hmac.compare_digest(given, AGENT_SECRET):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    if not os.getenv("SARVAM_API_KEY"):
        return JSONResponse({"error": "SARVAM_API_KEY not configured"}, status_code=503)
    body = await request.json()
    text = str(body.get("text") or "")[:2500].strip()
    if not text:
        return JSONResponse({"error": "text required"}, status_code=400)
    voice = "female" if body.get("voice") == "female" else "male"
    tone = body.get("tone") if body.get("tone") in ("soft", "firm", "scolding") else "firm"
    speaker = sarvam_speaker(voice)
    pace = {"soft": 0.94, "firm": 0.98, "scolding": 1.0}[tone]
    key = hashlib.sha256(f"{speaker}|{tone}|{text}".encode()).hexdigest()
    if key in _tts_cache:
        return Response(_tts_cache[key], media_type="audio/mpeg",
                        headers={"X-Sarvam-Speaker": speaker, "X-TTS-Cache": "hit"})
    async with httpx.AsyncClient(timeout=45) as client:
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
    if r.status_code != 200:
        logger.warning(f"sarvam tts preview failed {r.status_code}")
        return JSONResponse({"error": f"sarvam tts failed ({r.status_code})"},
                            status_code=502)
    audios = r.json().get("audios") or []
    if not audios:
        return JSONResponse({"error": "sarvam returned no audio"}, status_code=502)
    audio = base64.b64decode("".join(audios))
    if len(_tts_cache) >= 40:
        _tts_cache.pop(next(iter(_tts_cache)))
    _tts_cache[key] = audio
    return Response(audio, media_type="audio/mpeg",
                    headers={"X-Sarvam-Speaker": speaker, "X-TTS-Cache": "miss"})


def plivo_stream_signature_valid(ws: WebSocket, call_id: str, token: str) -> bool:
    """Validate X-Plivo-Signature-V3 over the public stream URL + nonce.
    Falls back to the per-call token (HMAC issued by SandhaiBook) when
    PUBLIC_WS_URL is unset — token is always required either way."""
    if not token or not call_id:
        return False
    sig = ws.headers.get("x-plivo-signature-v3") or ws.headers.get("x-plivo-signature-ma-v3")
    nonce = ws.headers.get("x-plivo-signature-v3-nonce")
    if PUBLIC_WS_URL and PLIVO_AUTH_TOKEN and sig and nonce:
        url = f"{PUBLIC_WS_URL}?callId={call_id}&token={token}"
        expected = base64.b64encode(
            hmac.new(PLIVO_AUTH_TOKEN.encode(), f"{url}.{nonce}".encode(),
                     hashlib.sha256).digest()).decode()
        return any(hmac.compare_digest(expected, s.strip()) for s in sig.split(","))
    return True  # token checked against SandhaiBook in agent-context fetch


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
    from pipecat.services.sarvam.tts import SarvamTTSService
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
    voice_id = sarvam_speaker("male" if ctx.get("voice") == "male" else "female")
    pace = {"soft": 0.94, "firm": 0.98, "scolding": 1.0}.get(ctx.get("tone"), 0.98)
    tts = SarvamTTSService(api_key=os.getenv("SARVAM_API_KEY"),
                           settings=SarvamTTSService.Settings(
                               voice=voice_id, language="ta-IN", pace=pace,
                               pitch=-0.05 if ctx.get("voice") == "male" else 0.0,
                               loudness=1.05, temperature=0.72,
                               model=os.getenv("SARVAM_TTS_MODEL", "bulbul:v3")))
    pipeline = Pipeline([transport.input(),
                         VADProcessor(vad_analyzer=SileroVADAnalyzer()),
                         stt, GuardrailProcessor(), tts, transport.output()])
    return pipeline, conv, state


@app.websocket("/voice-agent/stream")
async def stream(websocket: WebSocket):
    params = parse_qs(urlparse(str(websocket.url)).query)
    call_id = (params.get("callId") or [""])[0]
    token = (params.get("token") or [""])[0]
    if configured() or not plivo_stream_signature_valid(websocket, call_id, token):
        await websocket.close(code=1008)
        return
    await websocket.accept()
    try:
        ctx = await fetch_context(call_id, token)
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

    pipeline, conv, state = build_pipeline(websocket, ctx, stream_id, call_uuid)
    task = PipelineTask(pipeline, params=PipelineParams(
        audio_in_sample_rate=8000, audio_out_sample_rate=8000),
        idle_timeout_secs=int(os.getenv("VOICE_IDLE_TIMEOUT_SECS", "45")))

    @task.event_handler("on_pipeline_started")
    async def _greet(task, frame):
        await task.queue_frames([TTSSpeakFrame(greeting(ctx))])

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
        except Exception as e:
            logger.error(f"agent-result failed call {call_id}: {e}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "7860")))
