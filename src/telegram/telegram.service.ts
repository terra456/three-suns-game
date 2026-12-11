import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot, GrammyError, HttpError, InlineKeyboard } from 'grammy';
import type { Context } from 'grammy';
import type { Update } from 'grammy/types';
import { randomBytes } from 'node:crypto';
import { GameRuleError, GameService } from '../game/game.service.js';
import type { TelegramPlayer } from '../game/game.service.js';
import { GameActionLogger } from '../logging/game-action.logger.js';

const HELP_TEXT = [
  'Three Suns Game — многопользовательская игра об общей цивилизации.',
  '',
  'Игроки обсуждают задания в групповом чате своей сессии.',
  'Создайте игру в группе, затем вступайте в неё там или по коду из личных сообщений.',
  '',
  'Команды: /start, /help, /rules, /newgame, /join, /status.',
].join('\n');

const RULES_TEXT = [
  'Игроки действуют как одна цивилизация и совместно исследуют мир.',
  'Обсуждение сессии проходит в её групповом чате.',
  'Ответ на задание даётся один раз от всей команды.',
].join('\n');

const MENU_KEYBOARD = new InlineKeyboard()
  .text('Создать игру', 'create_game')
  .text('Вступить', 'join_game')
  .row()
  .text('Статус', 'show_status')
  .text('Помощь', 'show_help');

const BOT_COMMANDS = [
  { command: 'start', description: 'Запуск и регистрация' },
  { command: 'help', description: 'Справка по командам' },
  { command: 'rules', description: 'Краткие правила игры' },
  { command: 'newgame', description: 'Создать игру в группе' },
  { command: 'join', description: 'Вступить в игру' },
  { command: 'status', description: 'Состояние игры' },
  { command: 'task', description: 'Команда следующего этапа' },
  { command: 'submit', description: 'Команда следующего этапа' },
  { command: 'archive', description: 'Команда следующего этапа' },
  { command: 'hypothesis', description: 'Команда следующего этапа' },
  { command: 'predict', description: 'Команда следующего этапа' },
];

