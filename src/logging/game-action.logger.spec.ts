import { Test, TestingModule } from '@nestjs/testing';
import { PinoLogger } from 'nestjs-pino';
import { GameActionLogger } from './game-action.logger.js';

type LogEntry = {
  level: 'info' | 'error';
  fields: Record<string, unknown>;
  message: string;
};

describe('GameActionLogger', () => {
  let actionLogger: GameActionLogger;
  let entries: LogEntry[];

  beforeEach(async () => {
    entries = [];
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GameActionLogger,
        {
          provide: PinoLogger,
          useValue: {
            info: (fields: Record<string, unknown>, message: string) =>
              entries.push({ level: 'info', fields, message }),
            error: (fields: Record<string, unknown>, message: string) =>
              entries.push({ level: 'error', fields, message }),
          },
        },
      ],
    }).compile();

    actionLogger = module.get<GameActionLogger>(GameActionLogger);
  });

  it('logs key game actions with their session id', () => {
    actionLogger.logCommand('session-1', '/start');
    actionLogger.logScaleChange('session-1', 1, 2);
    actionLogger.logRoll('session-1', 4);
    actionLogger.logSessionStatusChange('session-1', 'waiting', 'active');

    expect(entries).toEqual([
      {
        level: 'info',
        fields: {
          event: 'telegram.command',
          sessionId: 'session-1',
          command: '/start',
        },
        message: 'Telegram command received',
      },
      {
        level: 'info',
        fields: {
          event: 'game.scale.changed',
          sessionId: 'session-1',
          previousScale: 1,
          nextScale: 2,
        },
        message: 'Game scale changed',
      },
      {
        level: 'info',
        fields: { event: 'game.roll', sessionId: 'session-1', result: 4 },
        message: 'Game roll completed',
      },
      {
        level: 'info',
        fields: {
          event: 'session.status.changed',
          sessionId: 'session-1',
          previousStatus: 'waiting',
          nextStatus: 'active',
        },
        message: 'Game session status changed',
      },
    ]);
  });

  it('logs and rethrows Telegram API failures without including their messages', async () => {
    const failure = new Error('Failure containing a sensitive token');
    const operation = () => Promise.reject(failure);

    await expect(
      actionLogger.executeTelegramApi('sendMessage', operation, 'session-1'),
    ).rejects.toBe(failure);

    expect(entries).toEqual([
      {
        level: 'error',
        fields: {
          event: 'telegram.api.error',
          apiMethod: 'sendMessage',
          sessionId: 'session-1',
          errorType: 'Error',
        },
        message: 'Telegram API request failed',
      },
    ]);
  });

  it('logs Telegram handler errors without exposing the error message', () => {
    actionLogger.logTelegramHandlerError(
      new Error('Failure containing private request data'),
    );

    expect(entries).toEqual([
      {
        level: 'error',
        fields: {
          event: 'telegram.handler.error',
          errorType: 'Error',
        },
        message: 'Telegram update handler failed',
      },
    ]);
  });
});
