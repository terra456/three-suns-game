import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  GameRuleError,
  GameService,
  MAX_SESSION_PLAYERS,
} from './game.service.js';
import type { TelegramPlayer } from './game.service.js';

type SessionCreateArgs = {
  data: {
    code: string;
    title: string;
    maxPlayers: number;
    createdById: string;
    telegramChatId: string;
    members: { create: { userId: string; role: string } };
    civilization: { create: Record<string, never> };
  };
  include: { members: boolean; civilization: boolean };
};

type UserUpsertArgs = {
  where: { telegramId: bigint };
  create: {
    telegramId: bigint;
    username: string | null;
    displayName: string;
  };
  update: { username: string | null; displayName: string };
};

describe('GameService', () => {
  let service: GameService;
  let userUpsertArgs: UserUpsertArgs[];
  let sessionCreateArgs: SessionCreateArgs | undefined;
  let sessionCreateResult: unknown;
  let session: {
    id: string;
    code: string;
    status: string;
    maxPlayers: number;
  } | null;
  let membership: unknown;
  let memberCount: number;
  let memberCreateCalls: number;
  const player: TelegramPlayer = {
    id: 123n,
    username: 'player',
    displayName: 'Player One',
  };

  beforeEach(async () => {
    userUpsertArgs = [];
    sessionCreateArgs = undefined;
    sessionCreateResult = undefined;
    session = null;
    membership = null;
    memberCount = 0;
    memberCreateCalls = 0;

    const prisma = {
      user: {
        upsert: (args: UserUpsertArgs) => {
          userUpsertArgs.push(args);
          return Promise.resolve({ id: 'user-1' });
        },
      },
      gameSession: {
        create: (args: SessionCreateArgs) => {
          sessionCreateArgs = args;
          return Promise.resolve(sessionCreateResult);
        },
        findUnique: () => Promise.resolve(session),
        findFirst: () => Promise.resolve(session),
      },
      sessionMember: {
        findUnique: () => Promise.resolve(membership),
        count: () => Promise.resolve(memberCount),
        create: () => {
          memberCreateCalls += 1;
          return Promise.resolve({});
        },
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [GameService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(GameService);
  });

  it('registers a player with an idempotent upsert keyed by Telegram ID', async () => {
    await service.registerPlayer(player);
    await service.registerPlayer(player);

    expect(userUpsertArgs).toEqual([
      {
        where: { telegramId: player.id },
        create: {
          telegramId: player.id,
          username: player.username,
          displayName: player.displayName,
        },
        update: {
          username: player.username,
          displayName: player.displayName,
        },
      },
      {
        where: { telegramId: player.id },
        create: {
          telegramId: player.id,
          username: player.username,
          displayName: player.displayName,
        },
        update: {
          username: player.username,
          displayName: player.displayName,
        },
      },
    ]);
  });

  it('creates a group-bound session with its admin and civilization', async () => {
    const created = { id: 'session-1', maxPlayers: MAX_SESSION_PLAYERS };
    sessionCreateResult = created;

    await expect(
      service.createSession(player, '-100123', 'Solar expedition'),
    ).resolves.toBe(created);

    expect(sessionCreateArgs?.data).toMatchObject({
      title: 'Solar expedition',
      maxPlayers: 8,
      createdById: 'user-1',
      telegramChatId: '-100123',
      members: { create: { userId: 'user-1', role: 'admin' } },
      civilization: { create: {} },
    });
    expect(sessionCreateArgs?.include).toEqual({
      members: true,
      civilization: true,
    });
  });

  it('joins a session by code and returns its updated member count', async () => {
    session = {
      id: 'session-1',
      code: 'AB12CD34',
      status: 'waiting',
      maxPlayers: 8,
    };
    memberCount = 1;

    await expect(
      service.joinSession(player, undefined, 'ab12cd34'),
    ).resolves.toEqual({ session, memberCount: 2 });
    expect(memberCreateCalls).toBe(1);
  });

  it('rejects joining when the session is full', async () => {
    session = {
      id: 'session-1',
      code: 'AB12CD34',
      status: 'waiting',
      maxPlayers: 2,
    };
    memberCount = 2;

    await expect(
      service.joinSession(player, undefined, 'AB12CD34'),
    ).rejects.toBeInstanceOf(GameRuleError);
    expect(memberCreateCalls).toBe(0);
  });
});
