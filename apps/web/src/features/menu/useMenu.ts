import { useCallback, useEffect, useState } from 'react';
import type { MenuListResponse } from '@ngomongyuk/contracts';
import { HttpError } from '../api/http';
import { fetchMenu } from './client';

export function useMenu() {
  const [menu, setMenu] = useState<MenuListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    void fetchMenu({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setMenu(result);
        setError(null);
        setIsLoading(false);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof HttpError ? reason.message : 'Gagal memuat menu. Coba lagi.');
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setMenu(null);
    setError(null);
    setIsLoading(true);
    setAttempt((current) => current + 1);
  }, []);

  return { menu, isLoading, error, retry };
}
