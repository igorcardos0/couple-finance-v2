import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type DbHealth = { ok: true; serverVersion: string } | { ok: false };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Verifica se o banco responde. Nunca lança: qualquer falha vira `{ ok: false }`. */
export async function checkDatabase(
  db: Pick<NodePgDatabase, 'execute'>,
  timeoutMs = 5000,
): Promise<DbHealth> {
  try {
    const result = await withTimeout(
      db.execute<{ server_version: string }>(sql`show server_version`),
      timeoutMs,
    );
    const serverVersion = result.rows[0]?.server_version;
    return serverVersion ? { ok: true, serverVersion } : { ok: false };
  } catch {
    return { ok: false };
  }
}
