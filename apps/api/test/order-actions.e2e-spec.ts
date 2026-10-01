import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { SessionService } from '../src/session/session.service';
import { OrderActionService } from '../src/order/order-action.service';

/**
 * Integration test for OrderActionService.addItems.
 *
 *
 * Safety: we only touch order-related tables. A single disposable menu item
 * (plus its category) is created in beforeAll and removed in afterAll; the rest
 * of the menu is left untouched. Every test uses random session/request IDs and
 * cleans up the orders it creates.
 */

/** 
 * 1. does not create an order until the first add_items
  Nguji: lazy-create. Bikin session baru, terus cek: belum ada row orders di DB. Ini buktiin order gak langsung dibuat pas session lahir — baru dibuat pas item pertama ditambahin. Kalau logika lo salah bikin order kecepetan, test ini merah.

  2. creates a single draft order and reads prices from the database
  Nguji: order dibuat bener + harga dari DB. Add 2 item, terus cek:

  Status order = draft
  unitPriceRupiah = harga yang ada di DB (bukan dari input) ← ini mastiin backend gak percaya harga kiriman
  lineTotalRupiah = harga × 2, dan totalAmountRupiah bener
  Tepat 1 row orders + 1 row order_actions tipe add_items
  Ini jantung alur: dari ucapan jadi draft yang benar di DB.

  3. rejects unavailable menu items without recording an order_action
  Nguji: validasi menu + gak nyampah. Add item yang isAvailable: false. Harus:

  Throw (ditolak)
  Gak ada order_actions kecatat
  Mastiin menu gak tersedia ditolak, dan penolakan gak ninggalin jejak aksi palsu di DB.

  4. is idempotent: replaying the same requestId does not double the quantity
  Nguji: idempotency (anti-dobel). Add 2 ayam dengan requestId X. Terus add lagi dengan requestId X yang sama persis. Cek:

  Order ID tetap sama
  Quantity tetap 2, bukan 4
  Cuma 1 order_actions
  Ini simulasi retry (jaringan ngulang request). Buktiin request yang sama = efek sekali. Ini yang paling susah dites manual, makanya penting ada di sini.

  5. merges same item + same note, and splits on different note
  Nguji: logika merge vs split.

  Add 1 ayam (tanpa note), lalu add 2 ayam (tanpa note) → harus gabung jadi 1 baris quantity 3
  Lalu add 1 ayam dengan note "tanpa es" → harus jadi baris terpisah (karena note beda)
  Buktiin aturan: menu+note sama → digabung; note beda → baris sendiri.

  6. syncs the redis session context after a successful add
  Nguji: patch Redis. Setelah add sukses, baca context Redis dan cek:

  order_id = ID order yang baru dibuat
  phase = collecting
  draft_version = versi order
  last_processed_request_id = requestId tadi
 */
