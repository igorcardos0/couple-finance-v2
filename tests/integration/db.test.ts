import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { checkDatabase } from '@/server/db/health';
import { runMigrations } from '@/server/db/migrate';

let container: StartedPostgreSqlContainer;
let pool: Pool;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18').start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
});

afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

test('migrações aplicam as extensões e são idempotentes', async () => {
  await runMigrations(container.getConnectionUri());
  await runMigrations(container.getConnectionUri());
  const { rows } = await pool.query<{ extname: string }>('select extname from pg_extension');
  expect(rows.map((r) => r.extname)).toEqual(
    expect.arrayContaining(['citext', 'pg_trgm', 'unaccent']),
  );
});

test('uuidv7() nativo do Postgres 18', async () => {
  const { rows } = await pool.query<{ id: string }>('select uuidv7()::text as id');
  expect(rows[0]!.id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

test('checkDatabase informa a versão', async () => {
  const health = await checkDatabase(drizzle(pool));
  expect(health).toMatchObject({ ok: true });
  expect(health.ok && health.serverVersion.startsWith('18')).toBe(true);
});

test('checkDatabase devolve ok:false quando o banco não responde', async () => {
  const deadPool = new Pool({
    connectionString: 'postgres://x:y@127.0.0.1:1/z',
    connectionTimeoutMillis: 1000,
  });
  const health = await checkDatabase(drizzle(deadPool));
  await deadPool.end();
  expect(health).toEqual({ ok: false });
});
