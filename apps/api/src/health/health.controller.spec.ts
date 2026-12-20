import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns ok status for API liveness checks', () => {
    const controller = new HealthController();

    expect(controller.check()).toEqual({ status: 'ok', service: 'api' });
  });
});
