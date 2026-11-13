#Running
# services\asr\.venv\Scripts\python.exe services\asr\scripts\eval_asr.py
from __future__ import annotations
import re
import json
import sys
import time
import wave
from pathlib import Path



import numpy as np

ASR_ROOT = Path(__file__).resolve().parents[1]
if str(ASR_ROOT) not in sys.path:
    sys.path.insert(0, str(ASR_ROOT))

SAMPLE_RATE = 16_000
CHUNK_SAMPLES = 3_200  # 200 ms @ 16 kHz

DIGIT_WORDS = {
    "0": "nol", "1": "satu", "2": "dua", "3": "tiga", "4": "empat",
    "5": "lima"}

# samain format 2 ayam vs dua ayam dianggap sama 
def normalize_text(text: str) -> str:
    cleaned = re.sub(r"[^\w\s]", " ", text.lower()) #. , ! - jadi " "
    words = [DIGIT_WORDS.get(w,w) for w in cleaned.split()]
    return " ".join(words)

# levenstein dp
def compute_wer(reference: str, hypothesis: str) -> tuple[int, int]:
    ref = normalize_text(reference).split()
    hyp = normalize_text(hypothesis).split()
    n, m = len(ref), len(hyp)
    if n == 0: 
        return (m , 0)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        dp[i][0] = i
    for j in range(1, m + 1):
        dp[0][j] = j

    for i in range(1, n + 1):
        for j in range(1, m + 1):
            if ref[i - 1] == hyp[j - 1]:
                dp[i][j] = dp[i - 1][j - 1]
            else:
                dp[i][j] = 1 + min(
                    dp[i - 1][j - 1],  # ganti (Substitution)
                    dp[i - 1][j],      # hapus (Deletion)
                    dp[i][j - 1],      # tambah (Insertion)
                )
    return (dp[n][m], n)

#noise experiment 
def add_white_noise(audio: np.ndarray, snr_db: float, seed: int = 42) -> np.ndarray:
    # 1. Buat salinan bertipe float32 supaya audio asli tidak ikut termodifikasi
    signal = audio.astype(np.float32, copy=True)
    if signal.size == 0: 
        return signal
    #2. Ukur daya rata rata 
    active = signal[np.abs(signal) >= 0.01]
    pool = active if active.size > 0 else signal
    signal_power = float(np.mean(pool ** 2))
    if signal_power <= 0.0: 
        return signal

    #3. hitung noise target dari snr_db (7db = ~1/5 signal power)
    noise_pow = signal_power/ (10.0 ** (snr_db / 10.0))

    #4. taro noise acak
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, float(np.sqrt(noise_pow)) , size=signal.shape)

    # 5. Campur suara + desis, lalu potong ke batas aman [-1.0, 1.0] bertipe float32
    return np.clip(signal + noise , -1.0, 1.0).astype(np.float32) 
    

def save_wav(audio: np.ndarray, path: Path) -> None:
    pcm16 = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as f:
        f.setnchannels(1)      # Mono
        f.setsampwidth(2)      # 16-bit
        f.setframerate(SAMPLE_RATE)
        f.writeframes(pcm16.tobytes()) 
    


#ngecek rekaman audio ini ada suara org ngomong / hening doang nnti kalo true lgsg kasih ke whisper
def has_speech(audio: np.ndarray, vad) -> bool:
    
    vad.reset()
    for start in range(0, audio.size, CHUNK_SAMPLES): 
        chunk = audio[start : start +CHUNK_SAMPLES]
        if vad.speech_probability(chunk) >= 0.5: 
            return True
    return False


def evaluate_file(
    audio_path: Path,
    reference: str,
    condition: str,
    *,
    vad: object,
    snr_db: float | None = None,
) -> dict:
    from faster_whisper.audio import decode_audio
    from app.main import transcribe_buffer

    #1. Buka audio , ubah ke sample rate dan float32
    decoded = decode_audio(str(audio_path), sampling_rate=SAMPLE_RATE)
    audio = np.asarray(decoded, dtype=np.float32)
    duration_sec = audio.size / SAMPLE_RATE

    #kalo ada snr kt kasih white noise
    if snr_db is not None: 
        audio = add_white_noise(audio, snr_db)
    
    #hitung latency transcription, simulasi VAD dan masukin ke Whisper
    t0 = time.perf_counter()
    if has_speech(audio, vad): 
        hypothesis = transcribe_buffer(audio, beam_size=5, final=True)
    else: 
        hypothesis = ""
    elapsed_sec = time.perf_counter() - t0

    #hitung metrik (latency, rtf , wer)
    latency_ms = elapsed_sec * 1000.0
    rtf = elapsed_sec / duration_sec if duration_sec > 0 else 0.0
    errors, ref_words = compute_wer(reference, hypothesis)

    return {
        "condition": condition,
        "audio": audio_path.name,
        "duration_sec": round(duration_sec, 2),
        "reference": reference,
        "hypothesis": hypothesis,
        "errors": errors,
        "ref_words": ref_words,
        "latency_ms": round(latency_ms, 1),
        "rtf": round(rtf, 3),
    }



