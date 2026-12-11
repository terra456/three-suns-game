import { APP_FILTER } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnvironment } from './config/environment.js';
import { GlobalExceptionFilter } from './filters/global-exception.filter.js';
import { GameActionLogger } from './logging/game-action.logger.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-api-key"]',
            'token',
            'secret',
            'password',
            'TELEGRAM_BOT_TOKEN',
            'DATABASE_URL',
            '*.token',
            '*.secret',
            '*.password',
          ],
          censor: '[REDACTED]',
        },
        serializers: {
          req: (request: IncomingMessage) => ({
            method: request.method,
          }),
          res: (response: ServerResponse) => ({
            statusCode: response.statusCode,
          }),
        },
        customProps: () => ({ event: 'http.request' }),
      },
    }),
    PrismaModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    GameActionLogger,
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
  exports: [GameActionLogger],
})
export class AppModule {}
