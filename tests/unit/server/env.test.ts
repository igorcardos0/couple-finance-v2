import { expect, test } from 'vitest';
import { parseEnv } from '@/server/env';

test('exige DATABASE_URL de Postgres', () => {
  expect(() => parseEnv({})).toThrow(/Variáveis de ambiente inválidas:.*DATABASE_URL/s);
  expect(() => parseEnv({ DATABASE_URL: 'mysql://u:p@h/d' })).toThrow(/DATABASE_URL/);
});

test('aplica padrões', () => {
  const env = parseEnv({ DATABASE_URL: 'postgresql://u:p@localhost:5432/d' });
  expect(env.LOG_LEVEL).toBe('info');
  expect(env.NODE_ENV).toBe('development');
});

test('aceita postgres:// e rejeita LOG_LEVEL desconhecido', () => {
  expect(parseEnv({ DATABASE_URL: 'postgres://u:p@h:5432/d' }).DATABASE_URL).toBe(
    'postgres://u:p@h:5432/d',
  );
  expect(() => parseEnv({ DATABASE_URL: 'postgres://u:p@h/d', LOG_LEVEL: 'verbose' })).toThrow(
    /LOG_LEVEL/,
  );
});

test('valor vazio (como no .env.example) conta como ausente', () => {
  expect(parseEnv({ DATABASE_URL: 'postgres://u:p@h/d', LOG_LEVEL: '' }).LOG_LEVEL).toBe('info');
  expect(() => parseEnv({ DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
});

test('a mensagem de erro não vaza o valor da variável', () => {
  try {
    parseEnv({ DATABASE_URL: 'mysql://usuario:SENHA_SECRETA@h/d' });
    expect.unreachable();
  } catch (e) {
    expect(String(e)).not.toContain('SENHA_SECRETA');
  }
});
