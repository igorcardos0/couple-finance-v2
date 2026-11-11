# Fase 0 — Fundação: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** criar o esqueleto do couple-finance. Ele deve subir com `pnpm dev`, ter a casca de navegação com tema claro e escuro, banco local com Drizzle, as bibliotecas de dinheiro e datas testadas, o script de anonimização de extratos e o CI verde no GitHub.

**Arquitetura:**
- Um app Next.js 16 (App Router), com as telas dentro do grupo de rotas `(app)` e uma casca que troca a navegação inferior (celular) pela lateral (desktop).
- Regras puras ficam em `src/lib/` e são testadas com Vitest. Acesso a banco e variáveis de ambiente ficam em `src/server/`, só no servidor.
- O script de anonimização é uma CLI separada em `scripts/`, que roda na máquina de vocês e não faz parte do app.

**Stack:**
- Next.js 16.4.6, React 19.2, TypeScript estrito;
- Tailwind CSS v4, shadcn/ui, next-themes, lucide-react;
- Drizzle ORM 0.45.x, drizzle-kit, `pg`, PostgreSQL 18 (Docker), Zod 4;
- Vitest, fast-check, Testcontainers, Playwright, @axe-core/playwright, culori;
- tsx, iconv-lite, unpdf (e pdf-lib só nos testes);
- pnpm 12, Node 24.

**Especificação:** `docs/especificacao-v1.md`. Esta fase implementa a 10.2 "Fase 0", com base nas seções 4.1, 5.1, 6.12, 7.2, 7.3, 9.6 e 11.2.

## Restrições globais

- Node **24** LTS; gerenciador **pnpm**; **Next.js 16.4** (App Router, Turbopack); **TypeScript estrito**.
- PostgreSQL **18** (imagem `postgres:18`, volume montado em `/var/lib/postgresql`); extensões `citext`, `pg_trgm` e `unaccent`.
- **Drizzle ORM 0.45.x** + drizzle-kit, usando **só o query builder no estilo SQL** (nada da API relacional v1, que sai no 1.0).
- Dinheiro é **inteiro em centavos** (`bigint` no banco, `number` inteiro no TS). **Nunca float** para valor monetário. Exibição `R$ 1.234,56`.
- Datas civis são `YYYY-MM-DD` no fuso `America/Sao_Paulo`; meses são `YYYY-MM-01`.
- Interface **100% em português do Brasil**; código, tabelas e colunas em inglês; URLs em português.
- Navegação inferior: **Início, Transações, A classificar, Planejamento, Mais** → `/`, `/transacoes`, `/a-classificar`, `/planejamento`, `/mais`.
- Contraste de texto **≥ 4,5:1** nos dois temas; áreas de toque **≥ 44 × 44 px**; cor nunca é o único sinal.
- Segredos **fora do repositório**: `.env.example` vai versionado **sem valores**; gitleaks roda no CI; nenhuma credencial em código ou docs.
- **Arquivos bancários reais nunca entram no repositório**; só versões anonimizadas.
- Commits locais a cada tarefa. **Criar o repositório no GitHub e fazer push exige autorização explícita do usuário** (Tarefa 8).

## Foco de revisão

Situações que a especificação implica, mas que nenhum teste "natural" cobriria. Cada uma tem um teste na tarefa dona do código.

1. **Valores em formatos variados.** Entradas como "R$ 1.234,56", "−45,90" (sinal Unicode), espaço não separável e "1.234.567,89" são aceitas. Entradas ambíguas, como "1,234.56" e "12,345", são **rejeitadas** com erro, nunca convertidas por palpite. → Tarefa 2.
2. **Perto da meia-noite.** Às 23:30 em São Paulo, o servidor (em UTC) já está no dia seguinte, mas "hoje" tem que ser o dia de São Paulo. Os testes rodam com `TZ=UTC` para expor qualquer uso de hora local. → Tarefas 1 e 3.
3. **Mês que começa em feriado ou fim de semana** (1º de maio numa sexta, 1º de janeiro), com o sábado contando ou não como dia útil. → Tarefa 3.
4. **Arquivo real com CRLF, Windows-1252 e nome dentro de campo CSV entre aspas.** O anonimizador preserva estrutura e codificação e não deixa nome nem CPF escapar. → Tarefa 7.
5. **No celular, a barra inferior não cobre o fim do conteúdo**, inclusive com a área segura do iPhone. → Tarefa 5.

---

### Tarefa 1: Esqueleto do projeto e ferramentas

