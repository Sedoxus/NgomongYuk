FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY services/nlu/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir -r requirements.txt

COPY services/nlu/data ./data
COPY --chmod=a+rX services/nlu/nlu ./nlu

# Default env yang mungkin diubah 
ENV NLU_MODEL_DIR=/app/nlu/model \
    PORT=8002

EXPOSE 8002

CMD ["sh","-c", "exec uvicorn nlu.app:app --host 0.0.0.0 --port ${PORT:-8002}"]