"""Tes untuk prompt menu, penyaring halusinasi, dan LocalAgreement."""

from __future__ import annotations

from app.quality import (
    TranscriptStabilizer,
    common_prefix,
    initial_prompt,
    is_hallucination,
    menu_terms,
)


def test_menu_terms_dibaca_dari_katalog() -> None:
    terms = menu_terms()
    assert "Ayam Crispy" in terms
    # Alias ikut terbawa: pelanggan jarang menyebut nama resmi.
    assert "krispi" in terms


def test_prompt_menyebut_nama_menu() -> None:
    prompt = initial_prompt()
    assert prompt is not None
    assert "Ayam Crispy" in prompt


def test_frasa_halusinasi_dikenali() -> None:
    assert is_hallucination("Terima kasih.")
    assert is_hallucination("terima kasih telah menonton")
    assert is_hallucination("Thank you")


def test_ucapan_sungguhan_tidak_ikut_terbuang() -> None:
    assert not is_hallucination("dua ayam crispy pedas")
    # "terima kasih" di tengah kalimat bukan halusinasi.
    assert not is_hallucination("terima kasih, saya pesan dua ayam")


def test_common_prefix_berhenti_di_perbedaan() -> None:
    assert common_prefix(["dua", "ayam"], ["dua", "ayam", "crispy"]) == ["dua", "ayam"]
    assert common_prefix(["dua", "ayam"], ["tiga", "ayam"]) == []
    # Tanda baca dan huruf besar tidak dianggap perbedaan.
    assert common_prefix(["Dua,", "ayam"], ["dua", "ayam"]) == ["Dua,", "ayam"]


def test_stabilizer_mengunci_kata_yang_disepakati() -> None:
    s = TranscriptStabilizer()
    assert s.update("dua ayam", 1) == ("", "dua ayam")
    assert s.update("dua ayam crispy", 1) == ("dua ayam", "crispy")
    assert s.update("dua ayam crispy pedas", 1) == ("dua ayam crispy", "pedas")


def test_kata_terkunci_tidak_mundur_lagi() -> None:
    s = TranscriptStabilizer()
    s.update("dua ayam", 1)
    s.update("dua ayam crispy", 1)
    # Hipotesis berikutnya lebih pendek, tapi yang sudah terkunci tetap ada.
    committed, _ = s.update("dua ayam", 1)
    assert committed == "dua ayam"


def test_ucapan_baru_memulai_dari_nol() -> None:
    s = TranscriptStabilizer()
    s.update("dua ayam", 1)
    s.update("dua ayam crispy", 1)
    assert s.update("satu es teh", 2) == ("", "satu es teh")