describe('OrderActionService.addItems (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sessions: SessionService;
  let orderActions: OrderActionService;

  // Disposable fixtures created once for the whole suite.
  let categoryId: string;
  let availableMenuItemId: string;
  let unavailableMenuItemId: string;

  const AVAILABLE_PRICE = 25_000n;

  // Track every session we create so we can purge its order graph + redis key.
  const createdSessionIds = new Set<string>();

  async function newSession(): Promise<string> {
    const { sessionId } = await sessions.create();
    createdSessionIds.add(sessionId);
    return sessionId;
  }

  async function cleanupSession(sessionId: string): Promise<void> {
    const order = await prisma.order.findUnique({ where: { sessionId } });
    if (order) {
      // order_items and order_actions cascade on order delete, but we delete
      // explicitly to stay resilient if cascade config ever changes.
      await prisma.orderAction.deleteMany({ where: { orderId: order.id } });
      await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
      await prisma.order.delete({ where: { id: order.id } });
    }
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    orderActions = app.get(OrderActionService);

    // Disposable category + menu items so prices/availability are deterministic.
    const uniqueSuffix = randomUUID().slice(0, 8);
    const category = await prisma.menuCategory.create({
      data: { name: `__test_category_${uniqueSuffix}` },
    });
    categoryId = category.id;

    const available = await prisma.menuItem.create({
      data: {
        categoryId,
        displayNumber: 900_000 + Math.floor(Math.random() * 90_000),
        name: '__test_available_item',
        priceRupiah: AVAILABLE_PRICE,
        isAvailable: true,
      },
    });
    availableMenuItemId = available.id;

    const unavailable = await prisma.menuItem.create({
      data: {
        categoryId,
        displayNumber: 900_000 + Math.floor(Math.random() * 90_000),
        name: '__test_unavailable_item',
        priceRupiah: 50_000n,
        isAvailable: false,
      },
    });
    unavailableMenuItemId = unavailable.id;
  }, 60_000);

  afterEach(async () => {
    for (const sessionId of createdSessionIds) {
      await cleanupSession(sessionId);
    }
    createdSessionIds.clear();
  }, 60_000);

  afterAll(async () => {
    // Remove the disposable fixtures (guard against ids that never got created
    // if beforeAll failed, so cleanup never passes undefined to Prisma).
    const disposableIds = [availableMenuItemId, unavailableMenuItemId].filter((id): id is string =>
      Boolean(id),
    );
    if (disposableIds.length > 0) {
      await prisma.menuItem.deleteMany({ where: { id: { in: disposableIds } } });
    }
    if (categoryId) {
      await prisma.menuCategory.delete({ where: { id: categoryId } });
    }
    await app.close();
  }, 60_000);

  // Nguji: lazy-create. Bikin session baru, terus cek: belum ada row orders di DB. Ini buktiin order gak langsung dibuat pas session lahir — baru dibuat pas item pertama ditambahin. Kalau logika lo salah bikin order kecepetan, test ini merah.

  it('does not create an order until the first add_items', async () => {
    const sessionId = await newSession();

    const order = await prisma.order.findUnique({ where: { sessionId } });
    expect(order).toBeNull();
  });

  it('creates a single draft order and reads prices from the database', async () => {
    const sessionId = await newSession();

    const summary = await orderActions.addItems(
      { sessionId },
      {
        requestId: randomUUID(),
        // A deliberately wrong price would be ignored even if the input carried
        // one; the contract excludes price, so the DB value is the only source.
        items: [{ menuItemId: availableMenuItemId, quantity: 2 }],
      },
    );

    expect(summary.status).toBe('draft');
    expect(summary.items).toHaveLength(1);
    expect(summary.items[0].unitPriceRupiah).toBe(Number(AVAILABLE_PRICE));
    expect(summary.items[0].quantity).toBe(2);
    expect(summary.items[0].lineTotalRupiah).toBe(Number(AVAILABLE_PRICE) * 2);
    expect(summary.totalAmountRupiah).toBe(Number(AVAILABLE_PRICE) * 2);

    // Exactly one order row and one order_action for this session.
    const orders = await prisma.order.findMany({ where: { sessionId } });
    expect(orders).toHaveLength(1);
    const actions = await prisma.orderAction.findMany({ where: { orderId: orders[0].id } });
    expect(actions).toHaveLength(1);
    expect(actions[0].actionType).toBe('add_items');
  });

  it('rejects unavailable menu items without recording an order_action', async () => {
    const sessionId = await newSession();

    await expect(
      orderActions.addItems(
        { sessionId },
        { requestId: randomUUID(), items: [{ menuItemId: unavailableMenuItemId, quantity: 1 }] },
      ),
    ).rejects.toThrow();

    // No order_action should have been written for this session.
    const order = await prisma.order.findUnique({ where: { sessionId } });
    if (order) {
      const actions = await prisma.orderAction.findMany({ where: { orderId: order.id } });
      expect(actions).toHaveLength(0);
    }
  });

  it('is idempotent: replaying the same requestId does not double the quantity', async () => {
    const sessionId = await newSession();
    const requestId = randomUUID();
    const input = {
      requestId,
      items: [{ menuItemId: availableMenuItemId, quantity: 2 }],
    };

    const first = await orderActions.addItems({ sessionId }, input);
    const second = await orderActions.addItems({ sessionId }, input);

    expect(second.id).toBe(first.id);
    expect(second.items).toHaveLength(1);
    expect(second.items[0].quantity).toBe(2); // still 2, not 4
    expect(second.totalAmountRupiah).toBe(Number(AVAILABLE_PRICE) * 2);

    const actions = await prisma.orderAction.findMany({
      where: { order: { sessionId } },
    });
    expect(actions).toHaveLength(1); // the replay added no new action
  });

  it('merges same item + same note, and splits on different note', async () => {
    const sessionId = await newSession();

    // Same menu, same (empty) note across two requests -> merged into one line.
    await orderActions.addItems(
      { sessionId },
      { requestId: randomUUID(), items: [{ menuItemId: availableMenuItemId, quantity: 1 }] },
    );
    const afterMerge = await orderActions.addItems(
      { sessionId },
      { requestId: randomUUID(), items: [{ menuItemId: availableMenuItemId, quantity: 2 }] },
    );

    expect(afterMerge.items).toHaveLength(1);
    expect(afterMerge.items[0].quantity).toBe(3);

    // Same menu but a distinct note -> a separate line.
    const afterSplit = await orderActions.addItems(
      { sessionId },
      {
        requestId: randomUUID(),
        items: [{ menuItemId: availableMenuItemId, quantity: 1, modifierNotes: 'tanpa es' }],
      },
    );

    expect(afterSplit.items).toHaveLength(2);
    const noted = afterSplit.items.find((item) => item.modifierNotes === 'tanpa es');
    expect(noted?.quantity).toBe(1);
  });

  it('syncs the redis session context after a successful add', async () => {
    const sessionId = await newSession();
    const requestId = randomUUID();

    const summary = await orderActions.addItems(
      { sessionId },
      { requestId, items: [{ menuItemId: availableMenuItemId, quantity: 1 }] },
    );

    const context = await sessions.get(sessionId);
    expect(context?.order_id).toBe(summary.id);
    expect(context?.phase).toBe('collecting');
    expect(context?.draft_version).toBe(summary.version);
    expect(context?.last_processed_request_id).toBe(requestId);
  });
});
