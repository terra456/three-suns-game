import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

export const MAX_SESSION_PLAYERS = 8;

export type TelegramPlayer = {
  id: bigint;
  username?: string;
  displayName: string;
};

export class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}

@Injectable()
export class GameService {
  constructor(private readonly prisma: PrismaService) {}

  async registerPlayer(player: TelegramPlayer) {
    return this.prisma.user.upsert({
      where: { telegramId: player.id },
      create: {
        telegramId: player.id,
        username: player.username ?? null,
        displayName: player.displayName,
      },
      update: {
        username: player.username ?? null,
        displayName: player.displayName,
      },
    });
  }

  async createSession(player: TelegramPlayer, chatId: string, title: string) {
    const user = await this.registerPlayer(player);
    const code = randomBytes(4).toString('hex').toUpperCase();

    return this.prisma.gameSession.create({
      data: {
        code,
        title,
        maxPlayers: MAX_SESSION_PLAYERS,
        createdById: user.id,
        telegramChatId: chatId,
        members: { create: { userId: user.id, role: 'admin' } },
        civilization: { create: {} },
      },
      include: { members: true, civilization: true },
    });
  }

  async joinSession(player: TelegramPlayer, chatId?: string, code?: string) {
    const user = await this.registerPlayer(player);
    const normalizedCode = code?.toUpperCase();
    const session = normalizedCode
      ? await this.prisma.gameSession.findUnique({
          where: { code: normalizedCode },
        })
      : chatId
        ? await this.prisma.gameSession.findFirst({
            where: { telegramChatId: chatId, status: 'waiting' },
            orderBy: { createdAt: 'desc' },
          })
        : null;

    if (!session) {
      throw new GameRuleError(
        normalizedCode
          ? 'Сессия с таким кодом не найдена.'
          : 'В этой группе нет открытой игры. Создайте её командой /newgame.',
      );
    }

    const existingMembership = await this.prisma.sessionMember.findUnique({
      where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
    });
    if (existingMembership) {
      throw new GameRuleError('Вы уже участвуете в этой игре.');
    }
    if (session.status !== 'waiting') {
      throw new GameRuleError('Набор игроков в эту игру уже завершён.');
    }

    const memberCount = await this.prisma.sessionMember.count({
      where: { sessionId: session.id },
    });
    if (memberCount >= session.maxPlayers) {
      throw new GameRuleError('В этой игре уже достигнут лимит игроков.');
    }

    await this.prisma.sessionMember.create({
      data: { sessionId: session.id, userId: user.id, role: 'player' },
    });
    return { session, memberCount: memberCount + 1 };
  }

  async getSessionStatus(playerId: bigint, chatId?: string, code?: string) {
    const session = code
      ? await this.prisma.gameSession.findUnique({
          where: { code },
          include: {
            _count: { select: { members: true } },
            civilization: true,
          },
        })
      : chatId
        ? await this.prisma.gameSession.findFirst({
            where: { telegramChatId: chatId, status: { not: 'finished' } },
            orderBy: { updatedAt: 'desc' },
            include: {
              _count: { select: { members: true } },
              civilization: true,
            },
          })
        : await this.prisma.gameSession.findFirst({
            where: {
              status: { not: 'finished' },
              members: { some: { user: { telegramId: playerId } } },
            },
            orderBy: { updatedAt: 'desc' },
            include: {
              _count: { select: { members: true } },
              civilization: true,
            },
          });

    return session;
  }
}
