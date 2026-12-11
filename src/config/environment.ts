import { z } from 'zod';

const environmentSchema = z.object({
  DATABASE_URL: z
    .url()
    .refine(
      (value) =>
        URL.canParse(value) &&
        ['postgres:', 'postgresql:'].includes(new URL(value).protocol),
      { message: 'must be a PostgreSQL connection URL' },
    ),
  TELEGRAM_BOT_TOKEN: z.string().trim().min(1),
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  WEBHOOK_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .url()
      .refine((value) => new URL(value).protocol === 'https:', {
        message: 'must use HTTPS',
      })
      .optional(),
  ),
  PORT: z.coerce.number().int().positive().default(3000),
});

export type Environment = z.infer<typeof environmentSchema>;

export function validateEnvironment(
  config: Record<string, unknown>,
): Environment {
  const result = environmentSchema.safeParse(config);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  return result.data;
}
