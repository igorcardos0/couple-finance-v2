import iconv from 'iconv-lite';

export type TextEncodingName =
  'utf-8' | 'utf-8-bom' | 'utf-16le-bom' | 'utf-16be-bom' | 'windows-1252';

/**
 * Decodifica bytes de extrato/fatura:
 * - BOM UTF-8 / UTF-16LE / UTF-16BE (Excel exporta CSV "Unicode" em UTF-16LE);
 * - UTF-8 válido;
 * - senão Windows-1252 (comum em OFX de bancos brasileiros).
 * Recusa arquivo com muitos bytes nulos (UTF-16 sem BOM ou binário): decodificá-lo como
 * Windows-1252 esconderia os dados do anonimizador.
 */
export function decodeBytes(bytes: Uint8Array): { text: string; encoding: TextEncodingName } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { text: new TextDecoder('utf-8').decode(bytes.subarray(3)), encoding: 'utf-8-bom' };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: iconv.decode(Buffer.from(bytes.subarray(2)), 'utf16le'),
      encoding: 'utf-16le-bom',
    };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: iconv.decode(Buffer.from(bytes.subarray(2)), 'utf16be'),
      encoding: 'utf-16be-bom',
    };
  }
  const nulls = bytes.reduce((n, b) => (b === 0 ? n + 1 : n), 0);
  if (bytes.length > 0 && nulls / bytes.length > 0.1) {
    throw new Error(
      'Codificação não suportada: o arquivo parece UTF-16 sem BOM ou binário. Exporte em UTF-8 ou CSV comum.',
    );
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: iconv.decode(Buffer.from(bytes), 'win1252'), encoding: 'windows-1252' };
  }
}

/** Codifica de volta na mesma codificação do original. */
export function encodeText(text: string, encoding: TextEncodingName): Uint8Array {
  switch (encoding) {
    case 'windows-1252':
      return new Uint8Array(iconv.encode(text, 'win1252'));
    case 'utf-16le-bom':
      return new Uint8Array(iconv.encode(text, 'utf16le', { addBOM: true }));
    case 'utf-16be-bom':
      return new Uint8Array([0xfe, 0xff, ...iconv.encode(text, 'utf16be')]);
    case 'utf-8':
      return new TextEncoder().encode(text);
    case 'utf-8-bom': {
      const body = new TextEncoder().encode(text);
      const withBom = new Uint8Array(body.length + 3);
      withBom.set([0xef, 0xbb, 0xbf]);
      withBom.set(body, 3);
      return withBom;
    }
  }
}
