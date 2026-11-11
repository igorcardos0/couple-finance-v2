# Convenções do projeto (leia antes de codar)

Guia curto para quem implementa uma fase, humano ou agente. A especificação completa está em `docs/especificacao-v1.md`; o andamento, em `docs/progresso.md`.

## Idioma e nomes
- **Interface 100% em português do Brasil.** Código, tabelas, colunas e nomes de funções em inglês. URLs em português (`/transacoes`, `/mais/contas`).
- **Commits** em português, pequenos, no imperativo descritivo (`feat: …`, `fix: …`, `test: …`, `chore: …`, `docs: …`), sempre terminando com a linha:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Stack e pegadinhas conhecidas
- **Next.js 16.4.6, React 19.3, Turbopack.** Este Next difere do que você conhece: antes de escrever código de Next, **leia o guia relevante em `node_modules/next/dist/docs/`** (veja `AGENTS.md`).
- **`cacheComponents: true`** está ligado:
  - dados são dinâmicos por padrão;
  - rotas e páginas que leem dados em tempo de requisição usam `await connection()` (de `next/server`) ou `cookies()`/`headers()`;
  - **não use** `export const dynamic = 'force-dynamic'`, que é incompatível.
- **`error.tsx`** recebe `retry()` (preferido a `reset()`).
- **`middleware.ts` virou `proxy.ts`** no Next 16.
- **typecheck:** `pnpm typecheck` roda `next typegen` antes do `tsc`, porque tipos globais como `LayoutProps` são gerados.
- **pnpm 12:** scripts de instalação ficam bloqueados por padrão. Para liberar uma dependência nativa, acrescente-a em `allowBuilds` no `pnpm-workspace.yaml`, de propósito e só se for necessário.
- **shadcn/ui 4.23** (base Radix, preset `nova`, fonte Geist):
  - adicione componentes com `pnpm dlx shadcn@latest add <nome> -y`;
  - o utilitário `cn` vem do pacote oficial `cn` (`@/lib/utils`).

## Estrutura
- **`src/app/`:** rotas. As telas logadas ficam no grupo `(app)`; as de autenticação, em `(auth)`.
- **`src/features/<módulo>/`:** domínio por módulo (regras, ações, componentes do módulo).
- **`src/server/`:**
  - `db/`: client, schema e queries;
  - `env.ts`: variáveis validadas (estenda o schema Zod);
  - `dal.ts`: autorização (a partir da Fase 1);
  - `action.ts`: wrapper das Server Actions;
  - `jobs/`: worker pg-boss (a partir da Fase 2).
- **`src/lib/`:** código puro e testável:
  - `money.ts`: centavos, `formatBRL`, `parseBRL`, `splitInstallments`;
  - `dates.ts`: datas civis `YYYY-MM-DD` em São Paulo;
  - `holidays.ts`: use `holidayCalendar()` para qualquer ano; `holidaySet()` só para anos fixos;
  - `business-days.ts`.
- **`src/components/ui`** (shadcn) e **`src/components/app`** (componentes compartilhados do app).
- **`scripts/`:** CLIs (anonimização, seeds, manutenção), rodadas com `tsx`.
- **`tests/unit`** (Vitest, em **TZ=UTC**), **`tests/integration`** (Postgres 18 real via Testcontainers) e **`tests/e2e`** (Playwright, sempre contra o build de produção).

## Banco de dados
- **Drizzle 0.45**, só o query builder no estilo SQL. Nada de `db.query.*`: a API relacional v1 sai no Drizzle 1.0.
- **Schema** em `src/server/db/schema/*.ts`, reexportado em `schema/index.ts`.
- **Migrações:** altere o schema e rode `pnpm db:generate`. Revise o SQL gerado. **Nunca edite uma migração já commitada**; crie outra.
- **Chaves:** `uuid` com padrão `uuidv7()` do Postgres 18.
- **Dinheiro:** `bigint({ mode: 'number' })` em centavos, coluna `*_cents`.
- **Datas:** datas civis em `date({ mode: 'string' })`; instantes em `timestamptz`.
- **Isolamento:**
  - toda tabela de domínio tem `workspace_id`;
  - o `workspace_id` **vem sempre da sessão**, nunca do cliente;
  - toda Server Action ou Route Handler passa pelo DAL (sessão válida + senha trocada + membro do workspace + Zod).

## Interface
- Celular primeiro, com teste em 375 px e 1280 px, temas claro e escuro.
- **Cores com significado**, sempre com sinal e ícone, nunca só a cor: `text-income`, `text-expense`, `text-pending`, `text-transfer`; categorias `bg-cat-1` … `bg-cat-12`.
- Áreas de toque ≥ 44 px.
- Estados vazio, carregando (esqueleto) e erro em toda tela.
- O axe não pode acusar violações.
- **Valores:** sempre em centavos no código; exibição com `formatBRL`; números com `tabular-nums`.

## Testes e qualidade (TDD)
- O teste vem primeiro e precisa falhar antes da implementação.
- **Antes de dar uma fase por pronta:** `pnpm verify` (lint + typecheck + unitários + build), `pnpm test:integration` e `pnpm test:e2e`, todos verdes.
- **Depois:** `git push` e `gh run watch --exit-status` até o CI ficar verde.

## Segurança e limites
- **Segredos:** nenhum segredo ou credencial em código, docs ou commits. As credenciais do seed vêm só de variáveis de ambiente.
- **Repositório:** o remoto é `origin` = `igorcardos0/couple-finance-v2`. **Nunca** dê push no repositório `couple-finance` (é outro projeto).
- **Serviços pagos:** não contratar nem chamar serviços pagos externos (API do Claude, e-mail, Open Finance, armazenamento). Implemente com interface e um *fake* nos testes, e deixe a ligação real atrás de variável de ambiente opcional.
- **Deploy:** não fazer deploy (não há VPS nem domínio definidos ainda). Os artefatos de produção são validados localmente.

## Ao terminar uma fase
Atualize `docs/progresso.md`:
- status da fase;
- decisões tomadas, com o custo se estiverem erradas;
- pendências que dependem do usuário.
