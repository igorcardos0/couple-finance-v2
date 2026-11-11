import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string({ error: 'obrigatória' })
    .regex(/^postgres(ql)?:\/\/.+/, 'deve ser uma URL postgres:// ou postgresql://'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Env = z.infer<typeof schema>;

/**
 * Valida as variáveis de ambiente. Valores vazios contam como ausentes.
 * A mensagem de erro cita as chaves com problema, nunca os valores (podem conter senhas).
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const present = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = schema.safeParse(present);
  if (!result.success) {
    const lines = result.error.issues.map((issue) => `- ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Variáveis de ambiente inválidas:\n${lines.join('\n')}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Lido sob demanda (nunca no carregamento do módulo), para o `next build` não exigir banco. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
