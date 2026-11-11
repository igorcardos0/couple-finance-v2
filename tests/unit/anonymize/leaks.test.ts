import { expect, test } from 'vitest';
import { anonymizeText, findSuspects } from '../../../scripts/anonymize/core';
import { anonymizePdfItems } from '../../../scripts/anonymize/pdf-text';

const opts = { names: ['Agatha Silva Oliveira', 'Igor dos Santos'], seed: 'teste' };
const anon = (text: string) => anonymizeText(text, 'txt', opts).output;

// Casos encontrados na revisão final: dados pessoais que escapavam com código de saída 0.
test.each([
  [
    'conta de terceiro no memo',
    'Pix - JOAO X - NU PAGAMENTOS (0260) Agência: 1 Conta: 1234567-8',
    ['1234567-8'],
  ],
  ['conta no cabeçalho de CSV', 'Conta;1234567-8', ['1234567-8']],
  ['nome com apóstrofo', "Pix - MARIA D'AVILA SOUZA - BCO X", ['MARIA', 'AVILA', 'SOUZA']],
  ['nome com hífen', 'Pix - ANA SOUZA-LIMA - BCO X', ['ANA', 'SOUZA', 'LIMA']],
  ['nome abreviado', 'Pix enviado para J. PEREIRA', ['PEREIRA']],
  ['TED', 'TED recebida - CARLOS ALBERTO NUNES', ['CARLOS', 'NUNES']],
  ['celular sem máscara', 'tel 11987654321 fim', ['11987654321']],
  ['celular com +55', 'tel +5511987654321 fim', ['987654321']],
  ['telefone fixo', 'tel (11) 3456-7890 fim', ['3456-7890']],
  ['CPF mascarado com X', 'cpf XXX.456.789-XX', ['456.789']],
  ['CPF mascarado sem pontuação', 'cpf ***456789**', ['456789']],
  ['CEP', 'Rua A, 10 - CEP 01310-100', ['01310-100']],
  ['nome em NFD', 'pagamento a ÁGATHA', ['GATHA']],
])('%s', (_, input, leaked) => {
  const output = anon(input);
  for (const piece of leaked) expect(output).not.toContain(piece);
  expect(findSuspects(output, opts.names)).toEqual([]);
});

// Dados legítimos que o anonimizador destruía.
test.each([
  ['partícula "dos" fora do nome', 'PAGAMENTO DOS BOLETOS'],
  ['UUID do Nubank (chave de deduplicação)', '6543a1b2-1234-5678-9012-345678901234'],
  ['código do banco entre parênteses', 'NU PAGAMENTOS (0260)'],
  ['data e valor', '03/11/2026;-45,90;1.234,56'],
])('não toca: %s', (_, input) => {
  expect(anon(input)).toBe(input);
});

test('ACCTID vira pseudônimo determinístico, diferente por conta e com o mesmo comprimento', () => {
  const ofx = (acct: string) => `<BANKACCTFROM><ACCTID>${acct}</BANKACCTFROM>`;
  const a = anonymizeText(ofx('123456789'), 'ofx', opts).output;
  const b = anonymizeText(ofx('987654321'), 'ofx', opts).output;
  const a2 = anonymizeText(ofx('123456789'), 'ofx', opts).output;
  const value = (s: string) => /<ACCTID>([^<]*)/.exec(s)![1]!;
  expect(value(a)).toMatch(/^\d{9}$/);
  expect(value(a)).not.toBe('123456789');
  expect(value(a)).not.toBe(value(b));
  expect(value(a)).toBe(value(a2));
});

test('--names: findSuspects acusa os próprios nomes que sobrarem', () => {
  expect(findSuspects('oi Agatha', opts.names)).toContain('Agatha');
  expect(findSuspects('oi PESSOA 1', opts.names)).toEqual([]);
});

test('PDF: nome no item seguinte ao "Pix enviado para" e ids compartilhados entre itens', () => {
  const items = [
    { page: 1, x: 10, y: 100, str: 'Pix enviado para' },
    { page: 1, x: 120, y: 100, str: 'JOAO PEREIRA' },
    { page: 1, x: 10, y: 80, str: 'Pix - MARCOS LIMA - BCO' },
    { page: 1, x: 10, y: 60, str: 'Pix - JOAO PEREIRA - BCO' },
  ];
  const out = anonymizePdfItems(items, opts).items.map((i) => i.str);
  expect(out[1]).toBe('TERCEIRO 1');
  expect(out[2]).toBe('Pix - TERCEIRO 2 - BCO');
  expect(out[3]).toBe('Pix - TERCEIRO 1 - BCO');
});
