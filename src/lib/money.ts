/**
 * Dinheiro em centavos inteiros (BRL). Nunca usar float para valores monetários:
 * toda conversão de texto é feita por aritmética de string.
 */

/** Valor monetário em centavos (inteiro seguro). */
export type Cents = number;

export class MoneyParseError extends Error {
  constructor(input: string) {
    super(`Valor inválido: "${input}"`);
    this.name = 'MoneyParseError';
  }
}

export function assertCents(value: number): asserts value is Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Valor em centavos inválido: ${value}`);
  }
}

type SignDisplay = 'auto' | 'always' | 'never' | 'exceptZero';

const formatters = new Map<SignDisplay, Intl.NumberFormat>();

function formatter(signDisplay: SignDisplay): Intl.NumberFormat {
  let f = formatters.get(signDisplay);
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay });
    formatters.set(signDisplay, f);
  }
  return f;
}

/** Formata centavos como "R$ 1.234,56" (com espaço não separável, como o Intl gera). */
export function formatBRL(cents: Cents, options: { signDisplay?: SignDisplay } = {}): string {
  assertCents(cents);
  return formatter(options.signDisplay ?? 'auto').format(cents / 100);
}

/** Nenhum valor legítimo chega perto disso; limitar evita custo com entradas gigantes. */
const MAX_INPUT_LENGTH = 64;

// Aplicada à entrada já normalizada (sem espaço nas pontas e com espaços internos reduzidos a
// um só): sinal (- ou U+2212) antes ou depois de "R$", milhar com "." em grupos de 3, decimal
// com ",". As partes opcionais são separadas por no máximo um espaço, então não há
// quantificadores sobrepostos e a verificação não sofre backtracking explosivo (ReDoS).
const BRL_PATTERN = /^([-−])? ?(?:R\$)? ?([-−])? ?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/**
 * Lê um valor em reais no formato brasileiro e devolve centavos.
 * Formatos ambíguos (ex.: "1,234.56", "12,345") são rejeitados, nunca adivinhados.
 */
export function parseBRL(input: string): Cents {
  if (input.length > MAX_INPUT_LENGTH) throw new MoneyParseError(input.slice(0, 20) + '…');
  const normalized = input.trim().replace(/\s+/g, ' ');
  const match = BRL_PATTERN.exec(normalized);
  if (!match) throw new MoneyParseError(input);
  const [, signBefore, signAfter, integerPart, decimalPart = ''] = match;
  if (signBefore && signAfter) throw new MoneyParseError(input);

  const digits = integerPart!.replaceAll('.', '') + decimalPart.padEnd(2, '0');
  const absolute = Number(digits);
  if (!Number.isSafeInteger(absolute)) throw new MoneyParseError(input);

  const negative = Boolean(signBefore ?? signAfter);
  return negative && absolute !== 0 ? -absolute : absolute;
}

/**
 * Divide um total em parcelas iguais; o resto em centavos vai para a 1ª parcela.
 * Exige de 2 a 120 parcelas e pelo menos 1 centavo por parcela.
 */
export function splitInstallments(totalCents: Cents, count: number): Cents[] {
  assertCents(totalCents);
  if (!Number.isInteger(count) || count < 2 || count > 120) {
    throw new RangeError(`Número de parcelas inválido: ${count}`);
  }
  if (totalCents < count) {
    throw new RangeError(`Total ${totalCents} não cobre ${count} parcelas de pelo menos 1 centavo`);
  }
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? base + remainder : base));
}
