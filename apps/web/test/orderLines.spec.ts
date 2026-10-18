import { describe, expect, it } from 'vitest';
import { linesFromSlots } from '../src/features/order/orderLines';
import type { ParsedSlot } from '../src/features/nlu/client';

const slot = (type: ParsedSlot['type'], value: string | number, displayNumber: number | null = null): ParsedSlot => ({
  type,
  value,
  score: 1,
  start: 0,
  end: 1,
  menu_item_id: null,
  display_number: displayNumber,
});

describe('linesFromSlots', () => {
  it('menempelkan jumlah ke menu yang didahuluinya', () => {
    const { lines } = linesFromSlots([slot('quantity', 2), slot('menu', 'Ayam Crispy')]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ displayNumber: 1, quantity: 2, name: 'Ayam Crispy' });
  });

  it('menempelkan varian hanya ke item yang menyediakannya', () => {
    // "tanpa es" milik es teh, bukan ayam — meski ayam disebut lebih dulu.
    const { lines } = linesFromSlots([
      slot('quantity', 2),
      slot('menu', 'Ayam Crispy'),
      slot('quantity', 1),
      slot('menu', 'Es Teh Manis'),
      slot('variant', 'tanpa es'),
    ]);
    expect(lines[0].notes).toEqual([]);
    expect(lines[1].notes).toEqual(['tanpa es']);
  });

  it('melewati item yang tidak punya varian itu', () => {
    const { lines } = linesFromSlots([
      slot('menu', 'Es Teh Manis'),
      slot('menu', 'Ayam Crispy'),
      slot('variant', 'tanpa es'),
    ]);
    expect(lines[0].notes).toEqual(['tanpa es']);
    expect(lines[1].notes).toEqual([]);
  });

  it('menolak item yang tidak ada di menu database', () => {
    const { lines, rejected } = linesFromSlots([slot('quantity', 2), slot('menu', 'Pizza')]);
    expect(lines).toHaveLength(0);
    expect(rejected).toEqual(['Pizza']);
  });

  it('memakai nomor menu dari slot nomor', () => {
    const { lines } = linesFromSlots([slot('menu_number', 9, 9), slot('quantity', 2)]);
    expect(lines[0]).toMatchObject({ displayNumber: 9, name: 'Cheeseburger' });
  });

  it('menempelkan jumlah yang disebut setelah nama menu', () => {
    // "Ayam Crispy 5" — pelanggan menyebut angkanya belakangan. Dulu baris ini
    // masuk sebagai 1 porsi dan angkanya hilang diam-diam.
    const { lines } = linesFromSlots([slot('menu', 'Ayam Crispy'), slot('quantity', 5)]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ name: 'Ayam Crispy', quantity: 5 });
  });

  it('tidak memakai ulang jumlah yang sudah terpakai untuk menu berikutnya', () => {
    // "dua ayam crispy satu es teh manis": angka 1 milik es teh, bukan ralat
    // untuk ayam yang jumlahnya sudah disebut.
    const { lines } = linesFromSlots([
      slot('quantity', 2),
      slot('menu', 'Ayam Crispy'),
      slot('quantity', 1),
      slot('menu', 'Es Teh Manis'),
    ]);
    expect(lines.map((line) => [line.name, line.quantity])).toEqual([
      ['Ayam Crispy', 2],
      ['Es Teh Manis', 1],
    ]);
  });

  it('mengabaikan tanda baca yang ikut tertandai sebagai menu', () => {
    // Whisper menutup kalimat dengan titik dan model sesekali menandainya
    // sebagai nama menu; pelanggan pernah dibalas ". tidak ada di menu kami."
    const { lines, rejected } = linesFromSlots([
      slot('menu', 'Ayam Crispy'),
      slot('quantity', 5),
      slot('menu', '.'),
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ name: 'Ayam Crispy', quantity: 5 });
    expect(rejected).toEqual([]);
  });

  it('tetap melaporkan sebutan asli yang tidak ada di menu', () => {
    const { rejected } = linesFromSlots([slot('menu', ','), slot('menu', 'sisanya')]);
    expect(rejected).toEqual(['sisanya']);
  });
});
