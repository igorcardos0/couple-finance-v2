import { createHash } from 'node:crypto';

/**
 * Anonimização de extratos e faturas para virarem fixtures de teste (spec 6.12 e 11.2).
 * Troca dados pessoais; mantém datas, valores, CNPJs, códigos de banco, finais de cartão,
 * quebras de linha e a estrutura do arquivo.
 *
 * Ordem (importa): tags do OFX → nomes informados → contrapartes de PIX → CPF, cartão,
 * e-mail e telefone.
 */

export interface AnonymizeOptions {
  /** Nomes completos das pessoas do casal; viram PESSOA 1, PESSOA 2… na ordem dada. */
  names: string[];
  /** Semente do hash dos FITIDs (a mesma semente gera os mesmos FITIDs entre arquivos). */
  seed: string;
}

export type ReplacementKind =
  | 'cpf'
  | 'name'
  | 'third_party'
  | 'account'
  | 'branch'
  | 'fitid'
  | 'email'
  | 'phone'
  | 'card_number';

export interface AnonymizeResult {
  output: string;
  counts: Record<ReplacementKind, number>;
}

type Counts = Record<ReplacementKind, number>;

const emptyCounts = (): Counts => ({
  cpf: 0,
  name: 0,
  third_party: 0,
  account: 0,
  branch: 0,
  fitid: 0,
  email: 0,
  phone: 0,
  card_number: 0,
});

// ---------- dobra de maiúsculas e acentos, preservando o comprimento ----------

function foldChar(ch: string): string {
  const folded = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return folded.length === 1 ? folded : ch;
}

/** Mesmo comprimento do original, para os índices de busca valerem no texto original. */
function fold(text: string): string {
  let out = '';
  for (const ch of text) out += ch.length === 1 ? foldChar(ch) : ch;
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Substitui no texto original os trechos que casam com `pattern` no texto dobrado. */
function replaceFolded(text: string, pattern: RegExp, replacement: string): [string, number] {
  const folded = fold(text);
  let out = '';
  let last = 0;
  let count = 0;
  for (const match of folded.matchAll(pattern)) {
    out += text.slice(last, match.index) + replacement;
    last = match.index + match[0].length;
    count++;
  }
  return [out + text.slice(last), count];
}

// ---------- regras ----------

function anonymizeOfxTags(text: string, seed: string, counts: Counts): string {
  return text
    .replace(/(<ACCTID>)([^<\r\n]*)/gi, (_, tag: string, value: string) => {
      counts.account++;
      return tag + value.replace(/[0-9A-Za-z]/g, '0');
    })
    .replace(/(<BRANCHID>)([^<\r\n]*)/gi, (_, tag: string, value: string) => {
      counts.branch++;
      return tag + value.replace(/[0-9A-Za-z]/g, '0');
    })
    .replace(/(<FITID>)([^<\r\n]*)/gi, (_, tag: string, value: string) => {
      counts.fitid++;
      const hash = createHash('sha256').update(`${seed}:${value.trim()}`).digest('hex');
      return tag + hash.slice(0, 16);
    });
}

function replaceNames(text: string, names: string[], counts: Counts): string {
  let out = text;
  names.forEach((name, i) => {
    const label = `PESSOA ${i + 1}`;
    const full = fold(name.trim()).split(/\s+/).filter(Boolean);
    if (full.length === 0) return;

    // 1) nome completo
    const fullPattern = new RegExp(`\\b${full.map(escapeRegExp).join('\\s+')}\\b`, 'g');
    let n: number;
    [out, n] = replaceFolded(out, fullPattern, label);
    counts.name += n;

    // 2) sequências de palavras da mesma pessoa, com iniciais de uma letra no meio
    //    ("AGATHA S OLIVEIRA" → PESSOA 1)
    const tokens = full.filter((t) => t.length >= 3).map(escapeRegExp);
    if (tokens.length === 0) return;
    const tok = `(?:${tokens.join('|')})`;
    const runPattern = new RegExp(`\\b${tok}(?:\\s+(?:[a-z]\\s+)*${tok})*\\b`, 'g');
    [out, n] = replaceFolded(out, runPattern, label);
    counts.name += n;
  });
  return out;
}

const WORD = String.raw`(?:[\p{L}]+|\d+)`;
const THIRD_PARTY = new RegExp(
  String.raw`(\b(?:pix(?: (?:enviado|recebido))?|transfer[eê]ncia(?: (?:enviada|recebida))?(?: pelo pix)?)(?:\s*[-:]\s*|\s+(?:para|de)\s+))` +
    String.raw`(${WORD}(?: ${WORD}){1,6})` +
    String.raw`(?= - |\s*$|\s*[;,"<])`,
  'gimu',
);

function replaceThirdParties(text: string, counts: Counts): string {
  const ids = new Map<string, number>();
  return text.replace(THIRD_PARTY, (match, prefix: string, segment: string) => {
    if (/^PESSOA \d+$/.test(segment) || segment.startsWith('PESSOA ')) return match;
    // Só nomes: um trecho sem letras (ex.: números) não é contraparte.
    if (!/\p{L}{2,}/u.test(segment)) return match;
    const key = fold(segment);
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size + 1;
      ids.set(key, id);
    }
    counts.third_party++;
    return `${prefix}TERCEIRO ${id}`;
  });
}

