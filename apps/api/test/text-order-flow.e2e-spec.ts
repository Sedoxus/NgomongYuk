import { INestApplication, GatewayTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AssistantTurnResponseSchema,
  CreateSessionResponseSchema,
  type AssistantTurnRequest,
  type AssistantTurnResponse,
  type NluPrediction,
} from '@ngomongyuk/contracts';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap/configure-app';
import type { Env } from '../src/config/env.schema';
import { NluClientService } from '../src/assistant/nlu-client.service';
import { OrderActionService } from '../src/order/order-action.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';
import { SessionService } from '../src/session/session.service';

jest.setTimeout(120_000);

describe('Text-first order workflow (Postgres + Redis + NLU)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let sessions: SessionService;
  let nlu: NluClientService;
  let orderActions: OrderActionService;
  let chickenPriceRupiah: bigint;
  let fixtureCategoryId: string | undefined;
  let unavailableItemId: string | undefined;
  let unavailableDisplayNumber: number;
  let priceGuardItemId: string | undefined;
  const disposableSessionIds = new Set<string>();

  async function createSession(): Promise<string> {
    const response = await request(app.getHttpServer() as unknown as Server)
      .post('/api/sessions')
      .expect(201);
    const parsed = CreateSessionResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) throw new Error('Session endpoint returned an invalid contract');
    disposableSessionIds.add(parsed.data.sessionId);
    return parsed.data.sessionId;
  }

  async function sendTurn(input: AssistantTurnRequest): Promise<AssistantTurnResponse> {
    const response = await request(app.getHttpServer() as unknown as Server)
      .post('/api/assistant/turns')
      .send(input)
      .expect(201);
    const parsed = AssistantTurnResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) throw new Error('Assistant endpoint returned an invalid contract');
    return parsed.data;
  }

  async function cleanupSession(sessionId: string): Promise<void> {
    const order = await prisma.order.findUnique({ where: { sessionId } });
    if (order) {
      await prisma.orderAction.deleteMany({ where: { orderId: order.id } });
      await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
      await prisma.order.delete({ where: { id: order.id } });
    }
    await redis.getClient().del(`voice:session:${sessionId}`);
  }

  async function cleanupSessions(): Promise<void> {
    for (const sessionId of disposableSessionIds) await cleanupSession(sessionId);
    disposableSessionIds.clear();
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    const config = app.get(ConfigService<Env, true>);
    configureApp(app, { WEB_ORIGIN: config.get('WEB_ORIGIN', { infer: true }) });
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    sessions = app.get(SessionService);
    nlu = app.get(NluClientService);
    orderActions = app.get(OrderActionService);

    const chicken = await prisma.menuItem.findFirst({
      where: { name: 'Ayam Crispy', isAvailable: true, category: { isActive: true } },
    });
    if (!chicken) throw new Error('Seeded Ayam Crispy fixture is missing or unavailable');
    chickenPriceRupiah = chicken.priceRupiah;
    if (chickenPriceRupiah !== 18_000n) {
      throw new Error('Expected seeded Ayam Crispy price to be Rp18.000 for this MVP flow');
    }

    const suffix = randomUUID().slice(0, 8);
    const category = await prisma.menuCategory.create({
      data: { name: `__task11_${suffix}`, isActive: true },
    });
    fixtureCategoryId = category.id;

    const unavailable = await prisma.menuItem.create({
      data: {
        categoryId: category.id,
        displayNumber: 900_000 + Math.floor(Math.random() * 90_000),
        name: `__unavailable_${suffix}`,
        priceRupiah: 1_000n,
        isAvailable: false,
      },
    });
    unavailableItemId = unavailable.id;
    unavailableDisplayNumber = unavailable.displayNumber;

    const priceFixture = await prisma.menuItem.create({
      data: {
        categoryId: category.id,
        displayNumber: 900_000 + Math.floor(Math.random() * 90_000),
        name: `__price_guard_${suffix}`,
        priceRupiah: 1_000n,
        isAvailable: true,
      },
    });
    priceGuardItemId = priceFixture.id;
  }, 60_000);

  afterEach(async () => cleanupSessions());

  afterAll(async () => {
    if (disposableSessionIds.size > 0) await cleanupSessions();
    const disposableMenuItemIds = [unavailableItemId, priceGuardItemId].filter((id): id is string =>
      Boolean(id),
    );
    if (disposableMenuItemIds.length > 0) {
      await prisma.menuItem.deleteMany({ where: { id: { in: disposableMenuItemIds } } });
    }
    if (fixtureCategoryId) {
      await prisma.menuCategory.delete({ where: { id: fixtureCategoryId } });
    }
    await app.close();
  });

  it('adds two seeded Ayam Crispy, handles replay, recovers Redis, summarizes, and confirms by voice', async () => {
    const sessionId = await createSession();
    const addRequest: AssistantTurnRequest = {
      sessionId,
      turnId: 'order-utterance-1',
      requestId: randomUUID(),
      text: 'Saya mau dua ayam crispy.',
    };

    const added = await sendTurn(addRequest);
    expect(added.prediction.intent).toBe('add_order');
    expect(added.order).toMatchObject({
      status: 'draft',
      totalAmountRupiah: 36_000,
      items: [
        {
          itemNameSnapshot: 'Ayam Crispy',
          unitPriceRupiah: Number(chickenPriceRupiah),
          quantity: 2,
        },
      ],
    });

    const replay = await sendTurn(addRequest);
    expect(replay.responseText).toBe('Permintaan ini sudah diproses.');
    const actions = await prisma.orderAction.findMany({ where: { order: { sessionId } } });
    expect(actions.filter((action) => action.actionType === 'add_items')).toHaveLength(1);

    await redis.getClient().del(`voice:session:${sessionId}`);
    const summary = await sendTurn({
      sessionId,
      turnId: 'order-utterance-2',
      requestId: randomUUID(),
      text: 'Bacain pesanannya.',
    });
    expect(summary.phase).toBe('awaiting_confirmation');
    expect(summary.order?.status).toBe('awaiting_confirmation');
    expect(await sessions.get(sessionId)).toMatchObject({
      order_id: added.order?.id,
      phase: 'awaiting_confirmation',
    });

    const confirmed = await sendTurn({
      sessionId,
      turnId: 'order-utterance-3',
      requestId: randomUUID(),
      text: 'Iya, kirim.',
    });
    expect(confirmed.phase).toBe('submitted');
    expect(confirmed.order?.status).toBe('submitted');
    expect(confirmed.order?.confirmedVia).toBe('voice');
    expect(typeof confirmed.order?.orderNumber).toBe('string');
    expect(confirmed.order?.orderNumber).not.toBe('');
  });

  it('recommends sweet menu items and adds the first item by Redis reference', async () => {
    const sessionId = await createSession();
    const recommendation = await sendTurn({
      sessionId,
      turnId: 'recommendation-1',
      requestId: randomUUID(),
      text: 'Yang manis apa?',
    });
    expect(recommendation.prediction.intent).toBe('recommendation');
    expect(recommendation.executedTool).toBe('search_menu');

    const context = await sessions.get(sessionId);
    expect(context?.last_recommendations.length).toBeGreaterThan(0);
    const firstRecommendation = context?.last_recommendations[0];
    expect(firstRecommendation?.rank).toBe(1);

    const added = await sendTurn({
      sessionId,
      turnId: 'recommendation-2',
      requestId: randomUUID(),
      text: 'Yang pertama satu.',
    });
    expect(added.prediction.intent).toBe('add_order');
    expect(added.order?.items).toMatchObject([
      { menuItemId: firstRecommendation?.menu_item_id, quantity: 1 },
    ]);
  });

  it('does not create an order when “iya” arrives outside awaiting confirmation', async () => {
    const sessionId = await createSession();
    const result = await sendTurn({
      sessionId,
      turnId: 'invalid-confirmation',
      requestId: randomUUID(),
      text: 'Iya, kirim.',
    });

    expect(result.needsClarification).toBe(true);
    expect(result.executedTool).toBeNull();
    expect(await prisma.order.findUnique({ where: { sessionId } })).toBeNull();
  });

  it('does not create an order when NLU points at an unavailable item', async () => {
    const sessionId = await createSession();
    const prediction: NluPrediction = {
      text: 'pesan item unavailable',
      normalized: 'pesan item unavailable',
      tokens: ['pesan', 'item', 'unavailable'],
      intent: 'add_order',
      confidence: 0.9,
      slots: [
        {
          type: 'menu',
          value: '__unavailable_fixture',
          score: 1,
          start: 1,
          end: 3,
          menu_item_id: null,
          display_number: unavailableDisplayNumber,
        },
      ],
      tags: ['O', 'B-menu', 'I-menu'],
      needs_review: false,
      engine: 'rules',
    };
    const predict = jest.spyOn(nlu, 'predict').mockResolvedValue(prediction);
    try {
      const result = await sendTurn({
        sessionId,
        turnId: 'unavailable-item',
        requestId: randomUUID(),
        text: prediction.text,
      });
      expect(result.needsClarification).toBe(true);
      expect(result.order).toBeNull();
      expect(await prisma.order.findUnique({ where: { sessionId } })).toBeNull();
    } finally {
      predict.mockRestore();
    }
  });

  it('returns an NLU timeout without creating an order', async () => {
    const sessionId = await createSession();
    const predict = jest
      .spyOn(nlu, 'predict')
      .mockRejectedValue(new GatewayTimeoutException('NLU request timed out'));
    try {
      await request(app.getHttpServer() as unknown as Server)
        .post('/api/assistant/turns')
        .send({ sessionId, turnId: 'nlu-timeout', requestId: randomUUID(), text: 'halo' })
        .expect(504);
      expect(await prisma.order.findUnique({ where: { sessionId } })).toBeNull();
    } finally {
      predict.mockRestore();
    }
  });

  it('rejects confirmation after a disposable menu price changes and returns the order to draft', async () => {
    const sessionId = await sessions.create().then(({ sessionId: id }) => id);
    disposableSessionIds.add(sessionId);
    const addRequestId = randomUUID();
    await orderActions.addItems(
      { sessionId },
      {
        requestId: addRequestId,
        items: [{ menuItemId: priceGuardItemId!, quantity: 1 }],
      },
    );
    await orderActions.prepareSummary({ sessionId });
    await prisma.menuItem.update({
      where: { id: priceGuardItemId },
      data: { priceRupiah: 2_000n },
    });

    await expect(
      orderActions.confirmOrder({ sessionId }, { requestId: randomUUID() }),
    ).rejects.toThrow('Menu availability or price changed');

    const persisted = await prisma.order.findUnique({ where: { sessionId } });
    expect(persisted?.status).toBe('draft');
    const confirmActions = await prisma.orderAction.findMany({
      where: { order: { sessionId }, actionType: 'confirm_order' },
    });
    expect(confirmActions).toHaveLength(0);
  });
});
