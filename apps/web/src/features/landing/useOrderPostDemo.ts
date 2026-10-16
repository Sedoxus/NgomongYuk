import { useEffect, useState } from 'react';

export type OrderPostPhase = 'hello' | 'listen' | 'think' | 'reply';

export type OrderPostDemoState = {
  /** Baris naskah yang sedang diputar; -1 saat asisten baru menyapa. */
  step: number;
  phase: OrderPostPhase;
  /** Jumlah kata ucapan pelanggan yang sudah tampil. */
  words: number;
};

type OrderPostLine = {
  say: string;
  reply: string;
  totalRupiah: number;
  submitted?: boolean;
};

/** Percakapan contoh di tiang pesan. Harga mengikuti menu seed. */
export const ORDER_POST_SCRIPT: readonly OrderPostLine[] = [
  {
    say: 'mau cheeseburger satu, nggak pakai acar',
    reply: 'Oke, Cheeseburger tanpa acar sudah ditambahkan. Mau tambah lagi?',
    totalRupiah: 28_000,
  },
  {
    say: 'sama ice lemon tea, udah itu aja',
    reply: 'Total Rp40.000. Kalau sudah benar, bilang “iya, kirim”.',
    totalRupiah: 40_000,
  },
  {
    say: 'iya, kirim',
    reply: 'Pesanan terkonfirmasi dengan nomor 0043.',
    totalRupiah: 40_000,
    submitted: true,
  },
];

const LAST_STEP = ORDER_POST_SCRIPT.length - 1;

export function wordsOf(step: number): string[] {
  return ORDER_POST_SCRIPT[step].say.split(' ');
}

export const ORDER_POST_START: OrderPostDemoState = { step: -1, phase: 'hello', words: 0 };

/** Bingkai terakhir, dipakai saat pengguna meminta gerak minimal. */
export const ORDER_POST_FINAL: OrderPostDemoState = {
  step: LAST_STEP,
  phase: 'reply',
  words: wordsOf(LAST_STEP).length,
};

/** Keadaan berikutnya dan berapa lama keadaan sekarang ditahan sebelum pindah. */
export function nextOrderPostState(state: OrderPostDemoState): {
  next: OrderPostDemoState;
  delayMs: number;
} {
  switch (state.phase) {
    case 'hello':
      return { next: { step: 0, phase: 'listen', words: 0 }, delayMs: 1800 };
    case 'listen':
      return state.words < wordsOf(state.step).length
        ? { next: { ...state, words: state.words + 1 }, delayMs: 240 }
        : { next: { ...state, phase: 'think' }, delayMs: 450 };
    case 'think':
      return { next: { ...state, phase: 'reply' }, delayMs: 850 };
    case 'reply':
      return state.step >= LAST_STEP
        ? { next: ORDER_POST_START, delayMs: 3800 }
        : { next: { step: state.step + 1, phase: 'listen', words: 0 }, delayMs: 2700 };
  }
}

/** Memutar naskah berulang; berhenti di tempat selama `isPaused`. */
export function useOrderPostDemo(isPaused: boolean): OrderPostDemoState {
  const [state, setState] = useState(ORDER_POST_START);

  useEffect(() => {
    if (isPaused) return;
    const { next, delayMs } = nextOrderPostState(state);
    const timer = window.setTimeout(() => setState(next), delayMs);
    return () => window.clearTimeout(timer);
  }, [isPaused, state]);

  return state;
}
