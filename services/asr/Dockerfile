FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/opt/hf-cache

WORKDIR /app/asr

COPY services/asr/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

RUN python -c "from faster_whisper.utils import download_model; download_model('base'); download_model('small')" && chmod -R a+rX /opt/hf-cache

COPY services/nlu/data/menu.json /app/nlu/data/menu.json

COPY services/asr/app ./app

ENV ASR_PARTIAL_MODEL=base \
    ASR_FINAL_MODEL=small \
    ASR_DEVICE=cpu \
    ASR_COMPUTE_TYPE=int8 \
    ASR_VAD_MODE=silero \
    PORT=8001

EXPOSE 8001

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8001}"]
