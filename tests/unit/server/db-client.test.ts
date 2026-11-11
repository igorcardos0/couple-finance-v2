import type { Pool } from 'pg';
import { afterEach, expect, test } from 'vitest';
import { closeDb, getDb } from '@/server/db/client';

afterEach(async () => {
  await closeDb();
});

// Sem listener de 'error', um erro num cliente ocioso (ex.: Postgres reiniciando) derruba o
// processo inteiro em vez de o /api/health responder 503.
test('o pool tem tratador de erro e timeout de conexão', () => {
  process.env.DATABASE_URL = 'postgres://u:p@127.0.0.1:1/d';
  const pool = (getDb() as unknown as { $client: Pool }).$client;
  expect(pool.listenerCount('error')).toBeGreaterThan(0);
  expect(pool.options.connectionTimeoutMillis).toBeGreaterThan(0);
});
