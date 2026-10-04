"""Menemukan pustaka CUDA untuk ctranslate2 di Windows.

faster-whisper memakai ctranslate2, yang mencari `cublas64_12.dll` dan
`cudnn64_9.dll` lewat PATH sistem. PyTorch versi CUDA sudah membawa DLL itu di
`torch/lib`, tapi tidak mendaftarkannya untuk pustaka lain. Tanpa langkah ini
`ASR_DEVICE=cuda` gagal saat inferensi pertama dengan
"Library cublas64_12.dll is not found" — dan karena gagalnya di thread worker,
tidak ada pesan apa pun yang sampai ke layar.
"""

from __future__ import annotations

import logging
import os
import sys
from pathlib import Path

log = logging.getLogger("asr")


def register_cuda_libraries() -> bool:
    """Daftarkan folder DLL CUDA milik PyTorch. True kalau berhasil."""
    if sys.platform != "win32":
        return True  # di Linux ctranslate2 memakai rpath/LD_LIBRARY_PATH
    try:
        import torch
    except ImportError:
        return False

    lib = Path(torch.__file__).parent / "lib"
    if not (lib / "cublas64_12.dll").exists():
        return False

    os.add_dll_directory(str(lib))
    os.environ["PATH"] = f"{lib}{os.pathsep}{os.environ.get('PATH', '')}"
    log.info("Pustaka CUDA didaftarkan dari %s", lib)
    return True
