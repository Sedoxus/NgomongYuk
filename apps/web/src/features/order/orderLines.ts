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

/**
 * Token tanpa huruf maupun angka — "." dan "," yang ikut dari ASR.
 *
 * Whisper menutup kalimat dengan titik, dan model slot sesekali menandainya
 * sebagai awal nama menu. Dibiarkan lewat, pelanggan dibalas ". tidak ada di
 * menu kami." Ini bukan sebutan yang salah, ini bukan sebutan sama sekali.
 */
const isPunctuationOnly = (value: string) => !/[\p{L}\p{N}]/u.test(value);

/** Pecah slot satu ucapan jadi baris pesanan, buang yang tidak ada di menu. */
export function linesFromSlots(slots: ParsedSlot[]): ParseOutcome {
  const lines: OrderLine[] = [];
  const rejected: string[] = [];
  let pendingQuantity: number | null = null;
  /** Baris yang jumlahnya benar-benar disebut, bukan diisi bawaan 1. */
  const counted = new Set<OrderLine>();

  for (const slot of slots) {
    if (slot.type === 'quantity') {
      const value = Number(slot.value) || 1;
      const last = lines[lines.length - 1];
      // Jumlah bisa datang setelah nama menu ("ayam crispy 5", "ayam
      // crispynya kurangin 5"). Kalau baris terakhir belum disebut jumlahnya,
      // angka ini miliknya; kalau sudah, berarti angka ini untuk menu
      // berikutnya ("dua ayam sama satu es teh").
      if (last && !counted.has(last) && pendingQuantity === null) {
        last.quantity = value;
        counted.add(last);
      } else {
        pendingQuantity = value;
      }
      continue;
    }

    if (slot.type === 'menu' || slot.type === 'menu_number') {
      const spoken = String(slot.value);
      if (isPunctuationOnly(spoken)) continue;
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

      const line = toLine(item, pendingQuantity ?? 1);
      lines.push(line);
      if (pendingQuantity !== null) counted.add(line);
      pendingQuantity = null;
      continue;
    }

    if (slot.type === 'variant') {
      const variant = String(slot.value);
      if (isPunctuationOnly(variant)) continue;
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

/** Pesanan setelah satu ucapan diterapkan, plus sebutan yang ditolak. */
export type OrderUpdate = {
  lines: OrderLine[];
  rejected: string[];
};

/** Bagian hasil NLU yang dipakai untuk mengubah pesanan. */
export type ParsedUtterance = {
  intent: string;
  slots: ParsedSlot[];
};

/**
 * Terapkan satu ucapan yang sudah dipahami ke pesanan yang sedang berjalan.
 *
 * Murni dan tanpa React supaya bisa diuji: ucapan nyata dari drive-thru sering
 * gagal justru di sini — bukan di pemahamannya — dan kalau logikanya terkubur
 * di dalam komponen, kegagalan itu baru ketahuan saat pelanggan sudah berdiri
 * di depan speaker.
 */
export function applyUtterance(current: OrderLine[], parsed: ParsedUtterance): OrderUpdate {
  switch (parsed.intent) {
    case 'add_order': {
      const { lines, rejected } = linesFromSlots(parsed.slots);
      return { lines: mergeLines(current, lines), rejected };
    }

    case 'remove_item':
      return { lines: removeLines(current, parsed.slots), rejected: [] };

    case 'cancel_order':
      return { lines: [], rejected: [] };

    case 'update_quantity': {
      const { lines: targets, rejected } = linesFromSlots(parsed.slots);
      if (targets.length === 0) return { lines: current, rejected };

      // Satu kalimat bisa mengoreksi beberapa menu sekaligus ("air mineralnya
      // 3 aja, nanti 2 sisanya Coca-Cola"), dan bisa menyebut menu yang sama
      // dua kali karena pelanggan meralat dirinya ("5, eh, 3 aja"). Yang
      // disebut paling akhir untuk tiap menu adalah yang berlaku.
      const wanted = new Map<number, OrderLine>();
      for (const target of targets) wanted.set(target.displayNumber, target);

      const updated = current.map((line) => {
        const target = wanted.get(line.displayNumber);
        return target === undefined ? line : { ...line, quantity: target.quantity };
      });

      // Menu yang dikoreksi tapi belum pernah masuk pesanan tetap dimasukkan.
      // Pelanggan yang bilang "air mineralnya 3 aja" menganggap dirinya sudah
      // memesan; membiarkan layar kosong membuatnya mengulang terus.
      const present = new Set(current.map((line) => line.displayNumber));
      const added = [...wanted.values()].filter((line) => !present.has(line.displayNumber));

      return { lines: [...updated, ...added], rejected };
    }

    // update_note: varian menempel lewat linesFromSlots, tapi hanya untuk menu
    // yang memang disebut ulang. Kalau tidak ada menu di slotnya, varian itu
    // untuk baris terakhir — itulah cara orang meralat ("yang tadi pedas aja").
    case 'update_note': {
      const variants = parsed.slots
        .filter((slot) => slot.type === 'variant')
        .map((slot) => String(slot.value))
        .filter((value) => /[\p{L}\p{N}]/u.test(value));
      if (variants.length === 0) return { lines: current, rejected: [] };

      const { lines: targets, rejected } = linesFromSlots(parsed.slots);
      const numbers = targets.length > 0
        ? new Set(targets.map((target) => target.displayNumber))
        : new Set(current.length > 0 ? [current[current.length - 1].displayNumber] : []);

      const updated = current.map((line) =>
        numbers.has(line.displayNumber)
          ? { ...line, notes: [...new Set([...line.notes, ...variants])] }
          : line,
      );
      return { lines: updated, rejected };
    }

    default:
      // greeting, query_menu, recommendation, repeat, other: tidak mengubah apa pun.
      return { lines: current, rejected: [] };
  }
}
