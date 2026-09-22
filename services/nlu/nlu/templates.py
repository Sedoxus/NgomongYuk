"""Template kalimat pemesanan drive-thru berbahasa Indonesia.

Placeholder yang menjadi slot:
    {qty} {menu} {variant} {num} {ref}
Placeholder pengisi (bukan slot):
    {lead} {tail} {polite} {filler} {conj}

Templatenya sengaja ditulis dalam ragam lisan (ada "nggak", "sama", "dong"),
bukan bahasa tulis baku, karena itulah yang keluar dari ASR.
"""

from __future__ import annotations

LEADS: tuple[str, ...] = (
    "saya pesan",
    "saya mau",
    "mau pesan",
    "aku pesan",
    "pesan",
    "minta",
    "tolong",
    "bisa minta",
    "mau",
    "order",
    "tambah",
)

TAILS: tuple[str, ...] = ("", "", "", "ya", "dong", "aja", "ya mbak", "ya mas")

POLITE: tuple[str, ...] = ("", "", "tolong", "permisi")

CONJ: tuple[str, ...] = ("sama", "dan", "terus", "plus", "plus satu lagi", "plus juga")

REFS: tuple[str, ...] = (
    "yang tadi",
    "yang pertama",
    "yang kedua",
    "yang terakhir",
    "yang barusan",
    "yang sebelumnya",
)

TEMPLATES: dict[str, tuple[str, ...]] = {
    "greeting": (
        "halo",
        "halo {tail}",
        "selamat pagi",
        "selamat siang",
        "selamat malam",
        "hai",
        "permisi",
        "halo mbak",
        "assalamualaikum",
    ),
    "query_menu": (
        "menunya apa aja",
        "ada menu apa aja",
        "{menu} ada",
        "{menu} masih ada",
        "{menu} berapa harganya",
        "harga {menu} berapa",
        "{num} itu apa",
        "ada {menu} nggak",
        "{menu} habis ya",
        "minumannya apa aja",
        "ada promo apa hari ini",
        "{menu} sama {menu} bedanya apa",
    ),
    "recommendation": (
        "enaknya pesan apa ya",
        "rekomendasi dong",
        "yang paling laris apa",
        "menu andalannya apa",
        "ada saran nggak",
        "yang pedas apa aja",
        "yang murah apa ya",
        "buat berdua enaknya apa",
        "yang seger apa ya",
    ),
    "add_order": (
        "{lead} {qty} {menu}",
        "{lead} {qty} {menu} {tail}",
        "{lead} {menu} {qty} {tail}",
        "{qty} {menu}",
        "{qty} {menu} {tail}",
        "{lead} {qty} {menu} {variant}",
        "{lead} {qty} {menu} {variant} {tail}",
        "{qty} {menu} {variant}",
        "{lead} {num} {qty}",
        "{lead} {num} {qty} {tail}",
        "{num} {qty} {variant}",
        "{lead} {qty} {menu} {conj} {qty} {menu}",
        "{qty} {menu} {conj} {qty} {menu}",
        "{lead} {qty} {menu} {variant} {conj} {qty} {menu}",
        "{polite} {lead} {qty} {menu} {conj} {qty} {menu} {tail}",
        "{filler} {lead} {qty} {menu}",
        "tambahin {qty} {menu} {tail}",
        "sekalian {qty} {menu}",
    ),
    "remove_item": (
        "hapus {menu}",
        "{menu} nya batal",
        "{menu} nya nggak jadi",
        "batalin {menu}",
        "hapus {ref}",
        "{ref} nggak jadi",
        "buang {menu} nya",
        "{menu} nya dihapus aja",
        "nggak jadi {menu} nya",
        "hapus {num}",
    ),
    "update_quantity": (
        "{menu} nya jadi {qty}",
        "jadiin {qty} {menu}",
        "ubah {menu} jadi {qty}",
        "{menu} nya {qty} aja",
        "{ref} jadi {qty}",
        "tambah {qty} lagi {menu} nya",
        "kurangi {menu} jadi {qty}",
        "{num} jadi {qty}",
    ),
    "update_variant": (
        "{menu} nya {variant}",
        "{menu} nya jadi {variant}",
        "ganti {menu} jadi {variant}",
        "{ref} {variant} aja",
        "yang {menu} {variant} ya",
        "{menu} nya minta {variant}",
        "{num} nya {variant}",
    ),
    "order_summary": (
        "pesanan saya apa aja",
        "coba ulangi pesanan saya",
        "totalnya berapa",
        "berapa semuanya",
        "sudah berapa totalnya",
        "pesanannya udah bener belum",
        "cek pesanan saya dong",
    ),
    "confirm_order": (
        "ya benar",
        "udah itu aja",
        "cukup",
        "iya betul",
        "oke lanjut",
        "sudah",
        "itu aja {tail}",
        "ya sudah itu saja",
        "fix itu aja",
        "sip lanjut bayar",
    ),
    "cancel_order": (
        "batalin semua",
        "batal semua",
        "hapus semua pesanan",
        "nggak jadi semua",
        "ulang dari awal",
        "reset aja",
        "batalin aja semuanya",
    ),
    "repeat": (
        "apa",
        "maaf apa",
        "bisa diulang",
        "tolong ulangi",
        "nggak kedengeran",
        "apa tadi",
        "ulangi dong",
        "kurang jelas",
    ),
    "other": (
        "toiletnya di mana",
        "bisa bayar pakai qris",
        "terima kasih",
        "bentar ya",
        "tunggu sebentar",
        "parkirnya di mana",
        "buka sampai jam berapa",
        "bisa pakai gopay",
        "wifi nya apa",
    ),
}

#: Potongan bahasa Inggris untuk menguji ketahanan terhadap campur kode.
CODE_MIX: tuple[tuple[str, str], ...] = (
    ("saya pesan", "i want"),
    ("saya mau", "can i get"),
    ("tambah", "add"),
    ("tanpa", "no"),
    ("sama", "and"),
    ("cukup", "that's all"),
    ("totalnya berapa", "how much is it"),
)
