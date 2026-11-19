import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { KitchenEventsService } from '../kitchen/kitchen-events.service';
import {
  type AssistantPhase,
  type AssistantTurnRequest,
  type AssistantTurnResponse,
  type MenuItem,
  type NluPrediction,
  type NluSlot,
  type OrderItem,
  type PendingClarification,
  type OrderStatus,
  type OrderSummary,
  type ToolInput,
  type ToolName,
} from '@ngomongyuk/contracts';
import { SessionService } from '../session/session.service';
import { OrderActionService } from '../order/order-action.service';
import { OrderQueryService } from '../order/order-query.service';
import { ToolExecutorService } from './tool-executor.service';
import { NluClientService } from './nlu-client.service';
import type { ToolContext, ToolOutputs } from './tool.types';
import { routeIntent } from './intent-router';
import {
  addedResponse,
  ambiguousItemResponse,
  cancellationResponse,
  clarificationResponse,
  confirmationResponse,
  duplicateRequestResponse,
  emptyOrderResponse,
  greetingResponse,
  menuResponse,
  orderResponse,
  PLAIN_LABEL,
  repeatResponse,
} from './response-templates';

// Ambang keyakinan NLU. Di bawah ini sistem tidak berani mengeksekusi tool;
// ia minta klarifikasi daripada menebak maksud customer.
const MIN_CONFIDENCE = 0.7;

// Slot yang ikut menyusun satu baris pesanan, dibaca menurut urutan token.
const RELEVANT_ITEM_SLOTS = new Set<NluSlot['type']>([
  'menu',
  'menu_number',
  'quantity',
  'variant',
]);

// Satu menu beserta jumlah dan variannya, hasil pemasangan slot per ucapan.
type ParsedItem = { menuSlot: NluSlot; quantity?: number; variant?: string };


