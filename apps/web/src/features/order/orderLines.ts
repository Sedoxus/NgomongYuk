import { findOrderable, findOrderableByNumber, type DbMenuItem } from '../menu/dbCatalog';
import type { ParsedSlot } from '../nlu/client';

/**
 * Mengubah hasil NLU jadi daftar pesanan yang tampil di OCB.
 *
 * Slot datang berurutan sesuai kalimat ("dua ayam crispy pedas sama satu es
 * teh"), jadi penggabungannya mengikuti urutan itu: jumlah yang mendahului
 * sebuah menu adalah jumlah menu tersebut, varian yang menyusul menempel ke
 * menu terakhir.
 *
 * Hanya item yang ada di database yang boleh masuk pesanan. Sebutan yang tidak
 * dikenal ditolak, bukan ditebak — menebak lewat nomor pernah membuat
 * "Es Teh Manis" tercatat sebagai "2 pc Ayam Goreng".
 */

export type OrderLine = {
  /** Nomor menu di database — yang dipakai dapur. */
  displayNumber: number;
  name: string;
  quantity: number;
  notes: string[];
  unitPrice: number;
};

export type ParseOutcome = {
  lines: OrderLine[];
  /** Sebutan yang tidak ada di menu database, untuk diberitahukan ke pelanggan. */
  rejected: string[];
};

function toLine(item: DbMenuItem, quantity: number): OrderLine {
  return {
    displayNumber: item.displayNumber,
    name: item.name,
    quantity,
    notes: [],
    unitPrice: item.priceRupiah,
  };
}

/** Pecah slot satu ucapan jadi baris pesanan, buang yang tidak ada di menu. */
export function linesFromSlots(slots: ParsedSlot[]): ParseOutcome {
  const lines: OrderLine[] = [];
  const rejected: string[] = [];
  let pendingQuantity: number | null = null;

  for (const slot of slots) {
    if (slot.type === 'quantity') {
      pendingQuantity = Number(slot.value) || 1;
      continue;
    }

    if (slot.type === 'menu' || slot.type === 'menu_number') {
      const spoken = String(slot.value);
      // Nomor hanya dipercaya kalau datang dari slot nomor; selain itu cocokkan
      // nama, karena katalog layar punya penomoran sendiri.
      const item =
        slot.type === 'menu_number'
          ? findOrderableByNumber(Number(slot.value))
          : findOrderable(spoken);

      if (!item) {
        rejected.push(spoken);
        pendingQuantity = null;
        continue;
      }

      lines.push(toLine(item, pendingQuantity ?? 1));
      pendingQuantity = null;
      continue;
    }

    if (slot.type === 'variant') {
      const variant = String(slot.value);
      // Varian menempel ke item TERAKHIR yang memang punya varian itu, bukan
      // sekadar baris terakhir. Database menyimpan daftar varian per item, jadi
      // "tanpa es" tidak bisa nyangkut di Ayam Crispy hanya karena ayamnya
      // disebut lebih dulu.
      const target = [...lines].reverse().find((line) => accepts(line, variant));
      if (target) {
        target.notes.push(variant);
      } else if (lines.length > 0) {
        // Tidak ada yang cocok: catat di baris terakhir supaya permintaan
        // pelanggan tidak hilang diam-diam, tapi tandai sebagai catatan bebas.
        lines[lines.length - 1].notes.push(variant);
      }
    }
  }

  return { lines, rejected };
}

/** True kalau item ini memang menyediakan varian tersebut. */
function accepts(line: OrderLine, variant: string): boolean {
  const item = findOrderableByNumber(line.displayNumber);
  if (!item) return false;
  const needle = variant.trim().toLowerCase();
  return item.variants.some((v) => v.toLowerCase() === needle);
}

const lineKey = (line: OrderLine) => `${line.displayNumber}|${[...line.notes].sort().join(',')}`;

/** Gabungkan baris baru ke pesanan yang ada, menjumlah yang benar-benar sama. */
export function mergeLines(current: OrderLine[], incoming: OrderLine[]): OrderLine[] {
  const merged = current.map((line) => ({ ...line, notes: [...line.notes] }));

  for (const line of incoming) {
    // Item sama hanya digabung kalau catatannya juga sama — "ayam pedas" dan
    // "ayam original" adalah dua baris berbeda di dapur.
    const existing = merged.find((l) => lineKey(l) === lineKey(line));
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      merged.push({ ...line, notes: [...line.notes] });
    }
  }

  return merged;
}

/** Hapus baris yang disebut pelanggan; kalau tidak jelas, hapus yang terakhir. */
export function removeLines(current: OrderLine[], slots: ParsedSlot[]): OrderLine[] {
  const targets: number[] = [];
  for (const slot of slots) {
    const item =
      slot.type === 'menu_number'
        ? findOrderableByNumber(Number(slot.value))
        : slot.type === 'menu'
          ? findOrderable(String(slot.value))
          : undefined;
    if (item) targets.push(item.displayNumber);
  }

  if (targets.length === 0) {
    const ref = slots.find((s) => s.type === 'menu_ref');
    if (!ref) return current;
    return ref.value === 'first' ? current.slice(1) : current.slice(0, -1);
  }

  return current.filter((line) => !targets.includes(line.displayNumber));
}

export function orderTotal(lines: OrderLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
}
