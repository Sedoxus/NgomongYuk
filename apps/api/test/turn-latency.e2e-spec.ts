import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { NluPrediction } from '@ngomongyuk/contracts';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { AppModule } from '../src/app.module';
import { AssistantService } from '../src/assistant/assistant.service';
import { NluClientService } from '../src/assistant/nlu-client.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';
import { SessionService } from '../src/session/session.service';

/**
 * Benchmark latency satu giliran asisten terhadap Postgres + Redis sungguhan.
 * NLU di-mock supaya yang terukur hanya API + database. Tidak ikut `test:e2e`
 * biasa; jalankan dengan RUN_LATENCY_BENCH=1. Tidak mengonfirmasi order, jadi
 * layar dapur tidak kebanjiran order uji. Semua data uji dihapus di akhir.
 */
const run = process.env.RUN_LATENCY_BENCH === '1' ? describe : describe.skip;
const SESSIONS = Number(process.env.LATENCY_BENCH_SESSIONS ?? 4);
const IDLE_MS = 12_000;

jest.setTimeout(600_000);

type Step = { label: string; text: string; prediction: NluPrediction };

function prediction(
  text: string,
  intent: NluPrediction['intent'],
  slots: NluPrediction['slots'] = [],
): NluPrediction {
  const tokens = text.split(' ');
  return {
    text,
    normalized: text,
    tokens,
    intent,
    confidence: 0.95,
    slots,
    tags: tokens.map(() => 'O'),
    needs_review: false,
    engine: 'rules',
  };
}

function menuSlot(displayNumber: number): NluPrediction['slots'][number] {
  return {
    type: 'menu',
    value: String(displayNumber),
    score: 1,
    start: 0,
    end: 1,
    menu_item_id: null,
    display_number: displayNumber,
  };
}

function quantitySlot(quantity: number): NluPrediction['slots'][number] {
  return {
    type: 'quantity',
    value: quantity,
    score: 1,
    start: 0,
    end: 1,
    menu_item_id: null,
    display_number: null,
  };
}

const STEPS: Step[] = [
  {
    label: 'add (order baru)',
    text: 'dua ayam crispy',
    prediction: prediction('dua ayam crispy', 'add_order', [menuSlot(1), quantitySlot(2)]),
  },
  {
    label: 'add (baris baru)',
    text: 'satu es teh manis',
    prediction: prediction('satu es teh manis', 'add_order', [menuSlot(2), quantitySlot(1)]),
  },
  {
    label: 'add (gabung baris)',
    text: 'tambah satu ayam crispy',
    prediction: prediction('tambah satu ayam crispy', 'add_order', [menuSlot(1), quantitySlot(1)]),
  },
  {
    label: 'tanya menu',
    text: 'ada menu apa aja',
    prediction: prediction('ada menu apa aja', 'query_menu'),
  },
  {
    label: 'ringkasan',
    text: 'bacain pesanannya',
    prediction: prediction('bacain pesanannya', 'order_summary'),
  },
];

type Sample = { ms: number; sql: number; redis: number };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