def run_evaluation(manifest_path: Path, snr_levels: tuple[float, ...] = (7.0,)) -> None:
    from app.main import create_vad, transcribe_buffer
    from collections import defaultdict

    #1. baca manifest.json
    manifest_file = Path(manifest_path)
    items = json.loads(manifest_file.read_text(encoding="utf-8"))
    base_dir = manifest_file.parent
    
    #1x whisper load
    transcribe_buffer(np.zeros(SAMPLE_RATE, dtype=np.float32), final=True)

    results = []
    vad = create_vad()
    for item in items: 
        audio_path = Path(item["audio"])
        if not audio_path.is_absolute(): 
            audio_path = base_dir / audio_path
        ref = item["reference"]
        condition = item.get("condition", "clean")

        # 1. Evaluasi audio asli (clean)
        results.append(evaluate_file(audio_path, ref, condition, vad=vad))

        # 2. Kalau audio clean, export file .wav bising fisik ke disk lalu uji
        if condition == "clean":
            from faster_whisper.audio import decode_audio
            clean_audio = np.asarray(decode_audio(str(audio_path), sampling_rate=SAMPLE_RATE), dtype=np.float32)

            for snr in snr_levels: 
                label = f"noise_{int(snr)}db"
                noisy_filename = f"{audio_path.stem}_{label}.wav"
                noisy_path = audio_path.parent / noisy_filename

                if not noisy_path.exists():
                    noisy_audio = add_white_noise(clean_audio, snr)
                    save_wav(noisy_audio, noisy_path)
                    print(f"File bising disimpan ke disk: {noisy_path.name}")

                results.append(evaluate_file(noisy_path, ref, label, vad=vad))
    #grouped biar loop nya gampang per condition (clean vs noise 7db)
    grouped = defaultdict(list)
    for r in results: 
        grouped[r["condition"]].append(r)
    print("\n" + "=" * 72)
    print("HASIL EVALUASI ASR ")
    print("=" * 72)

    #bagian print untuk keperluan laporan aja 
    for cond, records in grouped.items():
        print(f"\n--- RINCIAN PER FILE AUDIO (Kondisi: {cond}) ---")
        print(f"{'File':<16} {'Durasi':<8} {'Kata / Salah':<16} {'WER (%)':<10} {'Latency':<12} {'RTF':<8}")
        print("-" * 72)
        for x in records:
            wer_item = (x["errors"] / x["ref_words"] * 100) if x["ref_words"] > 0 else 0.0
            kata_info = f"{x['ref_words']} kata / {x['errors']} salah"
            print(f"{x['audio']:<16} {x['duration_sec']:<6.1f}s  {kata_info:<16} {wer_item:<8.1f}%  {x['latency_ms']:<10.1f}ms {x['rtf']:<8.3f}")
        # Baris TOTAL KESELURUHAN untuk kondisi ini
        tot_err = sum(x["errors"] for x in records)
        tot_ref = sum(x["ref_words"] for x in records)
        tot_wer = (tot_err / tot_ref * 100) if tot_ref > 0 else 0.0
        avg_lat = sum(x["latency_ms"] for x in records) / len(records)
        avg_rtf = sum(x["rtf"] for x in records) / len(records)
        print("-" * 72)
        print(f">> REKAP TOTAL {cond.upper()}:")
        print(f"   Total Kata = {tot_ref} | Total Salah = {tot_err} | WER = {tot_wer:.2f}%")
        print(f"   Avg Latency = {avg_lat:.1f} ms | Avg RTF = {avg_rtf:.3f}\n")

    wrong_cases = [r for r in results if r["errors"] > 0]
    if wrong_cases:
        print("\n" + "=" * 65)
        print(f"DAFTAR KESALAHAN UNTUK ERROR ANALYSIS ({len(wrong_cases)} kasus)")
        print("=" * 65)
        for r in wrong_cases:
            print(f"[{r['condition']}] {r['audio']}")
            print(f"  Teks Asli  : {r['reference']}")
            print(f"  Teks Model : {r['hypothesis']}")
            print(f"  Salah      : {r['errors']} dari {r['ref_words']} kata")
            print("-" * 40)

if __name__ == "__main__":
    default_manifest = Path(__file__).with_name("manifest.json")
    run_evaluation(default_manifest)
