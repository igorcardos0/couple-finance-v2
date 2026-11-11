import { expect, test } from 'vitest';
import { type CliIO, main } from '../../../scripts/anonymize/cli';
import { decodeBytes, encodeText } from '../../../scripts/anonymize/encoding';
import { OFX_SAMPLE } from './fixtures';

function memoryIO(files: Record<string, Uint8Array>): CliIO & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    readFile: async (path) => {
      const data = files[path];
      if (!data) throw new Error(`não existe: ${path}`);
      return data;
    },
    writeFile: async (path, data) => {
      files[path] = data;
    },
    prompt: async () => '',
    stdout: (line) => lines.push(line),
  };
}

test('anonimiza e grava ao lado do original, mantendo a codificação', async () => {
  const files = { 'x.ofx': encodeText(OFX_SAMPLE, 'windows-1252') };
  const io = memoryIO(files);
  expect(await main(['x.ofx', '--names', 'Agatha Silva Oliveira'], io)).toBe(0);
  const out = files['x.anon.ofx' as keyof typeof files];
  expect(out).toBeDefined();
  const decoded = decodeBytes(out!);
  expect(decoded.encoding).toBe('windows-1252');
  expect(decoded.text).toContain('Transferência');
  expect(decoded.text).not.toContain('AGATHA');
});

test('--check no arquivo original encontra suspeitos e devolve 1', async () => {
  const io = memoryIO({ 'x.ofx': encodeText(OFX_SAMPLE, 'utf-8') });
  expect(await main(['x.ofx', '--check'], io)).toBe(1);
});

test('uso errado devolve 2', async () => {
  const io = memoryIO({});
  expect(await main([], io)).toBe(2);
  expect(await main(['x.ofx', '--desconhecido'], io)).toBe(2);
});