run('Assistant turn latency (live Postgres + Redis)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let sessions: SessionService;
  let assistant: AssistantService;
  const sessionIds = new Set<string>();
  const sqlLog: string[] = [];
  let redisCommands = 0;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    sessions = app.get(SessionService);
    assistant = app.get(AssistantService);

    const byText = new Map(STEPS.map((step) => [step.text, step.prediction]));
    jest
      .spyOn(app.get(NluClientService), 'predict')
      .mockImplementation((text: string) => Promise.resolve(byText.get(text)!));

    prisma.$on('query', (event) => sqlLog.push(event.query));
    const client = redis.getClient();
    for (const command of ['get', 'set', 'del'] as const) {
      const original = client[command].bind(client) as (...args: unknown[]) => unknown;
      (client as unknown as Record<string, unknown>)[command] = (...args: unknown[]) => {
        redisCommands += 1;
        return original(...args);
      };
    }
  });

  afterAll(async () => {
    for (const sessionId of sessionIds) {
      const order = await prisma.order.findUnique({ where: { sessionId } });
      if (order) {
        await prisma.orderAction.deleteMany({ where: { orderId: order.id } });
        await prisma.orderItem.deleteMany({ where: { orderId: order.id } });
        await prisma.order.delete({ where: { id: order.id } });
      }
      await redis.getClient().del(`voice:session:${sessionId}`);
    }
    await app.close();
  });

  async function timedTurn(sessionId: string, step: Step): Promise<Sample> {
    const sqlBefore = sqlLog.length;
    const redisBefore = redisCommands;
    const startedAt = performance.now();
    await assistant.handleTurn({
      sessionId,
      turnId: randomUUID(),
      requestId: randomUUID(),
      text: step.text,
    });
    return {
      ms: performance.now() - startedAt,
      sql: sqlLog.length - sqlBefore,
      redis: redisCommands - redisBefore,
    };
  }

  async function newSession(): Promise<string> {
    const { sessionId } = await sessions.create();
    sessionIds.add(sessionId);
    return sessionId;
  }

  it('measures each turn type', async () => {
    // Sesi pemanasan: membuka koneksi pool dan memuat menu, tidak dihitung.
    const warmup = await newSession();
    for (const step of STEPS) await timedTurn(warmup, step);

    const samples = new Map<string, Sample[]>(STEPS.map((step) => [step.label, []]));
    let sampleSql: string[] = [];
    for (let index = 0; index < SESSIONS; index += 1) {
      const sessionId = await newSession();
      for (const step of STEPS) {
        const sqlStart = sqlLog.length;
        samples.get(step.label)!.push(await timedTurn(sessionId, step));
        if (index === 0 && step.label === 'add (baris baru)') sampleSql = sqlLog.slice(sqlStart);
      }
    }

    // Jeda di atas idle timeout bawaan pg.Pool (10 detik): giliran pertama
    // setelahnya menunjukkan biaya koneksi yang harus dibuka ulang.
    await sleep(IDLE_MS);
    const idleSession = await newSession();
    const idle = await timedTurn(idleSession, STEPS[0]);
    // Giliran berikutnya tanpa jeda: pembanding untuk melihat biaya idle sendiri.
    const warm = await timedTurn(idleSession, STEPS[1]);

    const rows = [...samples].map(([label, values]) => ({
      giliran: label,
      'median ms': Math.round(median(values.map((v) => v.ms))),
      'min ms': Math.round(Math.min(...values.map((v) => v.ms))),
      'max ms': Math.round(Math.max(...values.map((v) => v.ms))),
      sql: median(values.map((v) => v.sql)),
      redis: median(values.map((v) => v.redis)),
    }));
    for (const [label, turn] of [
      [`add setelah idle ${IDLE_MS / 1000}s`, idle],
      ['add tepat setelahnya (hangat)', warm],
    ] as const) {
      rows.push({
        giliran: label,
        'median ms': Math.round(turn.ms),
        'min ms': Math.round(turn.ms),
        'max ms': Math.round(turn.ms),
        sql: turn.sql,
        redis: turn.redis,
      });
    }

    const table = [
      '| giliran | median ms | min ms | max ms | sql | redis |',
      '| --- | --- | --- | --- | --- | --- |',
      ...rows.map(
        (row) =>
          `| ${row.giliran} | ${row['median ms']} | ${row['min ms']} | ${row['max ms']} | ${row.sql} | ${row.redis} |`,
      ),
    ].join('\n');
    const statements = sampleSql.map((sql, i) => `${i + 1}. ${sql.slice(0, 110)}`).join('\n');
    process.stdout.write(`\n${table}\n\nSQL untuk satu "add (baris baru)":\n${statements}\n`);
  });
});
