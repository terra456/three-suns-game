# Three Suns Game

**Three Suns Game** — многопользовательская интеллектуальная игра в формате Telegram-бота. Игроки выступают как одна цивилизация на вымышленной планете в системе с тремя солнцами. Их общая цель — исследовать окружающий мир и обеспечить выживание цивилизации.

Проект находится в разработке.

## Технологии

- TypeScript
- NestJS
- PostgreSQL
- Telegram Bot API
- pnpm

## Требования

- Docker Engine с Docker Compose
- Node.js и pnpm — для запуска и разработки без Docker

## Установка

Клонируйте репозиторий:

```bash
git clone https://github.com/terra456/three-suns-game.git
cd three-suns-game
```

Для запуска приложения без Docker установите зависимости:

```bash
pnpm install
```

## Запуск без Docker

Режим разработки:

```bash
cp .env.example .env
pnpm start:dev
```

Для работы бота задайте `TELEGRAM_BOT_TOKEN` в `.env`. Если `WEBHOOK_URL` пуст,
бот использует long polling. Для webhook укажите публичный HTTPS URL приложения;
Telegram будет отправлять обновления на путь `/telegram/webhook`. В webhook-режиме
приложение генерирует секретный токен при запуске и проверяет его в заголовке
Telegram. Для локального запуска webhook не требуется.

Production-сборка:

```bash
pnpm build
pnpm start:prod
```

## Локальная разработка с Docker

Скопируйте файл переменных окружения. Он нужен для Prisma-команд, запускаемых на хосте:

```bash
cp .env.example .env
```

Соберите и запустите приложение вместе с PostgreSQL:

```bash
docker compose up --build
```

Приложение доступно по адресу <http://localhost:3000>, PostgreSQL — на `localhost:5432`. При старте контейнера приложения автоматически применяются существующие миграции (`prisma migrate deploy`). Данные PostgreSQL сохраняются в Docker volume `postgres_data` между перезапусками.

Чтобы запустить контейнеры в фоне:

```bash
docker compose up --build -d
```

Посмотреть логи и остановить контейнеры:

```bash
docker compose logs -f
docker compose down
```

`docker compose down` сохраняет данные базы. Чтобы удалить базу и все её данные, используйте `docker compose down -v`.

### Работа с Prisma

Для разработки схемы и создания новой миграции запустите PostgreSQL, затем выполните на хосте:

```bash
docker compose up -d postgres
pnpm prisma:migrate
pnpm prisma:generate
```

`prisma:migrate` создаёт и применяет миграцию к локальной базе. После изменения схемы пересоберите приложение, чтобы контейнер применил миграции:

```bash
docker compose up --build -d
```

Открыть Prisma Studio:

```bash
pnpm prisma:studio
```

## Тестирование

```bash
pnpm test
```

## Telegram-команды

- `/start`, `/help`, `/rules` — запуск, справка и краткие правила.
- `/newgame [название]` — создать сессию в групповом чате (по умолчанию «Игра Three Suns»); создатель становится администратором, лимит — 8 игроков.
- `/join` — вступить в игру текущей группы; в личных сообщениях укажите код: `/join <код>`.
- `/status [код]` — статус игры текущей группы, членства пользователя или сессии по коду.
- `/task`, `/submit`, `/archive`, `/hypothesis`, `/predict` — пока заглушки.

Игровые обсуждения ведутся в группе, к которой привязана сессия; в личных
сообщениях можно регистрироваться и подключаться к игре по коду.

## Документация

Описание игровых механик, требований и архитектурных решений находится в отдельных документах проекта.