function isDoneAddingUtterance(text: string): boolean {
  const normalized = text
    .toLocaleLowerCase('id-ID')
    .replace(/[.,!?;:]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  return (
    normalized === 'cukup' ||
    /^(?:(?:udah|sudah)\s+)?(?:itu|segitu)(?:\s+(?:aja|saja))?$/.test(normalized)
  );
}

// Kamus penerjemah: status order di DB -> phase yang ditampilkan ke customer.
// (3 status dapur submitted/preparing/ready semuanya tampil sebagai 'submitted'
// karena dari sisi customer order sudah "dikirim ke dapur".)
const STATUS_TO_PHASE: Record<OrderStatus, AssistantPhase> = {
  draft: 'collecting',
  awaiting_confirmation: 'awaiting_confirmation',
  submitted: 'submitted',
  preparing: 'submitted',
  ready: 'submitted',
  completed: 'submitted',
  cancelled: 'cancelled',
  expired: 'cancelled',
};

@Injectable()
export class AssistantService {
  constructor(
    private readonly sessions: SessionService,
    private readonly nlu: NluClientService,
    private readonly tools: ToolExecutorService,
    private readonly orders: OrderQueryService,
    private readonly orderActions: OrderActionService,
    @Optional() private readonly kitchenEvents?: KitchenEventsService,
  ) {}

  /**
   * Pintu masuk SATU giliran percakapan. Dipanggil sekali setiap customer
   * selesai mengucapkan satu kalimat (satu final transcript).
   * Alur besar: ambil memori -> tanya NLU -> cek duplikat -> cek keyakinan ->
   * route ke handler -> jalankan tool -> simpan memori -> balikan respons.
   */
  async handleTurn(input: AssistantTurnRequest): Promise<AssistantTurnResponse> {
    // 1) Ambil "ingatan" percakapan dari Redis (phase, rekomendasi terakhir, dll).
    const savedContext = await this.sessions.get(input.sessionId);
    if (!savedContext) throw new NotFoundException('Session not found');

    // 2) Tanya NLU: "kalimat ini maksudnya apa?" -> dapat intent + slot + confidence.
    const prediction = await this.nlu.predict(input.text, input.sessionId);

    // 3) "Kartu identitas" turn yang dibawa ke setiap tool (siapa, turn mana, request mana).
    const toolContext: ToolContext = {
      sessionId: input.sessionId,
      turnId: input.turnId,
      requestId: input.requestId,
    };

    // 4) Guard duplikat: kalau requestId ini sudah pernah diproses (customer
    //    ngomong 2x / retry), jangan proses lagi -> balikan respons aman.
    if (savedContext.last_processed_request_id === input.requestId) {
      return {
        turnId: input.turnId,
        prediction,
        executedTool: null,
        phase: savedContext.phase,
        responseText: duplicateRequestResponse(),
        order: await this.orders.findBySessionId(input.sessionId),
        needsClarification: false,
      };
    }

    // 5) Variabel kerja yang diisi selama turn ini lalu dipakai untuk respons + simpan context.
    let responseText = '';
    let executedTool: ToolName | null = null;
    let needsClarification = false;
    let updatedOrder: OrderSummary | null = null;
    let recommendations = savedContext.last_recommendations;
    let lastMentionedItemId = savedContext.last_mentioned_item_id;
    // Pertanyaan pilihan yang masih menggantung dari giliran sebelumnya; dibuang
    // begitu terjawab, atau begitu pelanggan membicarakan hal lain.
    let pendingClarification: PendingClarification | null = null;

    // 5b) Jawaban atas pertanyaan "biasa atau pedas?" dijawab lebih dulu,
    //     sebelum NLU ikut bicara: "biasa" bukan nama menu dan bukan intent,
    //     jadi jalur normal tidak akan pernah bisa memahaminya.
    const jawaban = await this.resolveClarification(savedContext, input, toolContext);
    if (jawaban) {
      await this.sessions.patch(input.sessionId, {
        pending_clarification: null,
        last_processed_request_id: input.requestId,
        recent_turns: [
          ...savedContext.recent_turns,
          { speaker: 'customer', text: input.text },
          { speaker: 'assistant', text: jawaban.responseText },
        ],
      });
      return {
        turnId: input.turnId,
        prediction,
        executedTool: jawaban.executedTool,
        phase: jawaban.order ? STATUS_TO_PHASE[jawaban.order.status] : savedContext.phase,
        responseText: jawaban.responseText,
        order: jawaban.order,
        needsClarification: false,
      };
    }

    // 6) Guard keyakinan: kalau NLU ragu (< 0.7) atau menandai perlu dicek,
    //    jangan eksekusi apa pun -> minta customer perjelas.
    if (prediction.confidence < MIN_CONFIDENCE || prediction.needs_review) {
      responseText = clarificationResponse();
      needsClarification = true;
    } else {
      // 7) Terjemahkan intent NLU jadi route (mis. add_order -> add_items).
      let route = routeIntent(prediction.intent);
      if (
        route === 'confirm_order' &&
        savedContext.phase === 'collecting' &&
        isDoneAddingUtterance(input.text)
      ) {
        route = 'prepare_summary';
      }

      // 7a) Kasus khusus "yang pertama/yang tadi" (slot menu_ref) saat menambah:
      //     item dirujuk dari rekomendasi terakhir di memori, bukan disebut namanya.
      const menuRef = this.slot(prediction, 'menu_ref');
      if (menuRef && route === 'add_items') {
        const itemId = this.resolveReference(
          menuRef,
          savedContext.last_recommendations,
          lastMentionedItemId,
        );
        const quantity = this.quantity(prediction) ?? 1;
        if (itemId && savedContext.phase === 'collecting') {
          updatedOrder = await this.runTool(
            'add_items',
            {
              requestId: input.requestId,
              items: [{ menuItemId: itemId, quantity }],
            },
            toolContext,
          );
          executedTool = 'add_items';
          lastMentionedItemId = itemId;
          responseText = addedResponse(updatedOrder);
        } else {
          responseText = clarificationResponse();
          needsClarification = true;
        }
      } else {
        // 7b) Jalur normal: serahkan ke handleRoute() sesuai route. Callback di
        //     bawah dipanggil kalau route menghasilkan daftar menu, untuk
        //     mengingat rekomendasi (dipakai saat customer bilang "yang pertama").
        const result = await this.handleRoute(
          route,
          input,
          prediction,
          savedContext,
          toolContext,
          (items) => {
            recommendations = items.map((item, index) => ({
              rank: index + 1,
              menu_item_id: item.id,
              name: item.name,
            }));
            lastMentionedItemId = items[0]?.id ?? null;
          },
        );
        responseText = result.responseText;
        executedTool = result.executedTool;
        needsClarification = result.needsClarification;
        updatedOrder = result.order;
        pendingClarification = result.pendingClarification ?? null;
        if (result.lastMentionedItemId !== undefined) {
          lastMentionedItemId = result.lastMentionedItemId;
        }
      }
    }

    // 8) Tentukan order & phase terkini. Kalau tool tadi tidak mengubah order,
    //    baca ulang dari Postgres (sumber kebenaran).
    const currentOrder = updatedOrder ?? (await this.orders.findBySessionId(input.sessionId));
    const phase = currentOrder ? STATUS_TO_PHASE[currentOrder.status] : savedContext.phase;

    // 9) Simpan kembali memori percakapan ke Redis: phase, versi, rekomendasi,
    //    requestId yang baru diproses, dan 2 baris transkrip (customer + assistant).
    await this.sessions.patch(input.sessionId, {
      order_id: currentOrder?.id ?? savedContext.order_id,
      phase,
      draft_version: currentOrder?.version ?? savedContext.draft_version,
      last_recommendations: recommendations,
      last_mentioned_item_id: lastMentionedItemId,
      pending_clarification: pendingClarification,
      last_processed_request_id: input.requestId,
      recent_turns: [
        ...savedContext.recent_turns,
        { speaker: 'customer', text: input.text },
        { speaker: 'assistant', text: responseText },
      ],
    });

    // 10) Balikan hasil turn ke controller -> dikirim ke browser (teks + order + phase).
    return {
      turnId: input.turnId,
      prediction,
      executedTool,
      phase,
      responseText,
      order: currentOrder,
      needsClarification,
    };
  }

  /**
   * Memutuskan APA yang dilakukan untuk tiap route, lalu menjalankan tool yang
   * sesuai dan menyusun teks respons. Satu turn menjalankan maksimal satu
   * mutation. Setiap cabang memvalidasi prasyaratnya sendiri (mis. mutasi hanya
   * boleh saat phase 'collecting', confirm hanya saat 'awaiting_confirmation').
   */
  private async handleRoute(
    route: ReturnType<typeof routeIntent>,
    input: AssistantTurnRequest,
    prediction: NluPrediction,
    context: Awaited<ReturnType<SessionService['get']>> & {},
    toolContext: ToolContext,
    rememberRecommendations: (items: MenuItem[]) => void,
  ): Promise<{
    responseText: string;
    executedTool: ToolName | null;
    needsClarification: boolean;
    order: OrderSummary | null;
    lastMentionedItemId?: string | null;
    pendingClarification?: PendingClarification | null;
  }> {
    switch (route) {
      // Sapaan: balas template, tanpa tool.
      case 'greeting':
        return this.result(greetingResponse());
      // "Ulangi": bacakan lagi respons assistant terakhir dari transkrip.
      case 'repeat':
        return this.result(
          repeatResponse(
            [...context.recent_turns].reverse().find((turn) => turn.speaker === 'assistant')?.text,
          ),
        );
      // Tidak jelas: minta klarifikasi, tanpa tool.
      case 'clarify':
        return this.result(clarificationResponse(), null, true);
      // Tanya menu / minta rekomendasi: dua-duanya cari menu di DB (read-only),
      // jawab pakai template. Tidak ada LLM. Hasil menu diingat untuk "yang pertama".
      case 'read_menu':
      case 'recommendation': {
        const menuSlot = this.slot(prediction, 'menu');
        const numberSlot = this.slot(prediction, 'menu_number');
        const tasteSlot = this.slot(prediction, 'variant');
        let items: MenuItem[];
        if (route === 'recommendation' && tasteSlot && typeof tasteSlot.value === 'string') {
          items = await this.runTool('search_menu', { taste: tasteSlot.value }, toolContext);
          this.remember(items, rememberRecommendations);
          return this.result(menuResponse(items), 'search_menu');
        }
        if (input.text.toLocaleLowerCase('id').includes('promo')) {
          items = await this.runTool('get_specials', {}, toolContext);
        } else if (
          numberSlot?.display_number !== null &&
          numberSlot?.display_number !== undefined
        ) {
          items = await this.runTool('search_menu', {}, toolContext);
          items = items.filter((item) => item.displayNumber === numberSlot.display_number);
        } else if (menuSlot) {
          items = await this.runTool('search_menu', { query: String(menuSlot.value) }, toolContext);
        } else {
          items = await this.runTool('search_menu', {}, toolContext);
        }
        this.remember(items, rememberRecommendations);
        return this.result(
          menuResponse(items),
          input.text.toLocaleLowerCase('id').includes('promo') ? 'get_specials' : 'search_menu',
        );
      }
      // Tambah item: hanya saat masih mengumpulkan pesanan. Cari menu yang
      // dimaksud dari slot, ambil quantity + catatan, lalu panggil tool add_items.
      case 'add_items': {
        if (!(await this.reopenIfConfirming(context)))
          return this.result(clarificationResponse(), null, true);
        // Satu ucapan bisa memuat lebih dari satu menu ("dua ayam crispy sama
        // satu es teh"). Tiap menu dipasangkan dengan jumlah dan variannya
        // sendiri, lalu dikirim sebagai satu panggilan add_items.
        const parsed = this.pairItems(prediction);
        const items: ToolInput<'add_items'>['items'] = [];
        let lastItemId: string | undefined;
        for (const entry of parsed) {
          const menuItem = await this.resolveMenuItem(entry.menuSlot, toolContext);
          // Sengaja semua-atau-tidak: menu yang tidak dikenali tidak boleh
          // dibuang diam-diam, karena pelanggan akan dengar "sudah ditambahkan"
          // untuk pesanan yang tidak lengkap.
          if (!menuItem) return this.result(clarificationResponse(), null, true);
          lastItemId = menuItem.id;
          items.push({
            menuItemId: menuItem.id,
            quantity: entry.quantity ?? 1,
            ...(entry.variant ? { modifierNotes: entry.variant } : {}),
          });
        }
        if (items.length === 0) return this.result(clarificationResponse(), null, true);
        const order = await this.runTool(
          'add_items',
          { requestId: input.requestId, items },
          toolContext,
        );
        return {
          ...this.result(addedResponse(order), 'add_items', false, order),
          lastMentionedItemId: lastItemId,
        };
      }
      // Ubah pesanan (hapus/jumlah/catatan): hanya saat 'collecting'. Cari menu
      // yang dimaksud, pastikan hanya 1 baris order yang cocok (kalau ambigu ->
      // klarifikasi), lalu panggil tool mutasi yang sesuai.
      case 'remove_item':
      case 'update_quantity':
      case 'update_note': {
        if (!(await this.reopenIfConfirming(context)))
          return this.result(clarificationResponse(), null, true);
        const menuSlot = this.slot(prediction, 'menu') ?? this.slot(prediction, 'menu_number');
        const menuItem = menuSlot ? await this.resolveMenuItem(menuSlot, toolContext) : null;
        const order = await this.orders.findBySessionId(input.sessionId);
        const baris = order?.items.filter((item) => item.menuItemId === menuItem?.id) ?? [];
        // Menu yang sama bisa punya beberapa baris kalau catatannya berbeda.
        // Persempit pakai varian yang disebut; kalau masih ambigu, sebutkan
        // pilihannya alih-alih membalas "belum yakin".
        const matches = this.narrowByVariant(baris, this.slot(prediction, 'variant'));
        if (matches.length === 0) return this.result(clarificationResponse(), null, true);
        if (matches.length > 1) {
          // Pertanyaannya disimpan supaya jawaban pelanggan pada giliran
          // berikutnya ("biasa") bisa dicocokkan kembali ke baris yang benar.
          return {
            ...this.result(ambiguousItemResponse(matches), null, true),
            pendingClarification: {
              route,
              options: matches.map((item) => ({
                order_item_id: item.id,
                label: item.modifierNotes?.trim() || PLAIN_LABEL,
              })),
              quantity: this.quantity(prediction) ?? null,
              modifier_notes:
                typeof this.slot(prediction, 'variant')?.value === 'string'
                  ? String(this.slot(prediction, 'variant')?.value)
                  : null,
            },
          };
        }
        const orderItemId = matches[0].id;
        if (route === 'remove_item') {
          const updated = await this.runTool(
            'remove_item',
            { requestId: input.requestId, orderItemId },
            toolContext,
          );
          return this.result(
            `Sudah dihapus. ${orderResponse(updated)}`,
            'remove_item',
            false,
            updated,
          );
        }
        if (route === 'update_quantity') {
          const quantity = this.quantity(prediction);
          if (!quantity) return this.result(clarificationResponse(), null, true);
          const updated = await this.runTool(
            'update_quantity',
            { requestId: input.requestId, orderItemId, quantity },
            toolContext,
          );
          return this.result(
            `Jumlah pesanan sudah diperbarui. ${orderResponse(updated)}`,
            'update_quantity',
            false,
            updated,
          );
        }
        const note = this.slot(prediction, 'variant');
        if (!note || typeof note.value !== 'string')
          return this.result(clarificationResponse(), null, true);
        const updated = await this.runTool(
          'update_note',
          {
            requestId: input.requestId,
            orderItemId,
            modifierNotes: note.value,
          },
          toolContext,
        );
        return this.result(
          `Catatan pesanan sudah diperbarui. ${orderResponse(updated)}`,
          'update_note',
          false,
          updated,
        );
      }
      // "Bacain pesanan": baca order; kalau masih draft, pindahkan ke
      // awaiting_confirmation (prepareSummary) dan tambahkan ajakan "iya, kirim".
      case 'prepare_summary': {
        const summary = await this.runTool('get_order_summary', {}, toolContext);
        if (!summary) return this.result(emptyOrderResponse(), 'get_order_summary');
        const order =
          summary.status === 'draft'
            ? await this.orderActions.prepareSummary({ sessionId: input.sessionId })
            : summary;
        const responseText =
          order.status === 'awaiting_confirmation'
            ? `${orderResponse(order)}\nKalau sudah benar, bilang “iya, kirim”.`
            : orderResponse(order);
        return this.result(responseText, 'get_order_summary', false, order);
      }
      // "Iya, kirim": hanya diterima saat phase 'awaiting_confirmation'. "Iya"
      // di luar itu -> klarifikasi (mencegah order terkirim tanpa diringkas dulu).
      case 'confirm_order': {
        if (context.phase !== 'awaiting_confirmation')
          return this.result(clarificationResponse(), null, true);
        const order = await this.runTool(
          'confirm_order',
          { requestId: input.requestId },
          toolContext,
        );
        if (order) {
          this.kitchenEvents?.emitOrderCreated(order);
        }
        return this.result(confirmationResponse(order), 'confirm_order', false, order);
      }
      // "Batal": batalkan order kalau ada. cancelOrder TIDAK menulis order_action
      // (enum ERD tak punya cancel_order) dan idempotent lewat cek status.
      case 'cancel_order': {
        const existing = await this.orders.findBySessionId(input.sessionId);
        if (!existing) return this.result(emptyOrderResponse());
        const order = await this.orderActions.cancelOrder({ sessionId: input.sessionId });
        return this.result(cancellationResponse(), null, false, order);
      }
    }
  }

  // Pembungkus kecil agar tiap cabang handleRoute mengembalikan bentuk yang sama.
  private result(
    responseText: string,
    executedTool: ToolName | null = null,
    needsClarification = false,
    order: OrderSummary | null = null,
  ) {
    return { responseText, executedTool, needsClarification, order };
  }

  // Memetakan sebuah slot menu dari NLU ke satu MenuItem di DB. Prioritas:
  // UUID eksplisit -> nomor display -> cocokkan nama/alias persis. Null kalau
  // tidak ada / ambigu (lebih dari satu nama sama persis).
  private async resolveMenuItem(slot: NluSlot, context: ToolContext): Promise<MenuItem | null> {
    const items = await this.runTool(
      'search_menu',
      slot.menu_item_id || slot.display_number !== null ? {} : { query: String(slot.value) },
      context,
    );
    if (slot.menu_item_id) return items.find((item) => item.id === slot.menu_item_id) ?? null;
    if (slot.display_number !== null) {
      return items.find((item) => item.displayNumber === slot.display_number) ?? null;
    }
    const value = String(slot.value).toLocaleLowerCase('id').trim();
    const exact = items.filter((item) =>
      [item.name, ...item.aliases].some((name) => name.toLocaleLowerCase('id').trim() === value),
    );
    return exact.length === 1 ? exact[0] : null;
  }

  // Menyelesaikan rujukan percakapan ("yang pertama", "yang tadi") ke sebuah
  // menu_item_id, berdasarkan rekomendasi terakhir yang disimpan di memori.
  private resolveReference(
    slot: NluSlot,
    recommendations: { rank: number; menu_item_id: string; name: string }[],
    lastItemId: string | null,
  ): string | null {
    const value = String(slot.value).toLocaleLowerCase('id');
    if (value === 'previous' || value === 'last') {
      return recommendations.at(-1)?.menu_item_id ?? lastItemId;
    }
    const ordinal: Record<string, number> = { first: 1, second: 2, third: 3 };
    const rank = ordinal[value] ?? Number(value);
    return recommendations.find((item) => item.rank === rank)?.menu_item_id ?? null;
  }

  /**
   * Cocokkan ucapan pelanggan ke salah satu pilihan yang sedang ditanyakan.
   *
   * Jawaban seperti "biasa" atau "yang pedas" bukan nama menu dan bukan intent,
   * jadi NLU tidak punya tempat untuk menaruhnya. Pencocokannya dilakukan ke
   * teks mentah: label pilihan harus muncul sebagai kata utuh di ucapan.
   */
  private matchClarificationOption(
    pending: PendingClarification,
    text: string,
  ): PendingClarification['options'][number] | null {
    const ucapan = ` ${text.toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
    const cocok = pending.options.filter((option) =>
      ucapan.includes(` ${option.label.toLocaleLowerCase('id')} `),
    );
    return cocok.length === 1 ? cocok[0] : null;
  }

  /** Jalankan aksi yang tertunda begitu pelanggan menyebut pilihannya. */
  private async resolveClarification(
    context: Awaited<ReturnType<SessionService['get']>> & {},
    input: AssistantTurnRequest,
    toolContext: ToolContext,
  ): Promise<{
    responseText: string;
    executedTool: ToolName;
    order: OrderSummary | null;
  } | null> {
    const pending = context.pending_clarification;
    if (!pending) return null;
    const pilihan = this.matchClarificationOption(pending, input.text);
    if (!pilihan) return null;

    const orderItemId = pilihan.order_item_id;
    if (pending.route === 'remove_item') {
      const order = await this.runTool(
        'remove_item',
        { requestId: input.requestId, orderItemId },
        toolContext,
      );
      return {
        responseText: `Sudah dihapus. ${orderResponse(order)}`,
        executedTool: 'remove_item',
        order,
      };
    }
    if (pending.route === 'update_quantity' && pending.quantity !== null) {
      const order = await this.runTool(
        'update_quantity',
        { requestId: input.requestId, orderItemId, quantity: pending.quantity },
        toolContext,
      );
      return {
        responseText: `Jumlah pesanan sudah diperbarui. ${orderResponse(order)}`,
        executedTool: 'update_quantity',
        order,
      };
    }
    if (pending.route === 'update_note' && pending.modifier_notes !== null) {
      const order = await this.runTool(
        'update_note',
        { requestId: input.requestId, orderItemId, modifierNotes: pending.modifier_notes },
        toolContext,
      );
      return {
        responseText: `Catatan sudah diperbarui. ${orderResponse(order)}`,
        executedTool: 'update_note',
        order,
      };
    }
    return null;
  }

  /**
   * Pastikan pesanan masih boleh diubah; buka kembali kalau sudah menunggu
   * konfirmasi.
   *
   * Pelanggan paling sering menyadari kesalahan justru saat membaca ringkasan
   * di layar. Menolak perintah ubah/hapus di fase itu berarti satu-satunya
   * jalan keluar adalah membatalkan seluruh pesanan — dan balasannya pun
   * menyesatkan ("belum yakin", padahal sistem paham betul maksudnya).
   */
  private async reopenIfConfirming(
    context: Awaited<ReturnType<SessionService['get']>> & {},
  ): Promise<boolean> {
    if (context.phase === 'collecting') return true;
    if (context.phase !== 'awaiting_confirmation' || !context.order_id) return false;
    await this.orderActions.reopenForEditing(context.order_id);
    return true;
  }

  // Ambil slot pertama bertipe tertentu dari hasil NLU (mis. 'menu', 'quantity').
  private slot(prediction: NluPrediction, type: NluSlot['type']): NluSlot | undefined {
    return prediction.slots.find((slot) => slot.type === type);
  }

  // Ambil nilai quantity dari slot sebagai angka (menerima angka maupun string digit).
  private quantity(prediction: NluPrediction): number | undefined {
    return this.quantityValue(this.slot(prediction, 'quantity'));
  }

  private quantityValue(slot: NluSlot | undefined): number | undefined {
    const value = slot?.value;
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
    return undefined;
  }

  /**
   * Pasangkan tiap slot menu dengan jumlah dan variannya menurut urutan token.
   *
   * Jumlah yang disebut sebelum nama menu mengikat ke menu berikutnya ("dua
   * ayam crispy"); yang disebut sesudahnya mengikat ke menu terakhir selama
   * menu itu belum punya jumlah ("ayam crispy dua"). Tanpa ini hanya slot
   * pertama tiap tipe yang terbaca, sehingga menu kedua dalam satu ucapan
   * hilang tanpa pemberitahuan.
   */
  private pairItems(prediction: NluPrediction): ParsedItem[] {
    const urut = prediction.slots
      .filter((slot) => RELEVANT_ITEM_SLOTS.has(slot.type))
      .slice()
      .sort((a, b) => a.start - b.start);

    const hasil: ParsedItem[] = [];
    let pendingQuantity: number | undefined;

    for (const slot of urut) {
      const terakhir = hasil[hasil.length - 1];
      if (slot.type === 'quantity') {
        const value = this.quantityValue(slot);
        if (value === undefined) continue;
        if (terakhir && terakhir.quantity === undefined) terakhir.quantity = value;
        else pendingQuantity = value;
        continue;
      }
      if (slot.type === 'variant') {
        if (terakhir && terakhir.variant === undefined && typeof slot.value === 'string') {
          terakhir.variant = slot.value;
        }
        continue;
      }
      hasil.push({ menuSlot: slot, quantity: pendingQuantity, variant: undefined });
      pendingQuantity = undefined;
    }
    return hasil;
  }

  // Dari beberapa baris struk bermenu sama, ambil yang catatannya cocok dengan
  // varian yang disebut. Kalau tidak ada yang cocok, kembalikan apa adanya
  // supaya pemanggil yang memutuskan cara bertanya.
  private narrowByVariant(items: OrderItem[], variant: NluSlot | undefined): OrderItem[] {
    if (items.length <= 1 || !variant || typeof variant.value !== 'string') return items;
    const dicari = variant.value.toLocaleLowerCase('id').trim();
    const cocok = items.filter(
      (item) => (item.modifierNotes ?? '').toLocaleLowerCase('id').trim() === dicari,
    );
    return cocok.length > 0 ? cocok : items;
  }

  // Simpan maksimal 5 menu teratas sebagai rekomendasi (untuk rujukan "yang pertama").
  private remember(items: MenuItem[], remember: (items: MenuItem[]) => void): void {
    remember(items.slice(0, 5));
  }

  // Jalankan satu tool lewat executor dan kembalikan datanya saja (buang metadata).
  private async runTool<Name extends ToolName>(
    name: Name,
    input: ToolInput<Name>,
    context: ToolContext,
  ): Promise<ToolOutputs[Name]> {
    const result = await this.tools.execute(name, input, context);
    return result.data;
  }
}
