import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getEnv } from '@/server/env';

// Guardado no globalThis para o hot reload do `next dev` não abrir um pool novo a cada edição.
const globalForDb = globalThis as unknown as { couplePool?: Pool; coupleDb?: NodePgDatabase };

/** Conexão compartilhada com o Postgres (sem schema: só o query builder no estilo SQL). */
export function getDb(): NodePgDatabase {
  if (!globalForDb.coupleDb) {
    globalForDb.couplePool = new Pool({ connectionString: getEnv().DATABASE_URL, max: 10 });
    globalForDb.coupleDb = drizzle(globalForDb.couplePool);
  }
  return globalForDb.coupleDb;
}

export async function closeDb(): Promise<void> {
  await globalForDb.couplePool?.end();
  globalForDb.couplePool = undefined;
  globalForDb.coupleDb = undefined;
}
