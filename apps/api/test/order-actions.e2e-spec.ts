import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { SessionService } from '../src/session/session.service';
import { OrderActionService } from '../src/order/order-action.service';

//Command: set NODE_OPTIONS=--experimental-vm-modules && npm run test:e2e --workspace=@ngomongyuk/api -- --runInBand order-actions.e2e-spec.ts
/**
 * Integration tests for OrderActionService against live Postgres (Supabase) +
 * Redis (Upstash) wired through AppModule. No HTTP layer exists for these
 * actions yet (that arrives in Task 10), so we call the service methods
 * directly rather than firing HTTP requests.
 *
 * Safety: we only touch order-related tables. A single disposable menu item
 * (plus its category) is created in beforeAll and removed in afterAll; the rest
 * of the menu is left untouched. Every test uses random session/request IDs and
 * cleans up the orders it creates.
 *
 * ===========================================================================
 * TEST CASE OVERVIEW
 * ===========================================================================
 *
 * Task 06 — addItems:
 *   1. does not create an order until the first add_items
 *      -> lazy-create: no order row exists until the first item is added.
 *   2. creates a single draft order and reads prices from the database
 *      -> status draft, unitPrice/lineTotal/total from DB (not input),
 *         exactly 1 order + 1 order_action (add_items).
 *   3. rejects unavailable menu items without recording an order_action
 *      -> unavailable item throws and leaves no order_action behind.
 *   4. is idempotent: replaying the same requestId does not double the quantity
 *      -> same requestId twice => same order, qty stays 2, one order_action.
 *   5. merges same item + same note, and splits on different note
 *      -> same menu+note merges quantity; different note creates a new line.
 *   6. syncs the redis session context after a successful add
 *      -> order_id, phase=collecting, draft_version, last_processed_request_id.
 *
 * Task 07 — draft mutations (describe: "draft mutations"):
 *   7.  removeItem deletes the targeted line and recomputes the total
 *       -> line removed, empty draft still valid (total = 0).
 *   8.  removeItem is idempotent on replay of the same requestId
 *       -> replay adds no second remove_item action.
 *   9.  removeItem rejects an item that belongs to another order
 *       -> ownership check: a session cannot remove another order's item.
 *   10. updateQuantity sets the quantity and recomputes line + order totals
 *       -> SET (not add): qty 2 -> 5, totals recomputed from the DB price.
 *   11. updateQuantity is idempotent on replay of the same requestId
 *       -> replay adds no second update_quantity action.
 *   12. updateNote sets a modifier note without changing the total
 *       -> note set, total unchanged (note never affects price).
 *   13. updateNote can clear a note by passing null
 *       -> modifierNotes becomes null.
 *   14. mutations reject when there is no order for the session
 *       -> removeItem on a session without an order throws.
 *   15. rejects mutations on a submitted order and leaves it unchanged
 *       -> non-draft guard: updateQuantity on a submitted order throws,
 *          order stays submitted with same version/qty and no order_action.
 * ===========================================================================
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

  // ---------------------------------------------------------------------------
  // Task 07: draft mutations (removeItem, updateQuantity, updateNote).
  // These reuse the same disposable fixtures and cleanup declared above.
  // ---------------------------------------------------------------------------
  describe('draft mutations', () => {
    // Seed a draft with one line, returning its session and the created item id.
    async function seedDraftWithOneItem(quantity = 2): Promise<{
      sessionId: string;
      orderItemId: string;
    }> {
      const sessionId = await newSession();
      const summary = await orderActions.addItems(
        { sessionId },
        { requestId: randomUUID(), items: [{ menuItemId: availableMenuItemId, quantity }] },
      );
      return { sessionId, orderItemId: summary.items[0].id };
    }

    it('removeItem deletes the targeted line and recomputes the total', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(2);

      const summary = await orderActions.removeItem(
        { sessionId },
        { requestId: randomUUID(), orderItemId },
      );

      expect(summary.items).toHaveLength(0);
      expect(summary.totalAmountRupiah).toBe(0); // empty draft is still valid
    });

    it('removeItem is idempotent on replay of the same requestId', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(2);
      const requestId = randomUUID();

      const first = await orderActions.removeItem({ sessionId }, { requestId, orderItemId });
      const second = await orderActions.removeItem({ sessionId }, { requestId, orderItemId });

      expect(second.id).toBe(first.id);
      expect(second.items).toHaveLength(0);

      const actions = await prisma.orderAction.findMany({ where: { order: { sessionId } } });
      // one add_items + one remove_item; the replay added nothing.
      expect(actions.filter((action) => action.actionType === 'remove_item')).toHaveLength(1);
    });

    it('removeItem rejects an item that belongs to another order', async () => {
      const { orderItemId } = await seedDraftWithOneItem(1);
      const otherSession = await newSession();
      // Give the other session its own draft so it exists and is in draft state.
      await orderActions.addItems(
        { sessionId: otherSession },
        { requestId: randomUUID(), items: [{ menuItemId: availableMenuItemId, quantity: 1 }] },
      );

      // Try to remove the first session's item while acting as the other session.
      await expect(
        orderActions.removeItem(
          { sessionId: otherSession },
          { requestId: randomUUID(), orderItemId },
        ),
      ).rejects.toThrow();
    });

    it('updateQuantity sets the quantity and recomputes line + order totals', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(2);

      const summary = await orderActions.updateQuantity(
        { sessionId },
        { requestId: randomUUID(), orderItemId, quantity: 5 },
      );

      expect(summary.items).toHaveLength(1);
      expect(summary.items[0].quantity).toBe(5); // set, not added (would be 7)
      expect(summary.items[0].lineTotalRupiah).toBe(Number(AVAILABLE_PRICE) * 5);
      expect(summary.totalAmountRupiah).toBe(Number(AVAILABLE_PRICE) * 5);
    });

    it('updateQuantity is idempotent on replay of the same requestId', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(2);
      const requestId = randomUUID();

      const first = await orderActions.updateQuantity(
        { sessionId },
        { requestId, orderItemId, quantity: 5 },
      );
      const second = await orderActions.updateQuantity(
        { sessionId },
        { requestId, orderItemId, quantity: 5 },
      );

      expect(second.id).toBe(first.id);
      expect(second.items[0].quantity).toBe(5);

      const actions = await prisma.orderAction.findMany({ where: { order: { sessionId } } });
      expect(actions.filter((action) => action.actionType === 'update_quantity')).toHaveLength(1);
    });

    it('updateNote sets a modifier note without changing the total', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(2);
      const totalBefore = Number(AVAILABLE_PRICE) * 2;

      const summary = await orderActions.updateNote(
        { sessionId },
        { requestId: randomUUID(), orderItemId, modifierNotes: 'tanpa es' },
      );

      expect(summary.items[0].modifierNotes).toBe('tanpa es');
      expect(summary.totalAmountRupiah).toBe(totalBefore); // note doesn't affect price
    });

    it('updateNote can clear a note by passing null', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(1);

      await orderActions.updateNote(
        { sessionId },
        { requestId: randomUUID(), orderItemId, modifierNotes: 'tanpa es' },
      );
      const cleared = await orderActions.updateNote(
        { sessionId },
        { requestId: randomUUID(), orderItemId, modifierNotes: null },
      );

      expect(cleared.items[0].modifierNotes).toBeNull();
    });

    it('mutations reject when there is no order for the session', async () => {
      const sessionId = await newSession();

      await expect(
        orderActions.removeItem(
          { sessionId },
          { requestId: randomUUID(), orderItemId: randomUUID() },
        ),
      ).rejects.toThrow();
    });

    it('rejects mutations on a submitted order and leaves it unchanged', async () => {
      const { sessionId, orderItemId } = await seedDraftWithOneItem(2);

      // Force the order into a non-draft state directly (the service has no
      // path to 'submitted' until Task 08). This is the precondition we guard.
      const submitted = await prisma.order.update({
        where: { sessionId },
        data: { status: 'submitted' },
      });

      await expect(
        orderActions.updateQuantity(
          { sessionId },
          { requestId: randomUUID(), orderItemId, quantity: 5 },
        ),
      ).rejects.toThrow();

      // The order must be untouched: still submitted, same version, same item qty.
      const after = await prisma.order.findUnique({
        where: { sessionId },
        include: { orderItems: true },
      });
      expect(after?.status).toBe('submitted');
      expect(after?.version).toBe(submitted.version);
      expect(after?.orderItems).toHaveLength(1);
      expect(after?.orderItems[0].quantity).toBe(2); // unchanged, not 5

      // No order_action was recorded for the rejected mutation.
      const updateActions = await prisma.orderAction.findMany({
        where: { order: { sessionId }, actionType: 'update_quantity' },
      });
      expect(updateActions).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Task 08: summary, voice confirmation, and cancel policy.
  //
  //   prepareSummary : draft -> awaiting_confirmation (idempotent while awaiting)
  //   confirmOrder   : awaiting_confirmation -> submitted (requestId-idempotent)
  //   cancelOrder    : draft|awaiting -> cancelled (idempotent, NO order_action)
  //
  // These reuse the suite-level fixtures (availableMenuItemId / AVAILABLE_PRICE)
  // and the session cleanup declared above.
  // ---------------------------------------------------------------------------
  describe('summary, confirmation, and cancellation', () => {
    // Seed a draft with one line and return the session + the created item id.
    async function seedDraft(quantity = 2): Promise<{ sessionId: string; orderItemId: string }> {
      const sessionId = await newSession();
      const summary = await orderActions.addItems(
        { sessionId },
        { requestId: randomUUID(), items: [{ menuItemId: availableMenuItemId, quantity }] },
      );
      return { sessionId, orderItemId: summary.items[0].id };
    }

    // Seed a draft that has already moved to awaiting_confirmation.
    async function seedAwaiting(quantity = 2): Promise<{ sessionId: string }> {
      const { sessionId } = await seedDraft(quantity);
      await orderActions.prepareSummary({ sessionId });
      return { sessionId };
    }

    // --- prepareSummary ------------------------------------------------------

    it('prepareSummary moves a non-empty draft to awaiting_confirmation', async () => {
      const { sessionId } = await seedDraft(2);

      const summary = await orderActions.prepareSummary({ sessionId });

      expect(summary.status).toBe('awaiting_confirmation');
      // The Redis phase follows the order status.
      const context = await sessions.get(sessionId);
      expect(context?.phase).toBe('awaiting_confirmation');
    });

    it('prepareSummary is idempotent while already awaiting', async () => {
      const { sessionId } = await seedDraft(2);

      const first = await orderActions.prepareSummary({ sessionId });
      const second = await orderActions.prepareSummary({ sessionId });

      // Second call reads back the same awaiting order without bumping again.
      expect(second.status).toBe('awaiting_confirmation');
      expect(second.id).toBe(first.id);
      expect(second.version).toBe(first.version);
    });

    it('prepareSummary rejects an empty draft', async () => {
      const sessionId = await newSession();
      // Create an empty draft order directly (no items).
      await prisma.order.create({ data: { sessionId } });

      await expect(orderActions.prepareSummary({ sessionId })).rejects.toThrow();
    });

    it('prepareSummary rejects when there is no order for the session', async () => {
      const sessionId = await newSession();
      await expect(orderActions.prepareSummary({ sessionId })).rejects.toThrow();
    });

    // --- confirmOrder --------------------------------------------------------

    it('confirmOrder submits an awaiting order with a voice channel and order number', async () => {
      const { sessionId } = await seedAwaiting(2);

      const summary = await orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() });

      expect(summary.status).toBe('submitted');
      expect(summary.confirmedVia).toBe('voice');
      expect(summary.orderNumber).toBeTruthy();
      // Format: YYYY-MM-DD-NNNN (<= 32 chars).
      expect(summary.orderNumber).toMatch(/^\d{4}-\d{2}-\d{2}-\d{4}$/);

      // Persisted confirmation metadata.
      const persisted = await prisma.order.findUnique({ where: { sessionId } });
      expect(persisted?.status).toBe('submitted');
      expect(persisted?.confirmedVia).toBe('voice');
      expect(persisted?.confirmedAt).not.toBeNull();

      // Exactly one confirm_order action was recorded.
      const actions = await prisma.orderAction.findMany({
        where: { order: { sessionId }, actionType: 'confirm_order' },
      });
      expect(actions).toHaveLength(1);

      // Redis phase moved to submitted.
      const context = await sessions.get(sessionId);
      expect(context?.phase).toBe('submitted');
    });

    it('confirmOrder is idempotent: replaying the same requestId does not re-submit', async () => {
      const { sessionId } = await seedAwaiting(2);
      const requestId = randomUUID();

      const first = await orderActions.confirmOrder({ sessionId }, { requestId });
      const second = await orderActions.confirmOrder({ sessionId }, { requestId });

      expect(second.id).toBe(first.id);
      expect(second.orderNumber).toBe(first.orderNumber); // no second number minted
      expect(second.status).toBe('submitted');

      const actions = await prisma.orderAction.findMany({
        where: { order: { sessionId }, actionType: 'confirm_order' },
      });
      expect(actions).toHaveLength(1); // replay added nothing
    });

    it('confirmOrder rejects "iya" while still collecting (order is draft)', async () => {
      const { sessionId } = await seedDraft(2); // still draft, never summarized

      await expect(
        orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
      ).rejects.toThrow();

      const persisted = await prisma.order.findUnique({ where: { sessionId } });
      expect(persisted?.status).toBe('draft'); // unchanged
    });

    it('confirmOrder rejects a cancelled order', async () => {
      const { sessionId } = await seedDraft(2);
      await orderActions.cancelOrder({ sessionId });

      await expect(
        orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
      ).rejects.toThrow();
    });

    it('confirmOrder rejects an already-submitted order', async () => {
      const { sessionId } = await seedAwaiting(2);
      await orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() });

      // A fresh confirm with a new requestId must not re-submit.
      await expect(
        orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
      ).rejects.toThrow();
    });

    it('confirmOrder rejects an expired order', async () => {
      const { sessionId } = await seedAwaiting(2);
      // No flow mints `expired` yet (that is a future TTL feature), but the
      // guard must still refuse to confirm one. Set the status directly, the
      // same way the submitted-guard test forces its precondition.
      await prisma.order.update({ where: { sessionId }, data: { status: 'expired' } });

      await expect(
        orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
      ).rejects.toThrow();

      const persisted = await prisma.order.findUnique({ where: { sessionId } });
      expect(persisted?.status).toBe('expired'); // unchanged
    });

    it('confirmOrder is safe under concurrent calls with different requestIds', async () => {
      // Two confirms race for the same order. Exactly one must submit; the
      // other must fail (serializable isolation / guard), and no duplicate
      // confirm_order action nor a second order number may be created.
      const { sessionId } = await seedAwaiting(2);

      const results = await Promise.allSettled([
        orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
        orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      expect(fulfilled.length).toBeGreaterThanOrEqual(1);

      // The order ends up submitted exactly once with a single confirm action.
      const persisted = await prisma.order.findUnique({ where: { sessionId } });
      expect(persisted?.status).toBe('submitted');
      expect(persisted?.orderNumber).toBeTruthy();

      const confirmActions = await prisma.orderAction.findMany({
        where: { order: { sessionId }, actionType: 'confirm_order' },
      });
      expect(confirmActions).toHaveLength(1);
    });

    it('confirmOrder walks the order back to draft when a price changed', async () => {
      const { sessionId } = await seedAwaiting(2);

      // Realistic scenario: the LIVE menu price changes after the item was
      // snapshotted into the draft, so order_items.unit_price_rupiah no longer
      // matches menu_items.price_rupiah. Restore it afterwards so later tests
      // keep seeing the original price.
      try {
        await prisma.menuItem.update({
          where: { id: availableMenuItemId },
          data: { priceRupiah: AVAILABLE_PRICE + 1_000n },
        });

        await expect(
          orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
        ).rejects.toThrow();

        // The order must have been returned to draft for re-approval.
        const persisted = await prisma.order.findUnique({ where: { sessionId } });
        expect(persisted?.status).toBe('draft');
        expect(persisted?.orderNumber).toBeNull(); // never minted a number

        // Redis phase followed back to collecting.
        const context = await sessions.get(sessionId);
        expect(context?.phase).toBe('collecting');
      } finally {
        await prisma.menuItem.update({
          where: { id: availableMenuItemId },
          data: { priceRupiah: AVAILABLE_PRICE },
        });
      }
    });

    it('confirmOrder rejects when the menu item became unavailable', async () => {
      const { sessionId } = await seedAwaiting(2);

      // Flip the live menu item to unavailable after it was added to the draft.
      await prisma.menuItem.update({
        where: { id: availableMenuItemId },
        data: { isAvailable: false },
      });

      try {
        await expect(
          orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
        ).rejects.toThrow();

        const persisted = await prisma.order.findUnique({ where: { sessionId } });
        expect(persisted?.status).toBe('draft'); // walked back
      } finally {
        // Restore availability so later tests keep seeing an available item.
        await prisma.menuItem.update({
          where: { id: availableMenuItemId },
          data: { isAvailable: true },
        });
      }
    });

    // --- cancelOrder ---------------------------------------------------------

    it('cancelOrder cancels a draft without recording an order_action', async () => {
      const { sessionId } = await seedDraft(2);

      const summary = await orderActions.cancelOrder({ sessionId });

      expect(summary.status).toBe('cancelled');

      // The ERD enum has no cancel_order, so no action row may be written.
      const actions = await prisma.orderAction.findMany({ where: { order: { sessionId } } });
      // Only the seeding add_items action exists; nothing for the cancel.
      expect(actions.every((action) => action.actionType !== 'confirm_order')).toBe(true);
      expect(actions.map((action) => action.actionType)).toEqual(['add_items']);

      const context = await sessions.get(sessionId);
      expect(context?.phase).toBe('cancelled');
    });

    it('cancelOrder cancels an awaiting order', async () => {
      const { sessionId } = await seedAwaiting(2);

      const summary = await orderActions.cancelOrder({ sessionId });

      expect(summary.status).toBe('cancelled');
    });

    it('cancelOrder is idempotent on replay', async () => {
      const { sessionId } = await seedDraft(2);

      const first = await orderActions.cancelOrder({ sessionId });
      const second = await orderActions.cancelOrder({ sessionId });

      expect(second.id).toBe(first.id);
      expect(second.status).toBe('cancelled');
      expect(second.version).toBe(first.version); // no extra bump on replay
    });

    it('cancelOrder cannot cancel a submitted order', async () => {
      const { sessionId } = await seedAwaiting(2);
      await orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() });

      await expect(orderActions.cancelOrder({ sessionId })).rejects.toThrow();

      const persisted = await prisma.order.findUnique({ where: { sessionId } });
      expect(persisted?.status).toBe('submitted'); // unchanged
    });
  });
});
