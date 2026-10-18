import type { ReactNode } from 'react';

const STATIONS: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: 'Pelanggan bicara',
    text: 'Langsung dari mobil, dengan bahasa sehari-hari. Kata-katanya tampil di layar selagi diucapkan.',
    icon: (
      <>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0" />
        <path d="M12 18v3" />
      </>
    ),
  },
  {
    title: 'Struk tercetak',
    text: 'Menu, jumlah, dan catatan seperti “tanpa acar” masuk ke struk saat itu juga.',
    icon: (
      <>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
        <path d="M9 8h6" />
        <path d="M9 12h6" />
      </>
    ),
  },
  {
    title: 'Pelanggan konfirmasi',
    text: 'Asisten membacakan ulang pesanannya. Pesanan baru dikirim setelah pelanggan bilang “iya, kirim”.',
    icon: <path d="M20 6L9 17l-5-5" />,
  },
  {
    title: 'Dapur memasak',
    text: 'Tiket muncul di layar dapur dengan bunyi, lalu berpindah sampai siap disajikan.',
    icon: (
      <>
        <path d="M4 12h16" />
        <path d="M6 12v5a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-5" />
        <path d="M9 8c0-2 1-3 3-3s3 1 3 3" />
      </>
    ),
  },
];

/** Lajur drive-thru dilihat dari atas: mobil berhenti di setiap pos. */
export function LaneMap() {
  return (
    <section
      id="lajur"
      aria-labelledby="lane-title"
      className="scroll-mt-16 bg-asphalt py-24 text-lane"
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-14 px-5">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
          <h2
            id="lane-title"
            className="signage max-w-[720px] text-[clamp(32px,4.6vw,60px)] leading-[0.98] font-black tracking-[-0.02em] uppercase"
          >
            Satu lajur, empat pos
          </h2>
          <p className="max-w-[380px] text-base text-lane-muted">
            Dari mobil berhenti sampai makanan siap, setiap pos punya tugasnya sendiri.
          </p>
        </div>

        <div className="lane">
          <div className="lane-road" aria-hidden="true" />
          <div className="lane-car" aria-hidden="true">
            <span className="lane-car-body" />
            <span className="lane-car-roof" />
            <span className="lane-car-glass" />
          </div>
          <ol className="grid gap-7 md:grid-cols-4 md:gap-6">
            {STATIONS.map((station) => (
              <li
                key={station.title}
                className="lane-station flex flex-col gap-3.5 md:items-center md:text-center"
              >
                <span
                  aria-hidden="true"
                  className="lane-station-badge grid size-13 place-items-center rounded-[14px] border-2 border-asphalt-edge bg-asphalt-raised text-lane"
                >
                  <svg
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {station.icon}
                  </svg>
                </span>
                <h3 className="text-[21px] font-extrabold">{station.title}</h3>
                <p className="text-[15px] leading-relaxed text-lane-muted">{station.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
