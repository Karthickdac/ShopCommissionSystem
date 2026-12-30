FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY bot.py conversation.py ./
RUN useradd -m agent && mkdir -p /data/recordings && chown -R agent /app /data
USER agent
ENV PORT=7860 VOICE_RECORDING_DIR=/data/recordings
EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=5s CMD curl -fs http://127.0.0.1:7860/health || exit 1
CMD ["python", "bot.py"]
