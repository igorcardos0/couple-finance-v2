import { expect, test } from 'vitest';
import { decodeBytes, encodeText } from '../../../scripts/anonymize/encoding';

test('Windows-1252: decodifica e volta aos mesmos bytes', () => {
  const bytes = new Uint8Array([0x53, 0xe3, 0x6f]); // "São" em Windows-1252
  const decoded = decodeBytes(bytes);
  expect(decoded).toEqual({ text: 'São', encoding: 'windows-1252' });
  expect(encodeText(decoded.text, decoded.encoding)).toEqual(bytes);
});

test('UTF-8 com BOM mantém o BOM', () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x53, 0xc3, 0xa3, 0x6f]);
  const decoded = decodeBytes(bytes);
  expect(decoded).toEqual({ text: 'São', encoding: 'utf-8-bom' });
  expect(encodeText(decoded.text, decoded.encoding)).toEqual(bytes);
});

test('UTF-8 sem BOM', () => {
  const bytes = new TextEncoder().encode('Ação');
  expect(decodeBytes(bytes)).toEqual({ text: 'Ação', encoding: 'utf-8' });
});
