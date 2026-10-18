import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('KitchenController (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let testOrderId: string;
  let testSessionId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    
    // Mimic the global config
    app.setGlobalPrefix('api');
    await app.init();
    
    prisma = app.get<PrismaService>(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Clear orders table
    await prisma.orderAction.deleteMany();
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();

    // Create a submitted order for testing
    testSessionId = '00000000-0000-0000-0000-000000000000';
    const order = await prisma.order.create({
      data: {
        sessionId: testSessionId,
        status: 'submitted',
        version: 1,
        totalAmountRupiah: 10000n,
        orderNumber: 'K001',
      }
    });
    testOrderId = order.id;
  });

  describe('GET /api/orders/kitchen', () => {
    it('returns a list of active orders', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/orders/kitchen')
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThan(0);
      expect(response.body[0].id).toBe(testOrderId);
      expect(response.body[0].status).toBe('submitted');
      // completed should not be returned (this is implicitly tested if we add a completed one, but we skip for brevity here)
    });
  });

  describe('PATCH /api/orders/:id/status', () => {
    it('updates the status to preparing and bumps version', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/api/orders/kitchen/${testOrderId}/status`)
        .send({ status: 'preparing', version: 1 })
        .expect(200);

      expect(response.body.status).toBe('preparing');
      expect(response.body.version).toBe(2);

      // Verify DB
      const dbOrder = await prisma.order.findUnique({ where: { id: testOrderId } });
      expect(dbOrder?.status).toBe('preparing');
      expect(dbOrder?.version).toBe(2);
    });

    it('fails with 409 if version is stale', async () => {
      await request(app.getHttpServer())
        .patch(`/api/orders/kitchen/${testOrderId}/status`)
        .send({ status: 'preparing', version: 0 }) // stale version
        .expect(409);
    });

    it('fails with 409 if transition is illegal', async () => {
      await request(app.getHttpServer())
        .patch(`/api/orders/kitchen/${testOrderId}/status`)
        .send({ status: 'ready', version: 1 }) // skip transition
        .expect(409);
    });
  });

});
