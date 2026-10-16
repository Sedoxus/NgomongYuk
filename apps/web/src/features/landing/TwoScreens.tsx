const KITCHEN_TICKETS = [
  {
    number: '0043',
    elapsed: '00:04',
    lines: ['1× Cheeseburger', '1× Ice Lemon Tea'],
    note: { after: 0, text: 'TANPA ACAR' },
    status: 'Pesanan Masuk',
    statusClass: 'bg-brand text-white',
    tilt: '-rotate-[1.5deg]',
  },
  {
    number: '0042',
    elapsed: '02:18',
    lines: ['1× Paket Nasi Ayam', '3× Es Teh Manis'],
    note: null,
    status: 'Sedang Dimasak',
    statusClass: 'bg-amber text-confirm-deep',
    tilt: 'rotate-1 translate-y-1.5',
  },
  {
    number: '0041',
    elapsed: '05:40',
    lines: ['2× Chicken Nugget', '1× French Fries'],
    note: null,
    status: 'Siap Disajikan',
    statusClass: 'bg-[#14773f] text-white',
    tilt: '-rotate-[0.5deg] translate-y-0.5',
  },
];

/** Pesanan yang sama dari dua sisi: jendela pesan dan dapur. */
export function TwoScreens() {
  return (
    <section id="layar" aria-labelledby="screens-title" className="scroll-mt-16 py-26">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-12 px-5">
        <h2
          id="screens-title"
          className="signage max-w-[760px] text-[clamp(32px,4.6vw,60px)] leading-[0.98] font-black tracking-[-0.02em] uppercase"
        >
          Satu pesanan, dua layar
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          <article className="flex flex-col gap-6 rounded-[10px] bg-canvas p-7">
            <div>
              <p className="font-receipt text-[13px] text-ink-muted">DI JENDELA PESAN</p>
              <h3 className="mt-1.5 text-[26px] leading-tight font-extrabold tracking-[-0.01em]">
                Pelanggan melihat struknya terisi
              </h3>
            </div>
            <div aria-hidden="true" className="rounded-lg bg-night p-4.5">
              <div className="mx-auto max-w-[300px] rounded-md bg-paper px-4 pt-4 pb-3.5 font-receipt text-[13px] text-paper-ink">
                <p className="text-center text-[11px] tracking-[0.24em] text-paper-muted">
                  NGOMONGYUK
                </p>
                <p className="mt-0.5 mb-2.5 text-center font-sans text-sm font-extrabold">
                  PESANAN ANDA
                </p>
                <div className="flex flex-col gap-1.5 border-t-[1.5px] border-dashed border-paper-line pt-2">
                  <div className="flex justify-between">
                    <span>1× Cheeseburger</span>
                    <span>28.000</span>
                  </div>
                  <span className="-mt-1 pl-[22px] text-[11px] text-[#7a4b00]">TANPA ACAR</span>
                  <div className="flex justify-between">
                    <span>1× Ice Lemon Tea</span>
                    <span>12.000</span>
                  </div>
                </div>
                <div className="mt-2.5 flex justify-between border-t-[1.5px] border-dashed border-paper-line pt-2 text-[15px]">
                  <span>TOTAL</span>
                  <span>Rp40.000</span>
                </div>
                <p className="mt-2.5 rounded bg-paper-mark p-1.5 text-center font-sans text-xs font-bold text-[#7a4b00]">
                  Katakan “iya, kirim”
                </p>
              </div>
            </div>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-base text-ink-muted">
              <li>Setiap item muncul begitu disebut, jadi salah dengar langsung ketahuan.</li>
              <li>Pesanan bisa diubah atau dibatalkan selama belum dikonfirmasi.</li>
            </ul>
          </article>

          <article className="flex flex-col gap-6 rounded-[10px] bg-canvas p-7">
            <div>
              <p className="font-receipt text-[13px] text-ink-muted">DI DAPUR</p>
              <h3 className="mt-1.5 text-[26px] leading-tight font-extrabold tracking-[-0.01em]">
                Juru masak menerima tiket yang sama
              </h3>
            </div>
            <div
              aria-hidden="true"
              className="ticket-rail grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-x-3.5 gap-y-5.5 px-2"
            >
              {KITCHEN_TICKETS.map((ticket) => (
                <div
                  key={ticket.number}
                  className={`kitchen-ticket px-3.5 pt-4 pb-3.5 font-receipt text-[13px] text-ink ${ticket.tilt}`}
                >
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl">{ticket.number}</span>
                    <span className="text-[11px] text-ink-muted">{ticket.elapsed}</span>
                  </div>
                  <div className="mt-2 mb-2.5">
                    {ticket.lines.map((line, index) => (
                      <div key={line}>
                        <p>{line}</p>
                        {ticket.note?.after === index && (
                          <p className="text-[11px] text-[#7a4b00]">{ticket.note.text}</p>
                        )}
                      </div>
                    ))}
                  </div>
                  <span
                    className={`inline-block rounded-[3px] px-[7px] py-0.5 font-sans text-[11px] font-bold ${ticket.statusClass}`}
                  >
                    {ticket.status}
                  </span>
                </div>
              ))}
            </div>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-base text-ink-muted">
              <li>Tiket masuk dengan bunyi di semua layar dapur, tanpa perlu refresh.</li>
              <li>Satu ketukan, atau tombol 1–8 di bump bar, memindahkan statusnya.</li>
            </ul>
          </article>
        </div>
      </div>
    </section>
  );
}
