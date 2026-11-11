# couple-finance

Gestão financeira do casal (PWA). Especificação em [`docs/especificacao-v1.md`](docs/especificacao-v1.md).

## Pré-requisitos

- Node 24 (há um `.nvmrc`) e pnpm 12
- Docker Desktop (para o Postgres local e os testes de integração)

## Como rodar

```bash
pnpm install
cp .env.example .env.local   # e preencha DATABASE_URL (o valor de dev está no comentário)
pnpm db:up                   # Postgres 18 local (Docker)
pnpm db:migrate
pnpm dev                     # http://localhost:3000 — saúde em /api/health
```

## Scripts

| Script                                 | O que faz                                                    |
| -------------------------------------- | ------------------------------------------------------------ |
| `pnpm dev`                             | servidor de desenvolvimento                                  |
| `pnpm build` / `pnpm start`            | build de produção e servidor                                 |
| `pnpm lint` / `pnpm format`            | ESLint / Prettier                                            |
| `pnpm typecheck`                       | TypeScript sem emitir arquivos                               |
| `pnpm test:unit`                       | testes unitários (Vitest, em UTC)                            |
| `pnpm test:integration`                | testes com Postgres real (Testcontainers; precisa do Docker) |
| `pnpm test:e2e`                        | testes de ponta a ponta (Playwright)                         |
| `pnpm verify`                          | lint + typecheck + unitários + build                         |
| `pnpm db:up` / `pnpm db:down`          | sobe / derruba o Postgres local                              |
| `pnpm db:generate` / `pnpm db:migrate` | gera / aplica migrações (drizzle-kit)                        |