const zeroDigits = (s: string) => s.replace(/\d/g, '0');

function isValidCpf(digits: string): boolean {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const nums = [...digits].map(Number);
  for (const size of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += nums[i]! * (size + 1 - i);
    const check = ((sum * 10) % 11) % 10;
    if (check !== nums[size]) return false;
  }
  return true;
}

const CPF_FORMATTED = /(?:\d{3}|[•*]{3})\.(?:\d{3}|[•*]{3})\.(?:\d{3}|[•*]{3})-(?:\d{2}|[•*]{2})/g;
const CPF_BARE = /(?<!\d)\d{11}(?!\d)/g;
const CARD_GROUPED = /(?<!\d)\d{4}(?:[ -]\d{4}){2,3}(?!\d)/g;
const CARD_PLAIN = /(?<!\d)\d{16}(?!\d)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /(?<!\d)\(?\d{2}\)?\s?9\d{4}-\d{4}(?!\d)/g;

function maskCard(card: string): string {
  const digitCount = card.replace(/\D/g, '').length;
  let seen = 0;
  return card.replace(/\d/g, (d) => (++seen <= digitCount - 4 ? '0' : d));
}

function replacePatterns(text: string, counts: Counts): string {
  return text
    .replace(CPF_FORMATTED, (m) => {
      if (/[1-9]/.test(m)) counts.cpf++;
      return zeroDigits(m);
    })
    .replace(CPF_BARE, (m) => {
      if (!isValidCpf(m)) return m;
      counts.cpf++;
      return zeroDigits(m);
    })
    .replace(CARD_GROUPED, (m) => {
      counts.card_number++;
      return maskCard(m);
    })
    .replace(CARD_PLAIN, (m) => {
      counts.card_number++;
      return maskCard(m);
    })
    .replace(EMAIL, (m) => {
      if (m.toLowerCase() === 'pessoa@example.com') return m;
      counts.email++;
      return 'pessoa@example.com';
    })
    .replace(PHONE, (m) => {
      if (!/[1-9]/.test(m.replace(/^\(?\d{2}\)?/, ''))) return m;
      counts.phone++;
      return '(00) 00000-0000';
    });
}

export function anonymizeText(
  input: string,
  format: 'ofx' | 'csv' | 'txt',
  opts: AnonymizeOptions,
): AnonymizeResult {
  const counts = emptyCounts();
  let text = input;
  if (format === 'ofx') text = anonymizeOfxTags(text, opts.seed, counts);
  text = replaceNames(text, opts.names, counts);
  text = replaceThirdParties(text, counts);
  text = replacePatterns(text, counts);
  return { output: text, counts };
}

/** Procura dados pessoais que tenham sobrado (CPF, e-mail, telefone). Zeros não contam. */
export function findSuspects(text: string): string[] {
  const suspects: string[] = [];
  for (const m of text.matchAll(CPF_FORMATTED)) if (/[1-9]/.test(m[0])) suspects.push(m[0]);
  for (const m of text.matchAll(CPF_BARE)) if (isValidCpf(m[0])) suspects.push(m[0]);
  for (const m of text.matchAll(EMAIL)) {
    if (m[0].toLowerCase() !== 'pessoa@example.com') suspects.push(m[0]);
  }
  for (const m of text.matchAll(PHONE)) {
    if (/[1-9]/.test(m[0].replace(/^\(?\d{2}\)?/, ''))) suspects.push(m[0]);
  }
  return suspects;
}
