import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// O drizzle-kit não lê o .env.local do Next; carregamos aqui quando existir.
if (existsSync('.env.local')) process.loadEnvFile('.env.local');

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema/index.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
  strict: true,
  verbose: true,
});
