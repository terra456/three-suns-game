import { validateEnvironment } from './environment.js';

describe('validateEnvironment', () => {
  it('accepts valid required values and an empty optional webhook URL', () => {
    expect(
      validateEnvironment({
        DATABASE_URL: 'postgresql://localhost:5432/three_suns',
        TELEGRAM_BOT_TOKEN: 'test-token',
        NODE_ENV: 'test',
        WEBHOOK_URL: '',
      }),
    ).toMatchObject({
      DATABASE_URL: 'postgresql://localhost:5432/three_suns',
      TELEGRAM_BOT_TOKEN: 'test-token',
      NODE_ENV: 'test',
      WEBHOOK_URL: undefined,
      PORT: 3000,
    });
  });

  it('reports invalid variable names without including their values', () => {
    let message = '';

    try {
      validateEnvironment({
        DATABASE_URL: 'not-a-database-url-secret',
        NODE_ENV: 'test',
      });
    } catch (caughtError) {
      if (caughtError instanceof Error) {
        message = caughtError.message;
      } else {
        throw caughtError;
      }
    }

    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('TELEGRAM_BOT_TOKEN');
    expect(message).not.toContain('not-a-database-url-secret');
  });

  it('requires HTTPS for a configured webhook URL', () => {
    expect(() =>
      validateEnvironment({
        DATABASE_URL: 'postgresql://localhost:5432/three_suns',
        TELEGRAM_BOT_TOKEN: 'test-token',
        NODE_ENV: 'test',
        WEBHOOK_URL: 'http://example.test',
      }),
    ).toThrow('WEBHOOK_URL: must use HTTPS');
  });

  it('defaults NODE_ENV to development when it is not configured', () => {
    expect(
      validateEnvironment({
        DATABASE_URL: 'postgresql://localhost:5432/three_suns',
        TELEGRAM_BOT_TOKEN: 'test-token',
      }).NODE_ENV,
    ).toBe('development');
  });
});
