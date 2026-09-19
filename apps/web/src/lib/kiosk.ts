import { useEffect, useState } from 'react';

const STORAGE_KEY = 'ngomongyuk.kiosk';

function readInitial(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get('kiosk') === '1') return true;
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Mode kiosk: nav disembunyikan, scrollbar dimatikan.
 * Masuk/keluar lewat tombol di nav, tombol "K", atau ?kiosk=1 di URL.
 */
export function useKioskMode() {
  const [kiosk, setKiosk] = useState<boolean>(() => readInitial());

  useEffect(() => {
    document.body.dataset.kiosk = kiosk ? 'true' : 'false';
    try {
      localStorage.setItem(STORAGE_KEY, kiosk ? '1' : '0');
    } catch {
      /* storage tidak tersedia (mis. private mode) — abaikan */
    }
  }, [kiosk]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key.toLowerCase() === 'k') setKiosk((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return { kiosk, setKiosk, toggle: () => setKiosk((v) => !v) };
}
