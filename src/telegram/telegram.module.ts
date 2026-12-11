import { Module } from '@nestjs/common';
import { GameService } from '../game/game.service.js';
import { GameActionLogger } from '../logging/game-action.logger.js';
import { TelegramService } from './telegram.service.js';
import { TelegramWebhookController } from './telegram-webhook.controller.js';

@Module({
  controllers: [TelegramWebhookController],
  providers: [GameService, GameActionLogger, TelegramService],
})
export class TelegramModule {}
