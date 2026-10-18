import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LandingFaq } from '../features/landing/LandingFaq';
import { LaneMap } from '../features/landing/LaneMap';
import { OrderPost } from '../features/landing/OrderPost';
import { TwoScreens } from '../features/landing/TwoScreens';
import '../features/landing/landing.css';

/**
 * Landing page produk di route `/`. Halaman ini punya scroll sendiri supaya
 * tetap bisa digulir walau mode kiosk (body overflow hidden) masih aktif.
 */
export function LandingPage() {
  const [isMotionPaused, setIsMotionPaused] = useState(false);

  return (
    <div
      className="landing h-full overflow-y-auto scroll-smooth bg-white font-sans text-[17px] leading-relaxed text-ink motion-reduce:scroll-auto"
      data-paused={isMotionPaused}
    >
      <header className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex min-h-16 max-w-[1200px] items-center justify-between gap-4 px-5">
          <a
            href="#mulai"
            className="signage text-[19px] font-black tracking-[-0.01em] text-ink no-underline"
          >
            NGOMONG<span className="text-brand">YUK</span>
          </a>
          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-7 text-[15px] font-semibold md:flex"
          >
            <a href="#lajur" className="text-ink-muted transition hover:text-ink">
              Cara kerja
            </a>
            <a href="#layar" className="text-ink-muted transition hover:text-ink">
              Dua layar
            </a>
            <a href="#faq" className="text-ink-muted transition hover:text-ink">
              Tanya jawab
            </a>
          </nav>
          <Link
            to="/order"
            className="inline-flex min-h-11 items-center rounded-md bg-brand px-4.5 text-[15px] font-bold text-white transition hover:bg-brand-dark"
          >
            Coba demo
          </Link>
        </div>
      </header>

      <section
        id="mulai"
        aria-labelledby="landing-title"
        className="scroll-mt-16 overflow-hidden bg-brand pt-16 text-white"
      >
        <div className="mx-auto grid max-w-[1200px] items-end gap-12 px-5 lg:grid-cols-[1.25fr_0.75fr] lg:gap-14">
          <div className="flex flex-col gap-7 pb-18">
            <p className="inline-flex items-center gap-2.5 self-start rounded border-[1.5px] border-white/60 px-3 py-1.5 font-receipt text-[13px] tracking-[0.06em]">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14" />
                <path d="M13 6l6 6-6 6" />
              </svg>
              PESAN DI SINI
            </p>
            <h1
              id="landing-title"
              className="signage text-[clamp(44px,7.6vw,104px)] leading-[0.92] font-black tracking-[-0.03em] uppercase"
            >
              Ngomong aja. Kami catat.
            </h1>
            <p className="max-w-[560px] text-[clamp(18px,1.7vw,21px)] leading-normal">
              Asisten suara untuk jendela drive-thru. Pelanggan memesan seperti biasa, pesanannya
              tercatat di struk, lalu langsung masuk ke layar dapur setelah dikonfirmasi.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <Link
                to="/order"
                className="inline-flex min-h-13.5 items-center rounded-md bg-white px-6.5 text-[17px] font-extrabold text-brand-dark transition hover:bg-paper"
              >
                Coba demo
              </Link>
              <a
                href="#lajur"
                className="inline-flex min-h-11 items-center text-base font-bold text-white underline underline-offset-[5px]"
              >
                Lihat cara kerjanya
              </a>
            </div>
          </div>

          <div className="flex justify-center lg:justify-end">
            <OrderPost
              isPaused={isMotionPaused}
              onTogglePause={() => setIsMotionPaused((paused) => !paused)}
            />
          </div>
        </div>
      </section>

      <LaneMap />
      <TwoScreens />
      <LandingFaq />

      <section aria-labelledby="closing-title" className="bg-ink py-24 text-white">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5">
          <div
            aria-hidden="true"
            className="h-1.5 max-w-[420px] bg-[repeating-linear-gradient(to_right,var(--color-lane)_0_36px,transparent_36px_60px)] opacity-85"
          />
          <h2
            id="closing-title"
            className="signage max-w-[900px] text-[clamp(36px,6vw,80px)] leading-[0.94] font-black tracking-[-0.03em] uppercase"
          >
            Siap mendengar pelanggan Anda?
          </h2>
          <p className="max-w-[560px] text-lg text-[#c9c5cd]">
            Coba pesan dengan suara di layar pemesanan, lalu lihat tiketnya muncul di layar dapur.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link
              to="/order"
              className="inline-flex min-h-13.5 items-center rounded-md bg-brand px-6.5 text-[17px] font-extrabold text-white transition hover:bg-brand-dark"
            >
              Coba demo
            </Link>
            <Link
              to="/kitchen"
              className="inline-flex min-h-11 items-center font-bold text-white underline underline-offset-[5px]"
            >
              Buka layar dapur
            </Link>
            <Link
              to="/menu"
              className="inline-flex min-h-11 items-center font-bold text-white underline underline-offset-[5px]"
            >
              Lihat menu board
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#2b2a2f] bg-ink py-6 text-[#9c98a1]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 text-sm">
          <span className="signage font-black text-white">
            NGOMONG<span className="text-brand">YUK</span>
          </span>
          <span>© 2026 NgomongYuk</span>
        </div>
      </footer>
    </div>
  );
}
