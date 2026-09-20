import { useEffect, useRef, useState } from 'react';
import type { KitchenOrder } from '@ngomongyuk/contracts';
import { isMockDataSource, kitchenRepository, MockKitchenRepository } from '..';
import { BOARD_SLOTS, useKitchenStore } from '../store';
import { OrderTile } from './OrderTile';

const UNDO_WINDOW_MS = 6000;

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

function useClock(): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function KitchenBoard() {
  const { orders, error, lastBumped, lastArrivalAt, connect, bump, undo } = useKitchenStore();
  const seenArrival = useRef<number | null>(null);
  const clock = useClock();
  // Toast undo: hilang sendiri setelah UNDO_WINDOW_MS.
  const [undoExpired, setUndoExpired] = useState<KitchenOrder | null>(null);
  const undoVisible = lastBumped !== null && undoExpired !== lastBumped;

  useEffect(() => connect(), [connect]);

  useEffect(() => {
    if (lastArrivalAt && lastArrivalAt !== seenArrival.current) {
      seenArrival.current = lastArrivalAt;
      chime();
    }
  }, [lastArrivalAt]);

  useEffect(() => {
    if (!lastBumped) return;
    const id = setTimeout(() => setUndoExpired(lastBumped), UNDO_WINDOW_MS);
    return () => clearTimeout(id);
  }, [lastBumped]);

  // Keyboard = bump bar: 1–8 selesaikan tile ke-n, R undo, N simulasi order (mock).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const n = Number(e.key);
      if (n >= 1 && n <= BOARD_SLOTS) {
        const order = useKitchenStore.getState().orders[n - 1];
        if (order) void bump(order.id);
      } else if (e.key === 'r' || e.key === 'R') {
        void undo();
      } else if ((e.key === 'n' || e.key === 'N') && isMockDataSource) {
        (kitchenRepository as MockKitchenRepository).simulateIncomingOrder();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bump, undo]);

  const visible = orders.slice(0, BOARD_SLOTS);
  const waiting = orders.length - visible.length;

  return (
    <div className="relative flex h-full flex-col gap-2 bg-canvas p-3">
      <header className="flex items-center gap-3 px-1 text-sm">
        <span className="h-5 w-1.5 rounded-sm bg-brand" aria-hidden="true" />
        <h1 className="font-display text-base font-medium tracking-wide">DAPUR</h1>
        {waiting > 0 && (
          <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">
            {waiting} menunggu
          </span>
        )}
        <span className="ml-auto font-mono text-ink-muted">{clock}</span>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-brand/40 bg-brand/5 px-3 py-2 text-sm text-brand"
        >
          {error}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-2">
        {Array.from({ length: BOARD_SLOTS }, (_, i) => {
          const order = visible[i];
          return order ? (
            <OrderTile key={order.id} order={order} slot={i + 1} onBump={(id) => void bump(id)} />
          ) : (
            <div key={`empty-${i}`} className="rounded-lg border border-dashed border-line" />
          );
        })}
      </div>

      {undoVisible && (
        <div
          role="status"
          className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-ink px-4 py-2 text-sm text-white shadow-lg"
        >
          <span>Order {lastBumped?.orderNumber} selesai</span>
          <button
            type="button"
            onClick={() => void undo()}
            className="font-medium text-amber underline-offset-2 hover:underline"
          >
            Batalkan (R)
          </button>
        </div>
      )}
    </div>
  );
}
