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

## Como preparar arquivos de exemplo (extratos e faturas)

Os importadores são testados com arquivos reais **anonimizados**. Os originais nunca entram no repositório.

1. Coloque os arquivos exportados dos bancos em `amostras-reais/` (pasta ignorada pelo git).
2. Rode, para cada arquivo, com os nomes completos de vocês dois:

   ```bash
   pnpm anonymize amostras-reais/nubank-extrato.ofx --names "Nome Completo 1,Nome Completo 2"
   ```

   - Gera `nubank-extrato.anon.ofx` ao lado do original, na mesma codificação.
   - PDF vira `<arquivo>.pdf-text.anon.json` (o texto com posições). Se o PDF tiver senha, o script pergunta.
   - Troca nomes (por `PESSOA 1`, `PESSOA 2`), contrapartes de PIX (`TERCEIRO n`), CPF, conta, agência, FITID, cartão, e-mail e telefone. Mantém datas, valores, CNPJs e a estrutura.

3. **Abra o arquivo gerado e confira** antes de enviar: o script avisa (código de saída 1) se sobrar algo com cara de CPF, e-mail ou telefone, mas nome de terceiro fora de um PIX pode passar.
4. Para só verificar um arquivo: `pnpm anonymize <arquivo> --check`.

**Limitações conhecidas:** endereços (rua e número) e nomes de terceiros fora de PIX/TED/transferência não são detectados automaticamente. Confira esses trechos à mão antes de enviar.
