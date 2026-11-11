import { expect, test } from 'vitest';
import { anonymizeText, findSuspects } from '../../../scripts/anonymize/core';
import { OFX_SAMPLE as OFX, OPTS as opts } from './fixtures';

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

test('PIX entre o casal continua reconhecível como PESSOA, terceiros viram TERCEIRO', () => {
  const { output } = anonymizeText(OFX, 'ofx', opts);
  expect(output).toContain('<MEMO>PESSOA 1</STMTTRN>');
  expect(output).toMatch(/Pix - TERCEIRO 1 - 000\.000\.000-00 - BCO X/);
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

test('nomes sem diferenciar acentos e maiúsculas', () => {
  const { output } = anonymizeText('pagamento a ÁGATHA silva', 'txt', opts);
  expect(output).toBe('pagamento a PESSOA 1');
});

test('cartão, e-mail e telefone', () => {
  const { output, counts } = anonymizeText(
    'cartão 1234 5678 9012 3456 e 4111111111111111; mail agatha@gmail.com; tel (11) 98765-4321',
    'txt',
    opts,
  );
  expect(output).toContain('0000 0000 0000 3456');
  expect(output).toContain('0000000000001111');
  expect(output).toContain('pessoa@example.com');
  expect(output).toContain('(00) 00000-0000');
  expect(counts.card_number).toBe(2);
  expect(counts.email).toBe(1);
  expect(counts.phone).toBe(1);
});

test('findSuspects', () => {
  expect(findSuspects('cpf 12345678909 fim')).toContain('12345678909');
  expect(findSuspects('•••.456.789-••')).toHaveLength(1);
  expect(findSuspects('mande para agatha@gmail.com')).toContain('agatha@gmail.com');
  expect(findSuspects('2026-11-11;-45,90;1.234,56')).toEqual([]);
});

test('a saída anonimizada não tem suspeitos', () => {
  const { output } = anonymizeText(OFX, 'ofx', opts);
  expect(findSuspects(output)).toEqual([]);
});
