import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type { NluPrediction } from '@ngomongyuk/contracts';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { AppModule } from '../src/app.module';
import type { Env } from '../src/config/env.schema';
import { configureApp } from '../src/bootstrap/configure-app';
import { NluClientService } from '../src/assistant/nlu-client.service';
import { ToolExecutorService } from '../src/assistant/tool-executor.service';
import { RedisService } from '../src/redis/redis.service';
import { SessionService } from '../src/session/session.service';

describe('Assistant turns (HTTP integration)', () => {
  let app: INestApplication;
  let nlu: NluClientService;
  let tools: ToolExecutorService;
  let sessions: SessionService;
  let redis: RedisService;
  const disposableSessionIds = new Set<string>();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    const config = app.get(ConfigService<Env, true>);
    configureApp(app, { WEB_ORIGIN: config.get('WEB_ORIGIN', { infer: true }) });
    await app.init();
    nlu = app.get(NluClientService);
    tools = app.get(ToolExecutorService);
    sessions = app.get(SessionService);
    redis = app.get(RedisService);
  });

  afterAll(async () => {
    for (const sessionId of disposableSessionIds) {
      await redis.getClient().del(`voice:session:${sessionId}`);
    }
    await app.close();
  });

  it('rejects invalid request bodies before NLU or tool execution', async () => {
    const predict = jest.spyOn(nlu, 'predict');
    const execute = jest.spyOn(tools, 'execute');

    await request(app.getHttpServer() as unknown as Server)
      .post('/api/assistant/turns')
      .send({ sessionId: 'not-a-uuid', turnId: '', requestId: 'bad-id', text: '' })
      .expect(400);

    expect(predict).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    predict.mockRestore();
    execute.mockRestore();
  });

  it('accepts a valid turn and safely acknowledges a retry with the same requestId', async () => {
    const { sessionId } = await sessions.create();
    disposableSessionIds.add(sessionId);
    const turnId = 'utterance-1';
    const requestId = randomUUID();
    const prediction: NluPrediction = {
      text: 'halo',
      normalized: 'halo',
      tokens: ['halo'],
      intent: 'greeting',
      confidence: 0.9,
      slots: [],
      tags: ['O'],
      needs_review: false,
      engine: 'rules',
    };
    const predict = jest.spyOn(nlu, 'predict').mockResolvedValue(prediction);
    const execute = jest.spyOn(tools, 'execute');
    const body = { sessionId, turnId, requestId, text: 'halo' };

    await request(app.getHttpServer() as unknown as Server)
      .post('/api/assistant/turns')
      .send(body)
      .expect(201)
      .expect(({ body: responseBody }) => {
        expect(responseBody).toMatchObject({
          turnId,
          phase: 'collecting',
          responseText: 'Halo! Mau pesan apa?',
          needsClarification: false,
        });
      });

    await request(app.getHttpServer() as unknown as Server)
      .post('/api/assistant/turns')
      .send(body)
      .expect(201)
      .expect(({ body: responseBody }) => {
        expect(responseBody).toMatchObject({ responseText: 'Permintaan ini sudah diproses.' });
      });

    expect(predict).toHaveBeenCalledTimes(2);
    expect(execute).not.toHaveBeenCalled();
    predict.mockRestore();
    execute.mockRestore();
  });
});
