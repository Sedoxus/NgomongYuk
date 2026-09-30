import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test, type TestingModule } from '@nestjs/testing';
import { CreateSessionResponseSchema, type CreateSessionResponse } from '@ngomongyuk/contracts';
import { SessionController } from './session.controller';
import { SessionService } from './session.service';

describe('SessionController', () => {
  const response: CreateSessionResponse = {
    sessionId: '11111111-1111-4111-8111-111111111111',
    phase: 'collecting',
  };
  const sessionService = {
    create: jest.fn<Promise<CreateSessionResponse>, []>().mockResolvedValue(response),
  };

  let controller: SessionController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SessionController],
      providers: [{ provide: SessionService, useValue: sessionService }],
    }).compile();

    controller = module.get(SessionController);
  });

  it('creates a session and returns the shared response contract', async () => {
    const result = await controller.create();

    expect(sessionService.create).toHaveBeenCalledTimes(1);
    expect(CreateSessionResponseSchema.parse(result)).toEqual(response);
  });

  it('is registered as POST /sessions', () => {
    expect(Reflect.getMetadata(PATH_METADATA, SessionController)).toBe('sessions');
    expect(Reflect.getMetadata(PATH_METADATA, SessionController.prototype.create)).toBe('/');
    expect(Reflect.getMetadata(METHOD_METADATA, SessionController.prototype.create)).toBe(
      RequestMethod.POST,
    );
  });
});
