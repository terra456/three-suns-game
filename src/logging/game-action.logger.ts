import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

@Injectable()
export class GameActionLogger {
  constructor(private readonly logger: PinoLogger) {}

  logCommand(sessionId: string, command: string): void {
    this.logger.info(
      { event: 'telegram.command', sessionId, command },
      'Telegram command received',
    );
  }

  logTelegramApiError(
    apiMethod: string,
    error: unknown,
    sessionId?: string,
  ): void {
    this.logger.error(
      {
        event: 'telegram.api.error',
        apiMethod,
        sessionId,
        errorType: error instanceof Error ? 'Error' : 'UnknownError',
      },
      'Telegram API request failed',
    );
  }

  logTelegramHandlerError(error: unknown): void {
    this.logger.error(
      {
        event: 'telegram.handler.error',
        errorType: error instanceof Error ? 'Error' : 'UnknownError',
      },
      'Telegram update handler failed',
    );
  }

  async executeTelegramApi<T>(
    apiMethod: string,
    operation: () => Promise<T>,
    sessionId?: string,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      this.logTelegramApiError(apiMethod, error, sessionId);
      throw error;
    }
  }

  logScaleChange(
    sessionId: string,
    previousScale: number,
    nextScale: number,
  ): void {
    this.logger.info(
      {
        event: 'game.scale.changed',
        sessionId,
        previousScale,
        nextScale,
      },
      'Game scale changed',
    );
  }

  logRoll(sessionId: string, result: number): void {
    this.logger.info(
      { event: 'game.roll', sessionId, result },
      'Game roll completed',
    );
  }

  logSessionStatusChange(
    sessionId: string,
    previousStatus: string,
    nextStatus: string,
  ): void {
    this.logger.info(
      {
        event: 'session.status.changed',
        sessionId,
        previousStatus,
        nextStatus,
      },
      'Game session status changed',
    );
  }
}
