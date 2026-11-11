import iconv from 'iconv-lite';

export type TextEncodingName = 'utf-8' | 'utf-8-bom' | 'windows-1252';

/**
 * Decodifica bytes de extrato/fatura: BOM → UTF-8 com BOM; UTF-8 válido → UTF-8;
 * senão Windows-1252 (comum em OFX de bancos brasileiros).
 */
export function decodeBytes(bytes: Uint8Array): { text: string; encoding: TextEncodingName } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8-bom' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: iconv.decode(Buffer.from(bytes), 'win1252'), encoding: 'windows-1252' };
  }
}

/** Codifica de volta na mesma codificação do original. */
export function encodeText(text: string, encoding: TextEncodingName): Uint8Array {
  if (encoding === 'windows-1252') return new Uint8Array(iconv.encode(text, 'win1252'));
  const body = new TextEncoder().encode(text);
  if (encoding === 'utf-8') return body;
  const withBom = new Uint8Array(body.length + 3);
  withBom.set([0xef, 0xbb, 0xbf]);
  withBom.set(body, 3);
  return withBom;
}
