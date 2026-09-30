import type { INestApplication } from '@nestjs/common';
import { configureApp } from './configure-app';

describe('configureApp', () => {
  it('sets the API prefix and allows only the configured web origin', () => {
    const app = {
      setGlobalPrefix: jest.fn(),
      enableCors: jest.fn(),
      enableShutdownHooks: jest.fn(),
    } as unknown as INestApplication;

    configureApp(app, { WEB_ORIGIN: 'http://localhost:3000' });

    expect(app.setGlobalPrefix).toHaveBeenCalledWith('api');
    expect(app.enableCors).toHaveBeenCalledWith({ origin: 'http://localhost:3000' });
    expect(app.enableShutdownHooks).toHaveBeenCalledTimes(1);
  });
});
