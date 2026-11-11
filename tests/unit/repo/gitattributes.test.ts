import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

// O git não pode normalizar o CRLF de fixtures CSV: os importadores precisam ser testados
// com as quebras de linha que os bancos geram.
test.each(['tests/fixtures/nubank/csv/extrato.anon.csv', 'qualquer.csv'])(
  '%s não é normalizado pelo git',
  (path) => {
    const out = execFileSync('git', ['check-attr', 'text', '--', path], { encoding: 'utf8' });
    expect(out.trim()).toBe(`${path}: text: unset`);
  },
);
