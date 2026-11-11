import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { anonymizeText, findSuspects, type ReplacementKind } from './core';
import { decodeBytes, encodeText } from './encoding';
import { anonymizePdfItems, extractPdfTextItems, type PdfTextItem } from './pdf-text';

export interface CliIO {
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array): Promise<void>;
  prompt(question: string): Promise<string>;
  stdout(line: string): void;
}

const USAGE = `Uso: pnpm anonymize <arquivo> [--names "Nome Completo 1,Nome Completo 2"] [--out <arquivo>] [--check]

  --names   nomes completos do casal (viram PESSOA 1, PESSOA 2…)
  --out     arquivo de saída (padrão: <arquivo>.anon.<ext>; PDF: <arquivo>.pdf-text.anon.json)
  --check   só procura dados pessoais que tenham sobrado no arquivo indicado
  --seed    semente do hash dos FITIDs (padrão fixo, para arquivos diferentes baterem)

Códigos de saída: 0 ok · 1 sobrou dado suspeito · 2 uso errado`;

const DEFAULT_SEED = 'couple-finance-fixtures';

interface Args {
  file: string;
  names: string[];
  out?: string;
  check: boolean;
  seed: string;
}

function parseArgs(argv: string[]): Args | null {
  const args: Args = { file: '', names: [], check: false, seed: DEFAULT_SEED };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--check') args.check = true;
    else if (arg === '--names' || arg === '--out' || arg === '--seed') {
      const value = argv[++i];
      if (value === undefined) return null;
      if (arg === '--names') {
        args.names = value
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean);
      } else if (arg === '--out') args.out = value;
      else args.seed = value;
    } else if (arg.startsWith('--') || args.file) return null;
    else args.file = arg;
  }
  return args.file ? args : null;
}

type Kind = 'pdf' | 'ofx' | 'csv' | 'txt';

function detectKind(path: string, bytes: Uint8Array, text?: string): Kind {
  const lower = path.toLowerCase();
  const header = String.fromCharCode(...bytes.subarray(0, 5));
  if (lower.endsWith('.pdf') || header === '%PDF-') return 'pdf';
  if (lower.endsWith('.ofx') || (text && /OFXHEADER:|<OFX>/i.test(text))) return 'ofx';
  if (lower.endsWith('.csv')) return 'csv';
  return 'txt';
}

function defaultOutput(path: string, kind: Kind): string {
  if (kind === 'pdf') return `${path}.pdf-text.anon.json`.replace(/\.pdf\.pdf-text/i, '.pdf-text');
  const dot = path.lastIndexOf('.');
  return dot > path.lastIndexOf('/') && dot > path.lastIndexOf('\\')
    ? `${path.slice(0, dot)}.anon${path.slice(dot)}`
    : `${path}.anon`;
}

async function readPdf(bytes: Uint8Array, io: CliIO): Promise<PdfTextItem[]> {
  try {
    return await extractPdfTextItems(bytes);
  } catch (error) {
    if ((error as { name?: string }).name !== 'PasswordException') throw error;
    // A senha é pedida na hora (nunca por argumento, para não ficar no histórico do terminal).
    const password = await io.prompt('Senha do PDF: ');
    return extractPdfTextItems(bytes, password);
  }
}

function report(io: CliIO, counts: Partial<Record<ReplacementKind, number>>, suspects: string[]) {
  const summary = Object.entries(counts)
    .filter(([, n]) => n && n > 0)
    .map(([kind, n]) => `${kind}: ${n}`)
    .join(', ');
  io.stdout(`Substituições: ${summary || 'nenhuma'}`);
  if (suspects.length > 0) {
    io.stdout(`ATENÇÃO: ${suspects.length} dado(s) suspeito(s) ainda no arquivo:`);
    for (const s of suspects) io.stdout(`  - ${s}`);
  }
}

export async function main(argv: string[], io: CliIO = defaultIO()): Promise<number> {
  const args = parseArgs(argv);
  if (!args) {
    io.stdout(USAGE);
    return 2;
  }

  const bytes = await io.readFile(args.file);
  const kind = detectKind(args.file, bytes);

  if (kind === 'pdf') {
    const items = await readPdf(bytes, io);
    if (args.check) {
      const suspects = findSuspects(items.map((i) => i.str).join('\n'), args.names);
      report(io, {}, suspects);
      return suspects.length > 0 ? 1 : 0;
    }
    const { items: anon, counts } = anonymizePdfItems(items, args);
    const out = args.out ?? defaultOutput(args.file, kind);
    await io.writeFile(out, new TextEncoder().encode(JSON.stringify(anon, null, 2) + '\n'));
    const suspects = findSuspects(anon.map((i) => i.str).join('\n'), args.names);
    io.stdout(`Gravado: ${out}`);
    report(io, counts, suspects);
    return suspects.length > 0 ? 1 : 0;
  }

  const { text, encoding } = decodeBytes(bytes);
  const textKind = detectKind(args.file, bytes, text) as Exclude<Kind, 'pdf'>;
  if (args.check) {
    const suspects = findSuspects(text, args.names);
    report(io, {}, suspects);
    return suspects.length > 0 ? 1 : 0;
  }
  const { output, counts } = anonymizeText(text, textKind, args);
  const out = args.out ?? defaultOutput(args.file, textKind);
  await io.writeFile(out, encodeText(output, encoding));
  const suspects = findSuspects(output, args.names);
  io.stdout(`Gravado: ${out} (${encoding})`);
  report(io, counts, suspects);
  return suspects.length > 0 ? 1 : 0;
}

function defaultIO(): CliIO {
  return {
    readFile: async (path) => new Uint8Array(await readFile(path)),
    writeFile: (path, data) => writeFile(path, data),
    prompt: async (question) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    },
    stdout: (line) => console.log(line),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 2;
    },
  );
}
