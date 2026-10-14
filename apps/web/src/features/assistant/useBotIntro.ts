import { useEffect, useState } from 'react';
import { useMediaQuery } from '../../lib/useMediaQuery';
import type { BotIntroStage } from './botMode';

/** Selaras dengan durasi animasi `bot-enter` di bot-avatar.css. */
const ENTER_MS = 1400;
const HELLO_MS = 2000;

/**
 * Tahap intro bot. Intro diputar lagi setiap `run` berubah (pelanggan baru),
 * dan dilewati bila pengguna meminta gerak minimal.
 */
export function useBotIntro(run: number): BotIntroStage {
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [progress, setProgress] = useState<{ run: number; stage: BotIntroStage }>({
    run: -1,
    stage: 'enter',
  });

  useEffect(() => {
    if (prefersReducedMotion) return;
    const timers = [
      window.setTimeout(() => setProgress({ run, stage: 'hello' }), ENTER_MS),
      window.setTimeout(() => setProgress({ run, stage: 'done' }), ENTER_MS + HELLO_MS),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [run, prefersReducedMotion]);

  if (prefersReducedMotion) return 'done';
  return progress.run === run ? progress.stage : 'enter';
}
