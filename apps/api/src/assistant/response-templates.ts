import type { MenuItem, OrderItem, OrderSummary } from '@ngomongyuk/contracts';

const rupiah = (value: number): string => `Rp${value.toLocaleString('id-ID')}`;

/**
 * Label untuk baris struk yang tidak punya catatan apa pun.
 *
 * Dipakai dua kali dan harus sama persis: saat menyebutkan pilihan ke pelanggan,
 * dan saat mencocokkan jawabannya. Kalau keduanya berbeda, pertanyaannya tidak
 * akan pernah bisa dijawab.
 */
export const PLAIN_LABEL = 'biasa';

export function greetingResponse(): string {
  return 'Halo! Mau pesan apa?';
}

export function clarificationResponse(): string {
  return 'Maaf, aku belum yakin. Bisa sebutkan nama menu atau maksudnya sekali lagi?';
}

/**
 * Satu menu bisa punya beberapa baris di struk kalau catatannya berbeda
 * (mis. ayam biasa dan ayam pedas). Perintah ubah/hapus yang tidak menyebut
 * variannya jadi ambigu — sebutkan pilihannya, jangan balas "belum yakin".
 */
export function ambiguousItemResponse(items: OrderItem[]): string {
  const name = items[0].itemNameSnapshot;
  const pilihan = items.map((item) => item.modifierNotes?.trim() || PLAIN_LABEL);
  const daftar =
    pilihan.length > 1
      ? `${pilihan.slice(0, -1).join(', ')} atau ${pilihan[pilihan.length - 1]}`
      : pilihan[0];
  return `${name} di pesananmu ada ${items.length} macam: ${daftar}. Yang mana?`;
}

export function duplicateRequestResponse(): string {
  return 'Permintaan ini sudah diproses.';
}

export function repeatResponse(previous: string | undefined): string {
  return previous ?? 'Belum ada jawaban sebelumnya.';
}

export function emptyOrderResponse(): string {
  return 'Belum ada pesanan di sesi ini.';
}

export function menuResponse(items: MenuItem[]): string {
  if (items.length === 0) return 'Aku belum menemukan menu yang cocok.';
  const lines = items.slice(0, 5).map((item, index) => `${index + 1}. ${item.name} — ${rupiah(item.priceRupiah)}`);
  return `Ini beberapa pilihan menu:\n${lines.join('\n')}`;
}

export function orderResponse(order: OrderSummary): string {
  if (order.items.length === 0) return emptyOrderResponse();
  const lines = order.items.map(
    (item) => `${item.quantity} ${item.itemNameSnapshot} — ${rupiah(item.lineTotalRupiah)}`,
  );
  return `Pesananmu:\n${lines.join('\n')}\nTotal ${rupiah(order.totalAmountRupiah)}`;
}

export function addedResponse(order: OrderSummary | null): string {
  const confirmation = order ? orderResponse(order) : '';
  const summary = confirmation ? ` ${confirmation}` : '';
  return `Oke, sudah ditambahkan.${summary}\nMau tambah pesanan lagi?`;
}

export function confirmationResponse(order: OrderSummary | null): string {
  return order?.orderNumber
    ? `Pesanan terkonfirmasi dengan nomor ${order.orderNumber}.`
    : 'Pesananmu sudah dikonfirmasi.';
}

export function cancellationResponse(): string {
  return 'Pesananmu sudah dibatalkan.';
}
