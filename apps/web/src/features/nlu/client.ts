/**
 * Klien NLU: kirim transkrip final ke services/nlu, terima intent + slot.
 *
 * Dipanggil sekali per ucapan (saat ASR mengirim `final`), bukan tiap potongan
 * audio — parsing atas teks yang masih berubah hanya membuang komputasi dan
 * menghasilkan pesanan yang berkedip.
 */

export type SlotType = 'menu' | 'quantity' | 'variant' | 'menu_number' | 'menu_ref';

export type ParsedSlot = {
  type: SlotType;
  value: string | number;
  score: number;
  start: number;
  end: number;
  menu_item_id: string | null;
  display_number: number | null;
};

export type ParseResult = {
  text: string;
  normalized: string;
  tokens: string[];
  intent: string;
  confidence: number;
  slots: ParsedSlot[];
  tags: string[];
  needs_review: boolean;
  engine: 'rules' | 'model';
};

function defaultUrl(): string {
  return import.meta.env.VITE_NLU_URL ?? `http://${window.location.hostname}:8002`;
}

export async function parseText(
  text: string,
  options: { baseUrl?: string; sessionId?: string; signal?: AbortSignal } = {},
): Promise<ParseResult> {
  const response = await fetch(`${options.baseUrl ?? defaultUrl()}/parse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, session_id: options.sessionId ?? null }),
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(`NLU menolak permintaan (${response.status})`);
  }
  return (await response.json()) as ParseResult;
}
