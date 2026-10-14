/** "2026-10-07-0042" → "0042", nomor singkat yang dipanggil di jendela. */
export function shortOrderNumber(orderNumber: string): string {
  return orderNumber.split('-').pop() || orderNumber;
}
