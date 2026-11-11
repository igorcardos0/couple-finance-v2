import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getEnv } from '@/server/env';

// Guardado no globalThis para o hot reload do `next dev` não abrir um pool novo a cada edição.
const globalForDb = globalThis as unknown as { couplePool?: Pool; coupleDb?: NodePgDatabase };

/** Conexão compartilhada com o Postgres (sem schema: só o query builder no estilo SQL). */
export function getDb(): NodePgDatabase {
  if (!globalForDb.coupleDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 5_000,
    });
    // Sem este listener, um erro em conexão ociosa (ex.: Postgres reiniciando) derruba o
    // processo. Com ele, o pool descarta a conexão e o /api/health passa a responder 503.
    pool.on('error', (error) => {
      console.error('[db] erro em conexão ociosa do pool:', error.message);
    });
    globalForDb.couplePool = pool;
    globalForDb.coupleDb = drizzle(pool);
  }
  return globalForDb.coupleDb;
}

export async function closeDb(): Promise<void> {
  await globalForDb.couplePool?.end();
  globalForDb.couplePool = undefined;
  globalForDb.coupleDb = undefined;
}
