import { z } from 'zod';

/**
 * Primitif yang dipakai ulang lintas domain. Semua kontrak lain sebaiknya
 * menyusun dari sini agar aturan validasi konsisten (mis. harga selalu
 * integer rupiah non-negatif, id selalu uuid).
 */

/** UUID v4 string, dipakai untuk semua id entitas. */
export const uuid = z.string().uuid();

/** Harga/nominal dalam rupiah: bilangan bulat non-negatif (bukan desimal). */
export const rupiah = z.number().int().min(0);

/** Kuantitas item: bilangan bulat positif. */
export const quantity = z.number().int().min(1);

/** Skor kepercayaan model NLU/ASR pada rentang 0..1. */
export const confidence = z.number().min(0).max(1);

export type Uuid = z.infer<typeof uuid>;
export type Rupiah = z.infer<typeof rupiah>;
export type Quantity = z.infer<typeof quantity>;
export type Confidence = z.infer<typeof confidence>;
