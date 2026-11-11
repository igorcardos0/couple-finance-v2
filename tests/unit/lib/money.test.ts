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

  test('entrada patológica é rejeitada rápido (sem backtracking explosivo)', () => {
    const evil = ' '.repeat(20_000) + 'x';
    const start = performance.now();
    expect(() => parseBRL(evil)).toThrow(MoneyParseError);
    expect(() => parseBRL('-' + ' '.repeat(5_000) + 'R$' + ' '.repeat(5_000) + '-x')).toThrow(
      MoneyParseError,
    );
    expect(performance.now() - start).toBeLessThan(50);
  });

  test('aceita espaços repetidos entre as partes', () => {
    expect(parseBRL('R$   1.234,56')).toBe(123456);
    expect(parseBRL('-  R$  10,00')).toBe(-1000);
  });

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
        fc
          .integer({ min: 2, max: 120 })
          .chain((n) => fc.tuple(fc.constant(n), fc.integer({ min: n, max: 2_000_000_000 }))),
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