@Injectable()
export class TelegramService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  readonly bot: Bot;
  private readonly webhookSecret = randomBytes(32).toString('hex');
  private readonly recentCommands = new Map<string, number>();
  private readonly webhookUrl?: string;
  private readonly nodeEnv: string;

  constructor(
    config: ConfigService,
    private readonly gameService: GameService,
    private readonly actionLogger: GameActionLogger,
  ) {
    this.bot = new Bot(config.getOrThrow<string>('TELEGRAM_BOT_TOKEN'));
    this.webhookUrl = config.get<string>('WEBHOOK_URL');
    this.nodeEnv = config.get<string>('NODE_ENV', 'development');
    this.registerHandlers();
  }

  onApplicationBootstrap(): void {
    if (this.nodeEnv === 'test') {
      return;
    }

    void this.initializeBot();
  }

  private async initializeBot(): Promise<void> {
    try {
      await this.bot.init();
    } catch (error) {
      this.actionLogger.logTelegramApiError('getMe', error);
      return;
    }

    try {
      await this.bot.api.setMyCommands(BOT_COMMANDS);
    } catch (error) {
      this.actionLogger.logTelegramApiError('setMyCommands', error);
    }

    if (this.webhookUrl) {
      const url = new URL('/telegram/webhook', this.webhookUrl).toString();
      try {
        await this.bot.api.setWebhook(url, {
          secret_token: this.webhookSecret,
        });
      } catch (error) {
        this.actionLogger.logTelegramApiError('setWebhook', error);
      }
      return;
    }

    void this.startPolling();
  }

  private async startPolling(): Promise<void> {
    try {
      await this.bot.api.deleteWebhook();
    } catch (error) {
      this.actionLogger.logTelegramApiError('deleteWebhook', error);
      return;
    }

    try {
      await this.bot.start();
    } catch (error) {
      this.actionLogger.logTelegramApiError(
        error instanceof GrammyError ? error.method : 'getUpdates',
        error,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.bot.stop();
  }

  async handleWebhookUpdate(update: Update, secret: string | undefined) {
    if (secret !== this.webhookSecret) {
      throw new UnauthorizedException('Invalid Telegram webhook secret');
    }
    await this.bot.handleUpdate(update);
  }

  private registerHandlers(): void {
    this.bot.catch((error) => {
      if (error instanceof GrammyError) {
        this.actionLogger.logTelegramApiError(error.method, error);
      } else if (error instanceof HttpError) {
        this.actionLogger.logTelegramApiError('http_request', error);
      } else {
        this.actionLogger.logTelegramHandlerError(error);
      }
    });

    this.bot.use(async (ctx, next) => {
      const text = ctx.message?.text;
      const command = text
        ?.match(/^\/([a-z0-9_]+)(?:@\w+)?(?:\s|$)/i)?.[1]
        .toLowerCase();
      if (!text || !command || !ctx.from || !ctx.chat) {
        await next();
        return;
      }

      const now = Date.now();
      for (const [key, timestamp] of this.recentCommands) {
        if (now - timestamp > 2000) {
          this.recentCommands.delete(key);
        }
      }

      const key = `${ctx.chat.id}:${ctx.from.id}:${command}:${text.trim().toLowerCase()}`;
      const previous = this.recentCommands.get(key);
      if (previous !== undefined && now - previous < 1500) {
        await ctx.reply('Эта команда уже обработана. Попробуйте чуть позже.');
        return;
      }
      this.recentCommands.set(key, now);
      await next();
    });

    this.bot.command('start', async (ctx) => {
      const player = this.getPlayer(ctx);
      if (!player) return;
      await this.runGameAction(ctx, async () => {
        await this.gameService.registerPlayer(player);
        await ctx.reply('Добро пожаловать! Вы зарегистрированы.', {
          reply_markup: MENU_KEYBOARD,
        });
      });
    });

    this.bot.command('help', async (ctx) => {
      await ctx.reply(HELP_TEXT, { reply_markup: MENU_KEYBOARD });
    });
    this.bot.command('rules', async (ctx) => {
      await ctx.reply(RULES_TEXT, { reply_markup: MENU_KEYBOARD });
    });

    this.bot.command('newgame', async (ctx) => {
      const player = this.getPlayer(ctx);
      if (!player) return;
      const chatId = this.getGroupChatId(ctx);
      if (!chatId) {
        await ctx.reply(
          'Создать игру можно в групповом чате. Добавьте туда бота.',
        );
        return;
      }
      const title = ctx.match.trim() || 'Игра Three Suns';
      await this.runGameAction(ctx, async () => {
        const session = await this.gameService.createSession(
          player,
          chatId,
          title.slice(0, 100),
        );
        await ctx.reply(
          `Игра «${session.title}» создана.\nКод: ${session.code}\n` +
            `Игроков: 1/${session.maxPlayers}. Обсуждение проходит в этой группе.`,
          { reply_markup: MENU_KEYBOARD },
        );
      });
    });

    this.bot.command('join', async (ctx) => {
      const player = this.getPlayer(ctx);
      if (!player) return;
      const code = ctx.match.trim().toUpperCase();
      const chatId = this.getGroupChatId(ctx);
      if (!chatId && !code) {
        await ctx.reply('В личном сообщении используйте: /join <код игры>.');
        return;
      }
      await this.runGameAction(ctx, async () => {
        const result = await this.gameService.joinSession(
          player,
          chatId,
          code || undefined,
        );
        await ctx.reply(
          `Вы вступили в игру «${result.session.title}».\n` +
            `Игроков: ${result.memberCount}/${result.session.maxPlayers}. ` +
            'Обсуждение проходит в групповом чате сессии.',
        );
      });
    });

    this.bot.command('status', async (ctx) => {
      const player = this.getPlayer(ctx);
      if (!player) return;
      await this.sendStatus(
        ctx,
        player,
        this.getGroupChatId(ctx),
        ctx.match.trim().toUpperCase() || undefined,
      );
    });

    for (const command of [
      'task',
      'submit',
      'archive',
      'hypothesis',
      'predict',
    ]) {
      this.bot.command(command, (ctx) =>
        ctx.reply(`Команда /${command} будет в следующем этапе.`),
      );
    }

    this.bot.callbackQuery('create_game', async (ctx) => {
      await ctx.answerCallbackQuery();
      const player = this.getPlayer(ctx);
      if (!player) return;
      const chatId = this.getGroupChatId(ctx);
      if (!chatId) {
        await ctx.reply(
          'Добавьте бота в группу, чтобы создать там игровую сессию.',
        );
        return;
      }
      await this.runGameAction(ctx, async () => {
        const session = await this.gameService.createSession(
          player,
          chatId,
          'Игра Three Suns',
        );
        await ctx.reply(
          `Игра создана. Код: ${session.code}\n` +
            `Игроков: 1/${session.maxPlayers}. Обсуждение — в этой группе.`,
          { reply_markup: MENU_KEYBOARD },
        );
      });
    });

    this.bot.callbackQuery('join_game', async (ctx) => {
      await ctx.answerCallbackQuery();
      const chatId = this.getGroupChatId(ctx);
      if (!chatId) {
        await ctx.reply(
          'Чтобы вступить из личных сообщений, отправьте /join <код игры>.',
        );
        return;
      }
      const player = this.getPlayer(ctx);
      if (!player) return;
      await this.runGameAction(ctx, async () => {
        const result = await this.gameService.joinSession(player, chatId);
        await ctx.reply(
          `Вы вступили в игру «${result.session.title}». ` +
            `Игроков: ${result.memberCount}/${result.session.maxPlayers}.`,
        );
      });
    });

    this.bot.callbackQuery('show_status', async (ctx) => {
      await ctx.answerCallbackQuery();
      const player = this.getPlayer(ctx);
      if (!player) return;
      await this.sendStatus(ctx, player, this.getGroupChatId(ctx));
    });

    this.bot.callbackQuery('show_help', async (ctx) => {
      await ctx.answerCallbackQuery();
      await ctx.reply(HELP_TEXT, { reply_markup: MENU_KEYBOARD });
    });
  }

  private async sendStatus(
    ctx: Context,
    player: TelegramPlayer,
    chatId?: string,
    code?: string,
  ): Promise<void> {
    await this.runGameAction(ctx, async () => {
      const session = await this.gameService.getSessionStatus(
        player.id,
        chatId,
        code,
      );
      if (!session) {
        await ctx.reply(
          'Активная игра не найдена. В группе создайте её командой /newgame, ' +
            'а в личном сообщении укажите код: /status <код>.',
        );
        return;
      }
      const stability = session.civilization?.stability;
      await ctx.reply(
        `Игра «${session.title}»\n` +
          `Код: ${session.code}\n` +
          `Состояние: ${this.statusLabel(session.status)}\n` +
          `Игроков: ${session._count.members}/${session.maxPlayers}\n` +
          `Стабильность цивилизации: ${stability ?? 'не задана'}`,
      );
    });
  }

  private async runGameAction(
    ctx: Context,
    action: () => Promise<void>,
  ): Promise<void> {
    try {
      await action();
    } catch (error) {
      if (error instanceof GameRuleError) {
        await ctx.reply(error.message);
        return;
      }
      throw error;
    }
  }

  private getPlayer(ctx: Context): TelegramPlayer | undefined {
    if (!ctx.from) return undefined;
    const name = [ctx.from.first_name, ctx.from.last_name]
      .filter(Boolean)
      .join(' ');
    return {
      id: BigInt(ctx.from.id),
      username: ctx.from.username,
      displayName: name || ctx.from.username || `Игрок ${ctx.from.id}`,
    };
  }

  private isGroup(ctx: Context): boolean {
    return ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
  }

  private getGroupChatId(ctx: Context): string | undefined {
    return this.isGroup(ctx) && ctx.chat ? String(ctx.chat.id) : undefined;
  }

  private statusLabel(status: string): string {
    switch (status) {
      case 'waiting':
        return 'ожидание игроков';
      case 'active':
        return 'идёт игра';
      case 'finished':
        return 'завершена';
      default:
        return status;
    }
  }
}
