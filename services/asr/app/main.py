from __future__ import annotations

from fastapi import FastAPI

import tempfile #file yg diupload disimpan sementara di disk 
import time # ngukur durasi
from faster_whisper import WhisperModel #modelnya
from fastapi import UploadFile, File #tipe fastAPi buat nerima file upload 



app = FastAPI(
    title="NgomongYuk ASR Service",
    version="0.1.0",
)

model = WhisperModel("small", # MODEL mana yang dipakai 
                        device="cpu",  # MODEL dijalankan di hardware mana (gw ga ada nvidia jadi pake cpu , kalo mau bisa ganti pake cuda -> GPU Nvidia)
                        compute_type="int8" # angka/model dihitung dengan presisi apa
                    )

@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "asr",
    }

@app.post('/transcribe')
async def transcribe(file: UploadFile = File(...)): 
    audio_bytes = await file.read()
    #bkin tempfile sementara di disk delete nya ga dulu, suffixnya .audio
    with tempfile.NamedTemporaryFile(delete=False, suffix=".audio") as tmp: 
        tmp.write(audio_bytes)
        tmp_path = tmp.name
    
    start = time.perf_counter()
    segments, info = model.transcribe(tmp_path , language="id", beam_size=5) #segments -> hasil transcribe * ga langsung digabung, info metadata nya 
    text = "".join(segment.text for segment in segments)
    seconds = time.perf_counter() - start
    return {
        "text": text.strip(),
        "language": info.language , 
        "duration": info.duration,
        "seconds": round(seconds, 2)
    }