**Arquivos:**
- Criar com o create-next-app: `package.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `.gitignore`, `public/`
- Criar: `.gitattributes`, `.editorconfig`, `.nvmrc`, `.prettierrc.json`, `.prettierignore`, `vitest.config.ts`, `.env.example`, `README.md`, `tests/unit/test-env.test.ts`

**Interfaces:**
- Produz os scripts do `package.json` que todas as tarefas usam:
  - `dev`, `build`, `start`;
  - `lint` (`eslint .`), `format`, `format:check`;
  - `typecheck` (`tsc --noEmit`);
  - `test:unit` (`vitest run --project unit`), `test:integration` (`vitest run --project integration`), `test:e2e` (`playwright test`);
  - `verify` (lint + typecheck + test:unit + build).
- Configuração do Vitest:
  - `test.env.TZ = 'UTC'`;
  - projeto `unit`: `tests/unit/**/*.test.ts`, ambiente node;
  - projeto `integration`: `tests/integration/**/*.test.ts`, timeouts de 120 s;
  - alias `@/*` → `src/*` via `vite-tsconfig-paths`.

- [ ] **Passo 1: Inicializar o git**

Na pasta `couple-finance` (já contém `docs/`), rode `git init`. Crie o `.gitattributes` com `* text=auto eol=lf` e `*.ofx binary`, para fixtures de banco não terem os finais de linha convertidos.

- [ ] **Passo 2: Gerar o app**

Rode: `pnpm create next-app@16.4.6 . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --yes`
- Se o CLI recusar a pasta por causa de `docs/`, gere numa pasta temporária e mova os arquivos.
- Quando o pnpm pedir para aprovar builds nativos (sharp, @tailwindcss/oxide, unrs-resolver), aprove com `pnpm approve-builds`.

Esperado: `pnpm install` termina sem erro.

- [ ] **Passo 3: Ajustar TypeScript, engines e formatação**

- `tsconfig.json`: manter `strict: true` e adicionar `noUncheckedIndexedAccess: true` e `noImplicitOverride: true`.
- `package.json`: `"engines": { "node": ">=24 <25" }` e `"packageManager": "pnpm@12.11.2"`.
- `.nvmrc` com `24`.
- Prettier com `prettier-plugin-tailwindcss`, e `eslint-config-prettier` no fim do `eslint.config.mjs`.

- [ ] **Passo 4: Escrever o teste que trava o fuso dos testes**

```ts
// tests/unit/test-env.test.ts
import { expect, test } from 'vitest';

test('testes rodam em UTC para expor uso de hora local', () => {
  expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(0);
});
```

- [ ] **Passo 5: Rodar e ver falhar**

Rode: `pnpm test:unit`
Esperado: FAIL (o Vitest ainda não está configurado).

- [ ] **Passo 6: Configurar o Vitest e os scripts** (valores da seção Interfaces)

- [ ] **Passo 7: Verificar**

Rode: `pnpm verify`. Esperado: termina com código 0.
Rode: `pnpm dev`, e em outro terminal `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000`. Esperado: `200`.

- [ ] **Passo 8: `.env.example` e README**

- `.env.example`: só as chaves, vazias, com comentário (`DATABASE_URL=`, `LOG_LEVEL=`).
- `README.md`: pré-requisitos (Node 24, pnpm, Docker Desktop), como rodar e os scripts.

- [ ] **Passo 9: Commit**

```bash
git add -A
git commit -m "chore: esqueleto Next.js 16 com TypeScript estrito, lint, Vitest"
```

---

### Tarefa 2: Dinheiro (`src/lib/money.ts`)

**Arquivos:**
- Criar: `src/lib/money.ts`
- Teste: `tests/unit/lib/money.test.ts`

**Interfaces:**
- Consome: nada.
- Produz:
  - `type Cents = number` (inteiro seguro);
  - `class MoneyParseError extends Error`;
  - `assertCents(value: number): asserts value is Cents` (lança `RangeError` se não for inteiro seguro);
  - `formatBRL(cents: Cents, options?: { signDisplay?: 'auto' | 'always' | 'never' | 'exceptZero' }): string`;
  - `parseBRL(input: string): Cents`;
  - `splitInstallments(totalCents: Cents, count: number): Cents[]`.

- [ ] **Passo 1: Escrever os testes que falham**

```ts
// tests/unit/lib/money.test.ts
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { formatBRL, MoneyParseError, parseBRL, splitInstallments } from '@/lib/money';

const NBSP = ' ';

describe('formatBRL', () => {
  test.each([
    [123456, `R$${NBSP}1.234,56`],
    [-4590, `-R$${NBSP}45,90`],
    [0, `R$${NBSP}0,00`],
    [5, `R$${NBSP}0,05`],
    [123456789, `R$${NBSP}1.234.567,89`],
  ])('%i → %s', (cents, expected) => expect(formatBRL(cents)).toBe(expected));

  test('sinal explícito e sem sinal', () => {
    expect(formatBRL(4590, { signDisplay: 'always' })).toBe(`+R$${NBSP}45,90`);
    expect(formatBRL(-4590, { signDisplay: 'never' })).toBe(`R$${NBSP}45,90`);
  });

  test('rejeita valor não inteiro', () => expect(() => formatBRL(10.5)).toThrow(RangeError));
});

describe('parseBRL', () => {
  test.each([
    ['R$ 1.234,56', 123456],
    ['1234,56', 123456],
    ['-45,90', -4590],
    ['−45,90', -4590], // U+2212
    ['R$ -45,90', -4590],
    [`R$${NBSP}45,9`, 4590],
    ['0,05', 5],
    ['1.234.567,89', 123456789],
    ['12', 1200],
    ['  7,00  ', 700],
  ])('%s → %i', (input, cents) => expect(parseBRL(input)).toBe(cents));

  test.each(['', 'abc', '12,345', '1.23,45', '12,3,4', '1,234.56', '--5,00', 'R$'])(
    'rejeita %j',
    (input) => expect(() => parseBRL(input)).toThrow(MoneyParseError),
  );

  test('ida e volta com formatBRL', () => {
    // fc.integer só aceita 32 bits; para valores grandes, bigInt convertido
    const cents = fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }).map(Number);
    fc.assert(fc.property(cents, (c) => parseBRL(formatBRL(c)) === c));
  });
});

describe('splitInstallments', () => {
  test('o resto em centavos vai para a 1ª parcela', () => {
    expect(splitInstallments(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitInstallments(1000, 7)).toEqual([148, 142, 142, 142, 142, 142, 142]);
  });

  test('nunca perde centavo', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 120 }).chain((n) =>
          fc.tuple(fc.constant(n), fc.integer({ min: n, max: 2_000_000_000 })),
        ),
        ([n, total]) => {
          const parts = splitInstallments(total, n);
          const [first, ...rest] = parts;
          return (
            parts.length === n &&
            parts.reduce((a, b) => a + b, 0) === total &&
            rest.every((p) => p === rest[0] && p >= 1) &&
            first! - rest[0]! >= 0 &&
            first! - rest[0]! < n
          );
        },
      ),
    );
  });

  test.each([
    [1000, 1],
    [1000, 121],
    [1000, 2.5],
    [0, 2],
    [1, 2],
  ])('rejeita total=%i, parcelas=%s', (total, n) =>
    expect(() => splitInstallments(total, n)).toThrow(RangeError),
  );
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Rode: `pnpm test:unit tests/unit/lib/money.test.ts`. Esperado: FAIL (módulo `@/lib/money` não existe).

- [ ] **Passo 3: Implementar `src/lib/money.ts`**

- `formatBRL` e `splitInstallments` validam a entrada com `assertCents`.
- `formatBRL` usa `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay })` sobre `cents / 100`.
- `parseBRL` é **só aritmética de string**, sem float. Gramática aceita:
  - espaços (inclusive NBSP);
  - no máximo um sinal (`-` ou `−`), antes ou depois de `R$`;
  - `R$` opcional;
  - inteiro com grupos de milhar `.` de 3 dígitos, ou dígitos corridos;
  - `,` + 1 ou 2 dígitos, opcional.

  Qualquer outra coisa lança `MoneyParseError` com a mensagem `Valor inválido: "<entrada>"`.
- `splitInstallments` exige `count` inteiro entre 2 e 120 e `totalCents ≥ count`. A base é `Math.floor(total / count)` e o resto vai para a 1ª parcela.

- [ ] **Passo 4: Rodar e ver passar**

Rode: `pnpm test:unit tests/unit/lib/money.test.ts`. Esperado: PASS.

- [ ] **Passo 5: Commit**

```bash
git add src/lib/money.ts tests/unit/lib/money.test.ts package.json pnpm-lock.yaml
git commit -m "feat: formatação, leitura e divisão em parcelas de valores em centavos"
```

---

### Tarefa 3: Datas civis, feriados e dias úteis

**Arquivos:**
- Criar: `src/lib/dates.ts`, `src/lib/holidays.ts`, `src/lib/business-days.ts`
- Teste: `tests/unit/lib/dates.test.ts`, `tests/unit/lib/holidays.test.ts`, `tests/unit/lib/business-days.test.ts`

**Interfaces:**
- Consome: nada.
- Produz, em `dates.ts`:
  - `TIMEZONE = 'America/Sao_Paulo'`;
  - `type CivilDate = string` (`YYYY-MM-DD`);
  - `toCivilDate(instant: Date, timeZone?: string): CivilDate`;
  - `todayCivil(now?: Date): CivilDate`;
  - `isValidCivilDate(value: string): boolean`;
  - `monthOf(date: CivilDate): CivilDate` (devolve `YYYY-MM-01`);
  - `addMonths(date: CivilDate, months: number): CivilDate` (limita ao último dia do mês);
  - `addDays(date: CivilDate, days: number): CivilDate`;
  - `dayOfWeek(date: CivilDate): 0 | 1 | 2 | 3 | 4 | 5 | 6` (0 = domingo).
- Produz, em `holidays.ts`:
  - `easterSunday(year: number): CivilDate`;
  - `nationalHolidays(year: number): CivilDate[]` (ordenados);
  - `bankingHolidays(year: number): CivilDate[]` (ordenados);
  - `holidaySet(years: number[], calendar: 'national' | 'banking', extra?: CivilDate[]): ReadonlySet<CivilDate>`.
- Produz, em `business-days.ts`:
  - `interface BusinessDayOptions { holidays: ReadonlySet<CivilDate>; saturdayIsBusinessDay?: boolean }`;
  - `isBusinessDay(date, opts): boolean`;
  - `nthBusinessDay(anyDayOfMonth: CivilDate, n: number, opts): CivilDate`;
  - `lastBusinessDay(anyDayOfMonth: CivilDate, opts): CivilDate`;
  - `shiftToBusinessDay(date, rule: 'none' | 'next_business_day' | 'previous_business_day', opts): CivilDate`.

**Decisão desta tarefa:** sem dependências. O fuso é resolvido com `Intl.DateTimeFormat('en-CA', { timeZone, … })` e a aritmética de datas civis com `Date.UTC`. O date-fns entra quando a interface precisar formatar datas por extenso (Fase 3).

**Calendários:**
- **Nacional:** 01/01; Sexta-feira Santa (Páscoa − 2); 21/04; 01/05; 07/09; 12/10; 02/11; 15/11; 20/11 (a partir de 2024, Lei 14.759/2023); 25/12. É o que vale para o salário (CLT).
- **Bancário:** o nacional + Carnaval (segunda e terça: Páscoa − 48 e − 47) + Corpus Christi (Páscoa + 60). É o que vale para vencimentos.

- [ ] **Passo 1: Escrever os testes que falham**

```ts
// tests/unit/lib/holidays.test.ts
import { expect, test } from 'vitest';
import { bankingHolidays, easterSunday, holidaySet, nationalHolidays } from '@/lib/holidays';

test('Páscoa', () => {
  expect(easterSunday(2025)).toBe('2025-04-20');
  expect(easterSunday(2026)).toBe('2026-04-05');
  expect(easterSunday(2027)).toBe('2027-03-28');
});

test('feriados nacionais 2026 e 2027', () => {
  expect(nationalHolidays(2026)).toEqual([
    '2026-01-01', '2026-04-03', '2026-04-21', '2026-05-01', '2026-09-07',
    '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
  ]);
  expect(nationalHolidays(2027)).toEqual([
    '2027-01-01', '2027-03-26', '2027-04-21', '2027-05-01', '2027-09-07',
    '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25',
  ]);
});

test('calendário bancário soma Carnaval e Corpus Christi', () => {
  const extra = (y: number) => bankingHolidays(y).filter((d) => !nationalHolidays(y).includes(d));
  expect(extra(2026)).toEqual(['2026-02-16', '2026-02-17', '2026-06-04']);
  expect(extra(2027)).toEqual(['2027-02-08', '2027-02-09', '2027-05-27']);
});

test('feriado municipal extra entra no conjunto', () => {
  const set = holidaySet([2026], 'national', ['2026-01-25']);
  expect(set.has('2026-01-25')).toBe(true);
  expect(set.has('2026-11-20')).toBe(true);
});
```

```ts
// tests/unit/lib/dates.test.ts
import { expect, test } from 'vitest';
import { addDays, addMonths, dayOfWeek, isValidCivilDate, monthOf, toCivilDate, todayCivil } from '@/lib/dates';

test('dia civil de São Paulo, não de UTC', () => {
  expect(toCivilDate(new Date('2026-11-12T02:30:00Z'))).toBe('2026-11-11');
  expect(toCivilDate(new Date('2026-11-12T03:00:00Z'))).toBe('2026-11-12');
  expect(todayCivil(new Date('2026-12-31T23:59:00-03:00'))).toBe('2026-12-31');
});

test('aritmética de datas civis', () => {
  expect(monthOf('2026-11-23')).toBe('2026-11-01');
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
  expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(dayOfWeek('2026-11-20')).toBe(5);
  expect(isValidCivilDate('2026-02-29')).toBe(false);
  expect(isValidCivilDate('2028-02-29')).toBe(true);
  expect(isValidCivilDate('2026-13-01')).toBe(false);
});
```

```ts
// tests/unit/lib/business-days.test.ts
import { expect, test } from 'vitest';
import { lastBusinessDay, nthBusinessDay, shiftToBusinessDay } from '@/lib/business-days';
import { holidaySet } from '@/lib/holidays';

const nat = { holidays: holidaySet([2026, 2027], 'national') };
const bank = { holidays: holidaySet([2026, 2027], 'banking') };
const clt = { ...nat, saturdayIsBusinessDay: true };

test('5º dia útil com e sem sábado', () => {
  expect(nthBusinessDay('2026-05-01', 5, clt)).toBe('2026-05-07'); // 1º/05 é sexta e feriado
  expect(nthBusinessDay('2026-05-01', 5, nat)).toBe('2026-05-08');
  expect(nthBusinessDay('2026-09-01', 5, clt)).toBe('2026-09-05');
  expect(nthBusinessDay('2026-09-01', 5, nat)).toBe('2026-09-08'); // 07/09 é segunda
  expect(nthBusinessDay('2027-01-01', 5, clt)).toBe('2027-01-07');
  expect(nthBusinessDay('2027-01-01', 5, nat)).toBe('2027-01-08');
});

test('último dia útil', () => expect(lastBusinessDay('2026-10-01', bank)).toBe('2026-10-30'));

test('vencimento que cai em feriado ou fim de semana', () => {
  expect(shiftToBusinessDay('2026-02-16', 'next_business_day', bank)).toBe('2026-02-18'); // Carnaval
  expect(shiftToBusinessDay('2026-02-16', 'next_business_day', nat)).toBe('2026-02-16');
  expect(shiftToBusinessDay('2027-03-26', 'next_business_day', nat)).toBe('2027-03-29');
  expect(shiftToBusinessDay('2027-03-26', 'previous_business_day', nat)).toBe('2027-03-25');
  expect(shiftToBusinessDay('2026-11-20', 'next_business_day', nat)).toBe('2026-11-23');
  expect(shiftToBusinessDay('2026-11-21', 'none', nat)).toBe('2026-11-21');
});

test('n inválido', () => {
  expect(() => nthBusinessDay('2026-05-01', 0, nat)).toThrow(RangeError);
  expect(() => nthBusinessDay('2026-02-01', 25, bank)).toThrow(RangeError);
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Rode: `pnpm test:unit tests/unit/lib`. Esperado: FAIL (módulos não existem).

- [ ] **Passo 3: Implementar `dates.ts`, `holidays.ts` e `business-days.ts`** (assinaturas acima)

- A Páscoa usa o algoritmo gregoriano anônimo (Meeus/Jones/Butcher).
- `holidaySet` monta o conjunto dos anos pedidos e acrescenta o `extra`.
- Datas inválidas lançam `RangeError`.

- [ ] **Passo 4: Rodar e ver passar**

Rode: `pnpm test:unit tests/unit/lib`. Esperado: PASS.

- [ ] **Passo 5: Commit**

```bash
git add src/lib/dates.ts src/lib/holidays.ts src/lib/business-days.ts tests/unit/lib
git commit -m "feat: datas civis no fuso de São Paulo, feriados e dias úteis"
```

---

### Tarefa 4: Tema claro e escuro, tokens e contraste

**Arquivos:**
- Criar com o shadcn: `components.json`, `src/lib/utils.ts`, `src/components/ui/button.tsx`
- Criar: `src/components/app/theme-provider.tsx`, `tests/unit/theme/css-vars.ts`, `tests/unit/theme/contrast.test.ts`
- Modificar: `src/app/globals.css`, `src/app/layout.tsx`

**Interfaces:**
- Consome: nada.
- Produz:
  - variáveis CSS em `:root` (claro) e `.dark` (escuro);
  - as variáveis padrão do shadcn (`--background`, `--foreground`, `--card`, `--card-foreground`, `--primary`, `--primary-foreground`, `--muted`, `--muted-foreground`, `--border`, `--ring` etc.);
  - as do app: `--income`, `--expense`, `--pending`, `--transfer`, `--cat-1` … `--cat-12`;
  - utilitários do Tailwind via `@theme inline`: `text-income`, `text-expense`, `text-pending`, `text-transfer`, `bg-cat-1` …;
  - helper de teste `readThemeVars(cssPath: string): { light: Record<string, string>; dark: Record<string, string> }`.

**Decisões:**
- O `layout.tsx` raiz tem `<html lang="pt-BR" suppressHydrationWarning>`.
- Fonte Inter via `next/font/google`, como `--font-sans`; números usam `tabular-nums`.
- `ThemeProvider` do next-themes: `attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`.
- Metadata: `title: { default: 'couple-finance', template: '%s · couple-finance' }`.
- Valores em OKLCH, numa paleta neutra com um acento (padrão da pergunta 11.19). Os tons exatos ficam a critério de quem implementa; **o teste de contraste é o juiz**.

- [ ] **Passo 1: Inicializar o shadcn**

Rode: `pnpm dlx shadcn@latest init`. Escolha a cor base neutral e aceite as variáveis CSS.
Depois: `pnpm dlx shadcn@latest add button`.

- [ ] **Passo 2: Escrever o teste de contraste que falha**

```ts
// tests/unit/theme/contrast.test.ts
import { wcagContrast } from 'culori';
import { describe, expect, test } from 'vitest';
import { readThemeVars } from './css-vars';

const themes = readThemeVars('src/app/globals.css');
const textPairs: [string, string][] = [
  ['--foreground', '--background'],
  ['--card-foreground', '--card'],
  ['--muted-foreground', '--background'],
  ['--muted-foreground', '--card'],
  ['--primary-foreground', '--primary'],
  ...['--income', '--expense', '--pending', '--transfer'].flatMap(
    (t) => [[t, '--background'], [t, '--card']] as [string, string][],
  ),
];

describe.each(['light', 'dark'] as const)('tema %s', (name) => {
  const v = themes[name];
  test.each(textPairs)('%s sobre %s ≥ 4,5:1', (fg, bg) => {
    expect(wcagContrast(v[fg]!, v[bg]!)).toBeGreaterThanOrEqual(4.5);
  });
  test('cores de categoria ≥ 3:1 sobre o card e todas diferentes', () => {
    const cats = Array.from({ length: 12 }, (_, i) => v[`--cat-${i + 1}`]!);
    cats.forEach((c) => expect(wcagContrast(c, v['--card']!)).toBeGreaterThanOrEqual(3));
    expect(new Set(cats).size).toBe(12);
  });
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Rode: `pnpm test:unit tests/unit/theme`. Esperado: FAIL (helper e tokens do app não existem).

- [ ] **Passo 4: Implementar `readThemeVars` e os tokens**

- `readThemeVars` lê o arquivo e extrai as declarações `--nome: valor;` dos blocos `:root { … }` e `.dark { … }`. No escuro, herda do claro o que não for redefinido.
- Adicionar os tokens do app em `globals.css`, plugar o `ThemeProvider` e a fonte no `layout.tsx`.

- [ ] **Passo 5: Rodar e ver passar**

Rode: `pnpm test:unit tests/unit/theme`. Esperado: PASS.

- [ ] **Passo 6: Commit**

```bash
git add -A
git commit -m "feat: tema claro/escuro com tokens semânticos e teste de contraste AA"
```

---

### Tarefa 5: Casca do app e navegação

**Arquivos:**
- Criar:
  - `src/components/app/nav-items.ts`, `bottom-nav.tsx`, `sidebar-nav.tsx`, `app-shell.tsx`, `empty-state.tsx`;
  - `src/app/(app)/layout.tsx`, `src/app/(app)/page.tsx`;
  - `src/app/(app)/transacoes/page.tsx`, `a-classificar/page.tsx`, `planejamento/page.tsx`, `mais/page.tsx`;
  - `src/app/(app)/loading.tsx`, `src/app/(app)/error.tsx`;
  - `playwright.config.ts`, `tests/e2e/navigation.spec.ts`, `tests/e2e/a11y.spec.ts`
- Apagar: `src/app/page.tsx` (página padrão do create-next-app)

**Interfaces:**
- Consome: tokens e `ThemeProvider` (Tarefa 4); `Button` do shadcn.
- Produz:
  - `interface NavItem { href: '/' | '/transacoes' | '/a-classificar' | '/planejamento' | '/mais'; label: string; icon: LucideIcon; badge?: number }`;
  - `NAV_ITEMS: readonly NavItem[]`, nesta ordem e com estes rótulos: Início (`House`), Transações (`ArrowLeftRight`), A classificar (`Inbox`), Planejamento (`ClipboardList`), Mais (`Ellipsis`);
  - `isActive(pathname: string, href: NavItem['href']): boolean`: `/` só casa com `/`; as outras rotas casam com o próprio caminho e com os filhos;
  - `<EmptyState icon?: LucideIcon title: string description?: string action?: ReactNode />`;
  - `<AppShell>{children}</AppShell>`.

**Decisões:**
- Os dois `<nav>` têm `aria-label="Navegação principal"`. O inferior aparece abaixo de `lg` (1024 px) e o lateral a partir de `lg`; o oculto sai da árvore de acessibilidade com `hidden`/`display:none`.
- O link ativo tem `aria-current="page"`. Cada link tem pelo menos 44 × 44 px.
- A casca renderiza um único `<main>`.
- A barra inferior usa `padding-bottom: env(safe-area-inset-bottom)`. O `<main>` no celular tem `padding-bottom` ≥ altura da barra + área segura.
- **Páginas:** cada uma tem `<h1>` com o rótulo do item (Início, Transações…) e `export const metadata = { title: '<rótulo>' }`. O conteúdo é um `EmptyState` com título "Em construção" e descrição "Esta tela chega numa próxima fase."
- **`error.tsx`** (client): título "Algo deu errado", texto "Não consegui carregar esta tela.", botão "Tentar de novo", que chama `reset()`.
- **`loading.tsx`:** esqueleto com 3 blocos.
- **Playwright** só com Chromium e dois projetos:
  - `mobile`: viewport 375 × 812, `isMobile`, `hasTouch` (375 px é a largura mínima da definição de pronto);
  - `desktop`: 1280 × 800.
  - `webServer`: `pnpm dev` localmente e `pnpm start` no CI (com build antes); `reuseExistingServer` fora do CI.

- [ ] **Passo 1: Escrever os testes e2e que falham**

```ts
// tests/e2e/navigation.spec.ts
import { expect, test, type Page } from '@playwright/test';

const LABELS = ['Início', 'Transações', 'A classificar', 'Planejamento', 'Mais'];
const ROUTES = ['/', '/transacoes', '/a-classificar', '/planejamento', '/mais'];
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });

test('html em português', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
});

test('sem erros no console nas 5 telas', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  for (const path of ROUTES) await page.goto(path);
  expect(errors).toEqual([]);
});

test.describe('celular', () => {
  test.skip(({ isMobile }) => !isMobile);

  test('barra inferior com as 5 seções na ordem', async ({ page }) => {
    await page.goto('/');
    await expect(nav(page).getByRole('link')).toHaveText(LABELS);
  });

  test('navega e marca a página atual', async ({ page }) => {
    await page.goto('/');
    await nav(page).getByRole('link', { name: 'Transações' }).click();
    await expect(page).toHaveURL('/transacoes');
    await expect(nav(page).getByRole('link', { name: 'Transações' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transações');
  });

  test('alvos de toque de pelo menos 44 px', async ({ page }) => {
    await page.goto('/');
    for (const link of await nav(page).getByRole('link').all()) {
      const box = (await link.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('a barra não cobre o fim do conteúdo', async ({ page }) => {
    await page.goto('/');
    const navHeight = (await nav(page).boundingBox())!.height;
    const padding = await page.locator('main').evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(padding).toBeGreaterThanOrEqual(navHeight);
  });
});

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile);

  test('navegação lateral visível com as 5 seções', async ({ page }) => {
    await page.goto('/');
    await expect(nav(page)).toHaveCount(1);
    await expect(nav(page).getByRole('link')).toHaveText(LABELS);
  });
});

test('tema segue o sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});
```

```ts
// tests/e2e/a11y.spec.ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const path of ['/', '/transacoes', '/a-classificar', '/planejamento', '/mais']) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`sem violações de acessibilidade em ${path} (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations).toEqual([]);
    });
  }
}
```

- [ ] **Passo 2: Rodar e ver falhar**

Rode: `pnpm exec playwright install chromium`, depois `pnpm test:e2e`. Esperado: FAIL (não há navegação).

- [ ] **Passo 3: Implementar os componentes, o layout `(app)`, as páginas, `loading.tsx` e `error.tsx`** (decisões acima)

- [ ] **Passo 4: Rodar e ver passar**

Rode: `pnpm test:e2e`. Esperado: PASS nos projetos `mobile` e `desktop`.

- [ ] **Passo 5: Commit**

```bash
git add -A
git commit -m "feat: casca do app com navegação inferior e lateral, estados e testes e2e"
```

---

### Tarefa 6: Banco local, Drizzle, variáveis de ambiente e saúde

**Pré-requisito:** Docker Desktop rodando.

**Arquivos:**
- Criar:
  - `docker/compose.dev.yml`, `drizzle.config.ts`, `drizzle/0000_extensions.sql` (+ `drizzle/meta/*` gerados);
  - `src/server/env.ts`, `src/server/db/client.ts`, `src/server/db/schema/index.ts`, `src/server/db/migrate.ts`, `src/server/db/health.ts`;
  - `src/app/api/health/route.ts`;
  - `tests/unit/server/env.test.ts`, `tests/integration/db.test.ts`
- Modificar: `package.json` (scripts `db:up`, `db:down`, `db:generate`, `db:migrate`), `.env.example`, `README.md`

**Interfaces:**
- Consome: nada.
- Produz:
  - `interface Env { NODE_ENV: 'development' | 'test' | 'production'; DATABASE_URL: string; LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' }`;
  - `parseEnv(source: Record<string, string | undefined>): Env`, que lança `Error` com a mensagem começando por `Variáveis de ambiente inválidas:` e cita cada chave com problema;
  - `getEnv(): Env` (memoizado, lido sob demanda; **nunca** no carregamento do módulo, para o `next build` não exigir banco);
  - `getDb(): NodePgDatabase<typeof schema>` e `closeDb(): Promise<void>`;
  - `runMigrations(databaseUrl: string): Promise<void>`;
  - `type DbHealth = { ok: true; serverVersion: string } | { ok: false }` e `checkDatabase(db: Pick<NodePgDatabase, 'execute'>): Promise<DbHealth>` (timeout de 5 s; o tipo mínimo aceita o banco de qualquer schema);
  - `GET /api/health` → 200 `{"status":"ok","db":"ok"}` ou 503 `{"status":"degraded","db":"error"}`, sem detalhes de erro na resposta, com `dynamic = 'force-dynamic'`.

**Decisões:**
- **`compose.dev.yml`:** serviço `db` com `postgres:18`; `POSTGRES_USER=couple`, `POSTGRES_PASSWORD=couple_dev`, `POSTGRES_DB=couple_finance` (credenciais **só de desenvolvimento local**); porta `5432:5432`; volume `pgdata-dev:/var/lib/postgresql`; healthcheck `pg_isready`.
- **`.env.example`:** `DATABASE_URL=` vazio, com o comentário `# dev: postgres://couple:couple_dev@localhost:5432/couple_finance`.
- **Migração `0000_extensions`:** criada com `drizzle-kit generate --custom --name=extensions`, com `CREATE EXTENSION IF NOT EXISTS` para `citext`, `pg_trgm` e `unaccent`.
- **Schema:** `schema/index.ts` exporta um objeto vazio por enquanto (as tabelas começam na Fase 1).

- [ ] **Passo 1: Escrever os testes que falham**

```ts
// tests/unit/server/env.test.ts
import { expect, test } from 'vitest';
import { parseEnv } from '@/server/env';

test('exige DATABASE_URL de Postgres', () => {
  expect(() => parseEnv({})).toThrow(/Variáveis de ambiente inválidas:.*DATABASE_URL/s);
  expect(() => parseEnv({ DATABASE_URL: 'mysql://u:p@h/d' })).toThrow(/DATABASE_URL/);
});

test('aplica padrões', () => {
  const env = parseEnv({ DATABASE_URL: 'postgresql://u:p@localhost:5432/d' });
  expect(env.LOG_LEVEL).toBe('info');
  expect(env.NODE_ENV).toBe('development');
});
```

```ts
// tests/integration/db.test.ts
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
  const { rows } = await pool.query('select extname from pg_extension');
  expect(rows.map((r) => r.extname)).toEqual(expect.arrayContaining(['citext', 'pg_trgm', 'unaccent']));
});

test('uuidv7() nativo do Postgres 18', async () => {
  const { rows } = await pool.query('select uuidv7()::text as id');
  expect(rows[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('checkDatabase informa a versão', async () => {
  const health = await checkDatabase(drizzle(pool));
  expect(health).toMatchObject({ ok: true });
  expect(health.ok && health.serverVersion.startsWith('18')).toBe(true);
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Rode: `pnpm test:unit tests/unit/server`, depois `pnpm test:integration`. Esperado: FAIL (módulos não existem).

- [ ] **Passo 3: Implementar `env.ts`, `client.ts`, `migrate.ts`, `health.ts`, a migração, o compose e a rota `/api/health`** (decisões acima)

- [ ] **Passo 4: Rodar e ver passar**

Rode: `pnpm test:unit tests/unit/server` e `pnpm test:integration`. Esperado: PASS.

- [ ] **Passo 5: Verificar a rota de saúde de ponta a ponta**

Rode: `pnpm db:up`, `pnpm db:migrate` e `pnpm dev`. Depois: `curl -s http://localhost:3000/api/health`. Esperado: `{"status":"ok","db":"ok"}`.
Rode: `pnpm db:down`, e o mesmo `curl` com `-w " %{http_code}"`. Esperado: `{"status":"degraded","db":"error"} 503`.

- [ ] **Passo 6: Commit**

```bash
git add -A
git commit -m "feat: Postgres 18 local, Drizzle, variáveis validadas e /api/health"
```

---

### Tarefa 7: Script de anonimização de extratos e faturas

O script roda **na máquina de vocês**, sobre os arquivos reais, e gera versões seguras para virarem fixtures (especificação 6.12 e 11.2).

**Arquivos:**
- Criar: `scripts/anonymize/core.ts`, `scripts/anonymize/encoding.ts`, `scripts/anonymize/pdf-text.ts`, `scripts/anonymize/cli.ts`
- Teste: `tests/unit/anonymize/core.test.ts`, `tests/unit/anonymize/encoding.test.ts`, `tests/unit/anonymize/pdf-text.test.ts`, `tests/unit/anonymize/cli.test.ts`
- Modificar:
  - `package.json`: script `anonymize` = `tsx scripts/anonymize/cli.ts`;
  - `.gitignore`: acrescentar `/amostras-reais/`, a pasta recomendada para os arquivos originais;
  - `README.md`: seção "Como preparar arquivos de exemplo".

**Interfaces:**
- Consome: nada do app.
- Produz:
  - `interface AnonymizeOptions { names: string[]; seed: string }`;
  - `type ReplacementKind = 'cpf' | 'name' | 'third_party' | 'account' | 'branch' | 'fitid' | 'email' | 'phone' | 'card_number'`;
  - `anonymizeText(input: string, format: 'ofx' | 'csv' | 'txt', opts: AnonymizeOptions): { output: string; counts: Record<ReplacementKind, number> }`;
  - `findSuspects(text: string): string[]`;
  - `decodeBytes(bytes: Uint8Array): { text: string; encoding: 'utf-8' | 'utf-8-bom' | 'windows-1252' }` e `encodeText(text: string, encoding): Uint8Array`, via iconv-lite;
  - `interface PdfTextItem { page: number; x: number; y: number; str: string }` e `extractPdfTextItems(bytes: Uint8Array, password?: string): Promise<PdfTextItem[]>`, via unpdf;
  - `main(argv: string[], io?: CliIO): Promise<number>`, que devolve o código de saída, com `interface CliIO { readFile(path: string): Promise<Uint8Array>; writeFile(path: string, data: Uint8Array): Promise<void>; prompt(question: string): Promise<string>; stdout(line: string): void }`. O padrão usa `node:fs/promises` e `node:readline`.

**Regras de substituição (exatas):**

| O quê | Como fica |
|---|---|
| CPF formatado (`000.000.000-00`), mascarado (`•••.456.789-••`, `***.456.789-**`) ou 11 dígitos corridos com dígitos verificadores válidos | todos os dígitos viram `0`, mantendo o formato |
| Nomes de `--names` (sem diferenciar maiúsculas e acentos; nome completo primeiro, depois cada palavra com ≥ 3 letras) | `PESSOA 1`, `PESSOA 2`… na ordem dada |
| Contraparte de PIX/transferência que pareça nome de pessoa (2 a 6 palavras após "Pix"/"Transferência enviada/recebida", até o próximo ` - `) | `TERCEIRO 1`, `TERCEIRO 2`… (o mesmo nome recebe sempre o mesmo número) |
| `<ACCTID>` / `<BRANCHID>` | zeros com o mesmo comprimento |
| `<FITID>` | 16 primeiros hex de SHA-256(`seed:valor`), consistente |
| E-mail | `pessoa@example.com` |
| Telefone `(00) 90000-0000` | `(00) 00000-0000` |
| Número de cartão com 13 a 19 dígitos | zeros, menos os 4 últimos |
| **Mantém:** datas, valores, CNPJs, códigos de banco (`BANKID`, `ORG`, `FID`), finais de cartão, finais de linha (CRLF/LF), codificação | |

**Ordem de aplicação** (a ordem muda o resultado):
1. Tags do OFX.
2. **Nomes de `--names`.** Primeiro o nome completo. Depois, cada sequência máxima de palavras da mesma pessoa, aceitando iniciais de uma letra no meio, vira um único `PESSOA i`: "AGATHA S OLIVEIRA" → `PESSOA 1`.
3. **Contrapartes de PIX.** Trechos que já começam com `PESSOA ` são pulados. Assim, um PIX entre vocês continua reconhecível como tal nos testes de transferência.
4. CPF, cartão, e-mail e telefone.

**CLI:**
- Uso: `pnpm anonymize <arquivo> [--names "Nome Completo 1,Nome Completo 2"] [--out <arquivo>] [--check]`.
- **Saída:** `<arquivo>.anon.<ext>`. Para PDF, `<arquivo>.pdf-text.anon.json`, com os itens de texto anonimizados (os testes dos parsers de PDF usarão esse JSON).
- Se o PDF tiver senha, a CLI **pergunta** (nunca por argumento, para não ficar no histórico do terminal).
- No fim, imprime as contagens por tipo e roda `findSuspects` na saída.
- **Códigos de saída:** 0 = ok; 1 = sobrou suspeito (lista os suspeitos); 2 = uso errado.
- `--check` só verifica o arquivo indicado.

- [ ] **Passo 1: Escrever os testes que falham**

```ts
// tests/unit/anonymize/core.test.ts (trechos essenciais)
const OFX = [
  'OFXHEADER:100', 'CHARSET:1252', '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>',
  '<BANKACCTFROM><BANKID>0260<BRANCHID>0001<ACCTID>123456789</BANKACCTFROM>',
  '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103000000[-3:BRT]<TRNAMT>-45.90<FITID>ABC123',
  '<MEMO>Transferência enviada pelo Pix - JOAO PEREIRA DA SILVA - 123.456.789-09 - BCO X</STMTTRN>',
  '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104000000[-3:BRT]<TRNAMT>-12.90<FITID>ABC124',
  '<MEMO>AGATHA S OLIVEIRA</STMTTRN>',
].join('\r\n');
const opts = { names: ['Agatha Silva Oliveira'], seed: 'teste' };

test('remove dados pessoais e mantém estrutura e valores', () => {
  const { output, counts } = anonymizeText(OFX, 'ofx', opts);
  for (const s of ['123456789', '123.456.789-09', 'JOAO PEREIRA', 'AGATHA', 'OLIVEIRA'])
    expect(output).not.toContain(s);
  expect(output).toContain('<TRNAMT>-45.90');
  expect(output).toContain('<DTPOSTED>20261103000000[-3:BRT]');
  expect(output).toContain('<BANKID>0260');
  expect(output.split('\r\n')).toHaveLength(OFX.split('\r\n').length);
  expect(counts.cpf).toBe(1);
  expect(counts.account).toBe(1);
});

test('FITID consistente: igual → igual, diferente → diferente', () => {
  const a = anonymizeText(OFX, 'ofx', opts).output;
  const b = anonymizeText(OFX, 'ofx', opts).output;
  expect(a).toBe(b);
  const fitids = [...a.matchAll(/<FITID>([0-9a-f]{16})/g)].map((m) => m[1]);
  expect(new Set(fitids).size).toBe(2);
});

test('CSV com CRLF e nome dentro de campo entre aspas', () => {
  const csv = 'Data;Descrição;Valor\r\n03/11/2026;"Pix - Agatha Silva, presente";-45,90\r\n';
  const { output } = anonymizeText(csv, 'csv', opts);
  expect(output).not.toMatch(/agatha|silva/i);
  expect(output).toContain(';-45,90\r\n');
  expect(output.match(/\r\n/g)).toHaveLength(2);
});

test('findSuspects', () => {
  expect(findSuspects('cpf 12345678909 fim')).toContain('12345678909');
  expect(findSuspects('•••.456.789-••')).toHaveLength(1);
  expect(findSuspects('mande para agatha@gmail.com')).toContain('agatha@gmail.com');
  expect(findSuspects('2026-11-11;-45,90;1.234,56')).toEqual([]);
});
```

Os demais testes:
- **`encoding.test.ts`:** os bytes `53 E3 6F` ("São" em Windows-1252) viram `{ text: 'São', encoding: 'windows-1252' }`, e `encodeText` devolve os mesmos bytes; UTF-8 com BOM mantém o BOM.
- **`pdf-text.test.ts`:** um PDF gerado com pdf-lib, contendo "AGATHA SILVA 123.456.789-09 R$ 10,00", é extraído e anonimizado: não sobra nome nem CPF, e "10,00" continua lá.
- **`cli.test.ts`:**
  - `main(['x.ofx', '--names', 'Agatha Silva Oliveira'], io)` grava `x.anon.ofx` e devolve 0;
  - `main(['x.ofx', '--check'], io)` sobre o original devolve 1;
  - `main([], io)` devolve 2.

- [ ] **Passo 2: Rodar e ver falhar**

Rode: `pnpm test:unit tests/unit/anonymize`. Esperado: FAIL.

- [ ] **Passo 3: Implementar `encoding.ts`, `core.ts`, `pdf-text.ts` e `cli.ts`** (regras acima)

- [ ] **Passo 4: Rodar e ver passar**

Rode: `pnpm test:unit tests/unit/anonymize`. Esperado: PASS.

- [ ] **Passo 5: Commit**

```bash
git add -A
git commit -m "feat: script de anonimização de extratos e faturas (OFX, CSV, PDF)"
```

---

### Tarefa 8: CI no GitHub e verificação final da fase

**Arquivos:**
- Criar: `.github/workflows/ci.yml`; `.gitleaks.toml` (só se o gitleaks acusar as credenciais de desenvolvimento do `docker/compose.dev.yml`; nesse caso, permitir apenas esse caminho)
- Modificar: `README.md` (selo e seção de CI)

**Interfaces:**
- Consome: os scripts da Tarefa 1 e todos os testes das Tarefas 2 a 7.

**Decisões:**
- **Workflow** em `push` e `pull_request`, em `ubuntu-latest`. Job `verify`, nesta ordem:
  1. checkout;
  2. `pnpm/action-setup` (versão vinda de `packageManager`);
  3. `actions/setup-node` com Node 24 e cache do pnpm;
  4. `pnpm install --frozen-lockfile`;
  5. `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`;
  6. `pnpm test:integration` (o runner já tem Docker);
  7. `pnpm build`;
  8. `pnpm exec playwright install --with-deps chromium`, `pnpm test:e2e` (com `CI=true`);
  9. em caso de falha, upload do relatório do Playwright.
- **Job `secrets`:** gitleaks no histórico completo (`fetch-depth: 0`).
- **Toda action é fixada pelo SHA do commit da versão.** Para resolver o SHA de uma tag: `gh api repos/<dono>/<repo>/git/ref/tags/<tag> --jq .object.sha`.

- [ ] **Passo 1: Escrever o workflow** (decisões acima)

- [ ] **Passo 2: Verificar tudo localmente**

Rode: `pnpm verify && pnpm test:integration && pnpm test:e2e`. Esperado: tudo PASS.

- [ ] **Passo 3: Commit**

```bash
git add -A
git commit -m "ci: lint, typecheck, testes, build, e2e e gitleaks no GitHub Actions"
```

- [ ] **Passo 4: Pedir autorização ao usuário para publicar**

Mostrar o comando e esperar um "sim" explícito: `gh repo create couple-finance --private --source . --remote origin --push`.
Esperado: repositório **privado** criado e a branch `main` enviada.

- [ ] **Passo 5: Acompanhar o CI**

Rode: `gh run watch --exit-status`. Esperado: os jobs `verify` e `secrets` terminam em sucesso.

- [ ] **Passo 6: Conferir os critérios de pronto da Fase 0** (especificação 10.2)

- `pnpm dev` sobe;
- CI verde;
- testes de dinheiro passando (formatar e ler "R$ 1.234,56"; dividir em parcelas sem perder centavo);
- testes de datas passando (fuso; 5º dia útil com os feriados de 2026–2027; último dia útil);
- casca navegável em 375 px e 1280 px, nos dois temas, sem violações de acessibilidade;
- script de anonimização pronto para vocês usarem.
