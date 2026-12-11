import { Body, Controller, Headers, Post } from '@nestjs/common';
import type { Update } from 'grammy/types';
import { TelegramService } from './telegram.service.js';

@Controller('telegram')
export class TelegramWebhookController {
  constructor(private readonly telegramService: TelegramService) {}

  @Post('webhook')
  async receiveUpdate(
    @Body() update: Update,
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
  ): Promise<{ ok: true }> {
    await this.telegramService.handleWebhookUpdate(update, secret);
    return { ok: true };
  }
}
