import iconv from 'iconv-lite';
import { expect, test } from 'vitest';
import { decodeBytes, encodeText } from '../../../scripts/anonymize/encoding';

// Excel exporta CSV "Unicode" em UTF-16LE com BOM: antes caía em Windows-1252, nada era
// anonimizado e o script saía com sucesso.
test('UTF-16LE com BOM: decodifica e volta aos mesmos bytes', () => {
  const bytes = new Uint8Array(
    iconv.encode('Agatha;São;123.456.789-09', 'utf16le', { addBOM: true }),
  );
  const decoded = decodeBytes(bytes);
  expect(decoded).toEqual({ text: 'Agatha;São;123.456.789-09', encoding: 'utf-16le-bom' });
  expect(encodeText(decoded.text, decoded.encoding)).toEqual(bytes);
});

test('UTF-16BE com BOM', () => {
  const body = iconv.encode('São', 'utf16be');
  const bytes = new Uint8Array([0xfe, 0xff, ...body]);
  const decoded = decodeBytes(bytes);
  expect(decoded).toEqual({ text: 'São', encoding: 'utf-16be-bom' });
  expect(encodeText(decoded.text, decoded.encoding)).toEqual(bytes);
});

test('binário/UTF-16 sem BOM (muitos bytes nulos) é recusado', () => {
  const bytes = new Uint8Array(iconv.encode('Agatha Silva', 'utf16le'));
  expect(() => decodeBytes(bytes)).toThrow(/codificação/i);
});
