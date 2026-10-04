jest.mock('./assistant.service', () => ({ AssistantService: class {} }));

import { INestApplication } from '@nestjs/common';
import { APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import type { AssistantTurnResponse } from '@ngomongyuk/contracts';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';

describe('AssistantController Zod boundary', () => {
  let app: INestApplication;
  const handleTurn = jest.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AssistantController],
      providers: [
        { provide: AssistantService, useValue: { handleTurn } },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => app.close());

  beforeEach(() => handleTurn.mockClear());

  it('returns 400 for an invalid request without calling the assistant service', async () => {
    await request(app.getHttpServer() as unknown as Server)
      .post('/api/assistant/turns')
      .send({ sessionId: 'bad', turnId: '', requestId: 'bad', text: '' })
      .expect(400);

    expect(handleTurn).not.toHaveBeenCalled();
  });

  it('passes a valid request to the assistant service', async () => {
    const response: AssistantTurnResponse = {
      turnId: 'turn-1',
      prediction: {
        text: 'halo', normalized: 'halo', tokens: ['halo'], intent: 'greeting',
        confidence: 0.9, slots: [], tags: ['O'], needs_review: false, engine: 'rules',
      },
      executedTool: null,
      phase: 'collecting',
      responseText: 'Halo! Mau pesan apa?',
      order: null,
      needsClarification: false,
    };
    handleTurn.mockResolvedValue(response);
    const body = {
      sessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 'turn-1',
      requestId: '22222222-2222-4222-8222-222222222222',
      text: 'halo',
    };

    await request(app.getHttpServer() as unknown as Server)
      .post('/api/assistant/turns')
      .send(body)
      .expect(201)
      .expect(({ body: responseBody }) => expect(responseBody).toEqual(response));

    expect(handleTurn).toHaveBeenCalledWith(expect.objectContaining(body));
  });
});
