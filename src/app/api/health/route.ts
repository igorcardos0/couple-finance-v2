import { connection } from 'next/server';
import { getDb } from '@/server/db/client';
import { checkDatabase } from '@/server/db/health';

/** Saúde do app para monitoramento. Não expõe detalhes de erro. */
export async function GET() {
  // Sempre em tempo de requisição (com Cache Components, no lugar de dynamic = 'force-dynamic').
  await connection();

  let ok = false;
  try {
    ok = (await checkDatabase(getDb())).ok;
  } catch {
    // getDb() lança se a configuração do banco estiver ausente ou inválida
    ok = false;
  }

  return Response.json(ok ? { status: 'ok', db: 'ok' } : { status: 'degraded', db: 'error' }, {
    status: ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
