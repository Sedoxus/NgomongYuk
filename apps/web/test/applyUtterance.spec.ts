import { describe, expect, it } from 'vitest';
import { applyUtterance, type OrderLine } from '../src/features/order/orderLines';
import type { ParsedSlot } from '../src/features/nlu/client';

/**
 * Kasus di berkas ini disalin apa adanya dari pengujian suara nyata: intent dan
 * slot persis seperti yang dikembalikan model, termasuk tanda baca yang ikut
 * tertandai sebagai menu. Pemahamannya saat itu benar, tapi tidak satu pun
 * sampai ke pesanan.
 */

const slot = (
  type: ParsedSlot['type'],
  value: string | number,
  displayNumber: number | null = null,
): ParsedSlot => ({
  type,
  value,
  score: 1,
  start: 0,
  end: 1,
  menu_item_id: null,
  display_number: displayNumber,
});

const ringkas = (lines: OrderLine[]) =>
  lines.map((line) => `${line.quantity} × ${line.name}`);

describe('applyUtterance', () => {
  it('"Ayam Kristi 5." — jumlah di belakang, titik diabaikan', () => {
    const { lines, rejected } = applyUtterance([], {
      intent: 'add_order',
      slots: [slot('menu', 'Ayam Crispy', 1), slot('quantity', 5), slot('menu', '.')],
    });
    expect(ringkas(lines)).toEqual(['5 × Ayam Crispy']);
    expect(rejected).toEqual([]);
  });

  it('"Lima Ayam Crispy." menambah ke porsi yang sudah ada', () => {
    const awal = applyUtterance([], {
      intent: 'add_order',
      slots: [slot('menu', 'Ayam Crispy', 1), slot('quantity', 1)],
    }).lines;

    const { lines } = applyUtterance(awal, {
      intent: 'add_order',
      slots: [slot('quantity', 5), slot('menu', 'Ayam Crispy', 1)],
    });
    expect(ringkas(lines)).toEqual(['6 × Ayam Crispy']);
  });

  it('"Ayam crispynya kurangin 5 ya" mengganti jumlahnya', () => {
    const awal = applyUtterance([], {
      intent: 'add_order',
      slots: [slot('quantity', 6), slot('menu', 'Ayam Crispy', 1)],
    }).lines;

    const { lines } = applyUtterance(awal, {
      intent: 'update_quantity',
      slots: [slot('menu', 'Ayam Crispy', 1), slot('quantity', 5)],
    });
    expect(ringkas(lines)).toEqual(['5 × Ayam Crispy']);
  });

  it('"air mineralnya 3 aja, nanti 2 sisanya Coca-Cola aja" mengoreksi dua menu', () => {
    // Pelanggan meralat dirinya; penyebutan terakhir untuk tiap menu menang,
    // jadi Air Mineral jadi 3 — satu baris, bukan dua.
    //
    // Coca-Cola keluar 1, bukan 2, karena angka 2 sudah terpakai oleh
    // "sisanya" yang salah ditandai model sebagai nama menu. Itu disengaja:
    // sebutan yang ditolak ikut menelan jumlah di depannya, supaya "dua pizza
    // sama ayam crispy" tidak berubah jadi dua ayam. Di drive-thru, kurang
    // menghitung diralat pelanggan; kelebihan menghitung dibayar pelanggan.
    const { lines } = applyUtterance([], {
      intent: 'update_quantity',
      slots: [
        slot('menu', 'Air Mineral', 16),
        slot('quantity', 5),
        slot('menu', ','),
        slot('menu', 'Air Mineral', 16),
        slot('quantity', 3),
        slot('quantity', 2),
        slot('menu', 'sisanya'),
        slot('menu', 'Coca-Cola', 13),
      ],
    });
    expect(ringkas(lines)).toEqual(['3 × Air Mineral', '1 × Coca-Cola']);
  });

  it('sebutan yang ditolak ikut menelan jumlah di depannya', () => {
    const { lines, rejected } = applyUtterance([], {
      intent: 'add_order',
      slots: [slot('quantity', 2), slot('menu', 'Pizza'), slot('menu', 'Ayam Crispy', 1)],
    });
    expect(ringkas(lines)).toEqual(['1 × Ayam Crispy']);
    expect(rejected).toEqual(['Pizza']);
  });

  it('koreksi jumlah atas menu yang belum dipesan tetap masuk', () => {
    const { lines } = applyUtterance([], {
      intent: 'update_quantity',
      slots: [slot('menu', 'Chicken Burger', 8), slot('quantity', 5)],
    });
    expect(ringkas(lines)).toEqual(['5 × Chicken Burger']);
  });

  it('menghapus item yang disebut', () => {
    const awal = applyUtterance([], {
      intent: 'add_order',
      slots: [
        slot('quantity', 2),
        slot('menu', 'Ayam Crispy', 1),
        slot('quantity', 1),
        slot('menu', 'Es Teh Manis', 2),
      ],
    }).lines;

    const { lines } = applyUtterance(awal, {
      intent: 'remove_item',
      slots: [slot('menu', 'Ayam Crispy', 1)],
    });
    expect(ringkas(lines)).toEqual(['1 × Es Teh Manis']);
  });

  it('"yang tadi pedas aja" menempel ke baris terakhir', () => {
    const awal = applyUtterance([], {
      intent: 'add_order',
      slots: [slot('quantity', 2), slot('menu', 'Ayam Crispy', 1)],
    }).lines;

    const { lines } = applyUtterance(awal, {
      intent: 'update_note',
      slots: [slot('variant', 'pedas')],
    });
    expect(lines[0].notes).toEqual(['pedas']);
  });

  it('sapaan dan pertanyaan tidak mengubah pesanan', () => {
    const awal = applyUtterance([], {
      intent: 'add_order',
      slots: [slot('quantity', 2), slot('menu', 'Ayam Crispy', 1)],
    }).lines;

    for (const intent of ['greeting', 'query_menu', 'recommendation', 'repeat', 'other']) {
      expect(applyUtterance(awal, { intent, slots: [] }).lines).toEqual(awal);
    }
  });
});
