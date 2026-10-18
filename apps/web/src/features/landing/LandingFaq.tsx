const QUESTIONS = [
  {
    question: 'Menu yang dikenali datang dari mana?',
    answer:
      'Dari menu di database Anda: nama, nomor, harga, dan ketersediaannya. Menu yang sedang habis tidak bisa masuk ke pesanan.',
  },
  {
    question: 'Bagaimana kalau pelanggan bicara tidak jelas?',
    answer:
      'Asisten meminta pelanggan mengulang atau memperjelas. Tidak ada item yang masuk ke struk hanya karena tebakan.',
  },
  {
    question: 'Bisakah pelanggan mengubah pesanannya?',
    answer:
      'Bisa, selama belum dikonfirmasi. Pelanggan bisa menambah atau menghapus item, mengubah jumlah, dan menambahkan catatan.',
  },
  {
    question: 'Bagaimana kalau pelanggan batal?',
    answer: 'Cukup bilang batal. Pesanan dibatalkan selama belum dikirim ke dapur.',
  },
  {
    question: 'Apakah layar dapur perlu di-refresh?',
    answer:
      'Tidak. Pesanan yang dikonfirmasi langsung muncul di semua layar dapur, dan perubahan statusnya ikut tersinkron.',
  },
  {
    question: 'Bahasa apa yang dipahami?',
    answer:
      'Bahasa Indonesia sehari-hari, termasuk ucapan santai seperti “udah itu aja” atau “yang manis apa?”.',
  },
];

/** Pertanyaan pemilik gerai sebelum memasang asisten suara. */
export function LandingFaq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-16 border-t border-line py-24"
    >
      <div className="mx-auto grid max-w-[1200px] gap-8 px-5 md:grid-cols-[0.8fr_1.2fr] md:gap-16">
        <div className="flex flex-col gap-4">
          <h2
            id="faq-title"
            className="signage text-[clamp(32px,4.2vw,52px)] leading-[0.98] font-black tracking-[-0.02em] uppercase"
          >
            Tanya jawab
          </h2>
          <p className="max-w-[380px] text-ink-muted">
            Hal yang biasanya ditanyakan pemilik gerai sebelum memasang asisten suara.
          </p>
        </div>
        <div className="border-b border-line">
          {QUESTIONS.map((item, index) => (
            <details
              key={item.question}
              className="faq-item border-t border-line"
              open={index === 0}
            >
              <summary className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-4 text-[19px] font-bold">
                {item.question}
                <svg
                  className="faq-icon flex-none"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14" />
                  <path d="M5 12h14" />
                </svg>
              </summary>
              <p className="mb-5.5 max-w-[620px] text-ink-muted">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
