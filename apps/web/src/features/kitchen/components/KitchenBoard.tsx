import { useEffect, useMemo, useRef, useState } from 'react';
import { KITCHEN_STATUSES, type KitchenOrder, type KitchenStatus } from '@ngomongyuk/contracts';
import { isMockDataSource, kitchenRepository, MockKitchenRepository } from '..';
import { useKitchenStore } from '../store';
import { KitchenColumn } from './KitchenColumn';

/** Bunyi pendek saat order baru masuk (WebAudio, tanpa file). */
function chime() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    /* autoplay diblokir sebelum interaksi — abaikan */
  }
}

function averageElapsed(orders: KitchenOrder[]): number {
  if (orders.length === 0) return 0;
  const now = Date.now();
  const total = orders.reduce(
    (sum, o) => sum + (now - new Date(o.confirmedAt ?? o.createdAt).getTime()),
    0,
  );
  return total / orders.length / 1000;
}

export function KitchenBoard() {
  const { orders, loading, error, pending, lastArrivalAt, connect, advance, load } =
    useKitchenStore();
  const [sound, setSound] = useState(true);
  const seenArrival = useRef<number | null>(null);

  useEffect(() => connect(), [connect]);

  useEffect(() => {
    if (lastArrivalAt && lastArrivalAt !== seenArrival.current) {
      seenArrival.current = lastArrivalAt;
      if (sound) chime();
    }
  }, [lastArrivalAt, sound]);

  const byStatus = useMemo(() => {
    const groups: Record<KitchenStatus, KitchenOrder[]> = {
      submitted: [],
      preparing: [],
      ready: [],
    };
    for (const o of orders) {
      const s = o.status as KitchenStatus;
      if (s in groups) groups[s].push(o);
    }
    for (const s of KITCHEN_STATUSES) {
      groups[s].sort(
        (a, b) =>
          new Date(a.confirmedAt ?? a.createdAt).getTime() -
          new Date(b.confirmedAt ?? b.createdAt).getTime(),
      );
    }
    return groups;
  }, [orders]);

  const active = byStatus.submitted.length + byStatus.preparing.length;
  const avg = averageElapsed([...byStatus.submitted, ...byStatus.preparing]);

  return (
    <div className="flex h-full flex-col gap-3 bg-canvas p-3">
      <header className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-2">
        <span className="h-6 w-2 rounded-sm bg-brand" aria-hidden="true" />
        <h1 className="font-display text-lg font-medium tracking-wide">DAPUR — Drive-Thru</h1>
        <span className="ml-auto text-xs text-ink-muted">
          {active} aktif · rata-rata {Math.floor(avg / 60)}:
          {String(Math.floor(avg % 60)).padStart(2, '0')}
        </span>
        <button
          type="button"
          onClick={() => setSound((v) => !v)}
          className="rounded-full border border-line px-3 py-1 text-xs text-ink-muted hover:bg-canvas"
          aria-pressed={sound}
        >
          {sound ? 'Suara: on' : 'Suara: off'}
        </button>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-full border border-line px-3 py-1 text-xs text-ink-muted hover:bg-canvas"
        >
          Muat ulang
        </button>
        {isMockDataSource && (
          <button
            type="button"
            onClick={() => (kitchenRepository as MockKitchenRepository).simulateIncomingOrder()}
            className="rounded-full bg-brand px-3 py-1 text-xs font-medium text-white hover:bg-brand-dark"
            title="Hanya di mode mock"
          >
            + Simulasi order
          </button>
        )}
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-brand/40 bg-brand/5 px-3 py-2 text-sm text-brand"
        >
          {error}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-3 gap-3">
        {KITCHEN_STATUSES.map((s) => (
          <KitchenColumn
            key={s}
            status={s}
            orders={byStatus[s]}
            pending={pending}
            onAdvance={(id) => void advance(id)}
          />
        ))}
      </div>

      {loading && orders.length === 0 && (
        <p className="text-center text-sm text-ink-faint">Memuat order…</p>
      )}
    </div>
  );
}
