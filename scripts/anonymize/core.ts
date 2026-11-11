import { createHash } from 'node:crypto';

/**
 * Anonimização de extratos e faturas para virarem fixtures de teste (spec 6.12 e 11.2).
 * Troca dados pessoais; mantém datas, valores, CNPJs, códigos de banco, finais de cartão,
 * identificadores de transação (UUID), quebras de linha e a estrutura do arquivo.
 *
 * Ordem (importa): tags do OFX → nomes informados → contrapartes de PIX/TED → CPF → conta e
 * agência → CEP → cartão → e-mail → telefone.
 */

export interface AnonymizeOptions {
  /** Nomes completos das pessoas do casal; viram PESSOA 1, PESSOA 2… na ordem dada. */
  names: string[];
  /** Semente dos pseudônimos (FITID, conta): a mesma semente gera os mesmos valores entre arquivos. */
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
  | 'card_number'
  | 'cep';

export interface AnonymizeResult {
  output: string;
  counts: Record<ReplacementKind, number>;
}

/** Estado compartilhado entre chamadas (ex.: itens de um PDF), para TERCEIRO n ser consistente. */
export interface AnonymizeContext {
  thirdParties: Map<string, number>;
}

export const createContext = (): AnonymizeContext => ({ thirdParties: new Map() });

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
  cep: 0,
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

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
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

// ---------- tags do OFX ----------

/** Pseudônimo determinístico: mesmo comprimento, dígitos derivados do hash, letras viram X. */
function pseudonym(value: string, salt: string): string {
  const hash = sha256(`${salt}:${value.trim()}`);
  let i = 0;
  return value
    .replace(/\d/g, () => String(parseInt(hash[i++ % hash.length]!, 16) % 10))
    .replace(/[A-Za-z]/g, 'X');
}

function anonymizeOfxTags(text: string, seed: string, counts: Counts): string {
  return text
    .replace(/(<ACCTID>)([^<\r\n]*)/gi, (_, tag: string, value: string) => {
      counts.account++;
      return tag + pseudonym(value, `${seed}:acct`);
    })
    .replace(/(<BRANCHID>)([^<\r\n]*)/gi, (_, tag: string, value: string) => {
      counts.branch++;
      return tag + value.replace(/[0-9A-Za-z]/g, '0');
    })
    .replace(/(<FITID>)([^<\r\n]*)/gi, (_, tag: string, value: string) => {
      counts.fitid++;
      return tag + sha256(`${seed}:${value.trim()}`).slice(0, 16);
    });
}

// ---------- nomes do casal ----------

/** Partículas que não identificam ninguém sozinhas ("PAGAMENTO DOS BOLETOS" fica intacto). */
const PARTICLES = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'di', 'du', 'del', 'van', 'von']);
const PARTICLE_ALT = 'de|da|do|das|dos';

function nameTokens(name: string): string[] {
  return fold(name.normalize('NFC').trim())
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !PARTICLES.has(t));
}

function replaceNames(text: string, names: string[], counts: Counts): string {
  let out = text;
  names.forEach((name, i) => {
    const label = `PESSOA ${i + 1}`;
    const full = fold(name.normalize('NFC').trim()).split(/\s+/).filter(Boolean);
    if (full.length === 0) return;

    // 1) nome completo
    const fullPattern = new RegExp(`\\b${full.map(escapeRegExp).join('\\s+')}\\b`, 'g');
    let n: number;
    [out, n] = replaceFolded(out, fullPattern, label);
    counts.name += n;

    // 2) sequências de palavras da mesma pessoa, com iniciais ou partículas no meio
    //    ("AGATHA S OLIVEIRA", "AGATHA DA SILVA" → PESSOA 1)
    const tokens = nameTokens(name).map(escapeRegExp);
    if (tokens.length === 0) return;
    const tok = `(?:${tokens.join('|')})`;
    const runPattern = new RegExp(
      `\\b${tok}(?:\\s+(?:(?:[a-z]|${PARTICLE_ALT})\\s+)*${tok})*\\b`,
      'g',
    );
    [out, n] = replaceFolded(out, runPattern, label);
    counts.name += n;
  });
  return out;
}

// ---------- contrapartes de PIX / TED / transferência ----------

const KEYWORDS = String.raw`(?:pix(?: (?:enviado|recebido))?|ted(?: (?:enviada|recebida))?|doc(?: (?:enviado|recebido))?|transfer[eê]ncia(?: (?:enviada|recebida))?(?: pelo pix)?)`;
const SEPARATOR = String.raw`(?:\s*[-:]\s*|\s+(?:para|de)\s+)`;
// Palavra de nome: letras com apóstrofo, hífen ou ponto (D'AVILA, SOUZA-LIMA, J.) ou número.
const WORD = String.raw`(?:\p{L}[\p{L}'’.\-]*|\d+)`;
const SEGMENT = String.raw`${WORD}(?: ${WORD}){0,8}`;

const THIRD_PARTY = new RegExp(
  String.raw`(\b${KEYWORDS}${SEPARATOR})(${SEGMENT})(?= - |\s*$|\s*[;,"<])`,
  'gimu',
);

/** Termina com "Pix enviado para", "TED -" etc. (o nome vem no pedaço seguinte, comum em PDF). */
export const ENDS_WITH_TRANSFER_KEYWORD = new RegExp(
  String.raw`\b${KEYWORDS}(?:\s+(?:para|de)|\s*[-:])?\s*$`,
  'iu',
);

const LOOKS_LIKE_NAME = new RegExp(String.raw`^${SEGMENT}$`, 'u');

function isAlreadyReplaced(segment: string): boolean {
  return segment.startsWith('PESSOA ') || segment.startsWith('TERCEIRO ');
}

/** Devolve "TERCEIRO n" para um trecho com cara de nome de pessoa, ou null. */
export function thirdPartyLabel(segment: string, ctx: AnonymizeContext): string | null {
  const trimmed = segment.trim();
  if (!LOOKS_LIKE_NAME.test(trimmed) || isAlreadyReplaced(trimmed)) return null;
  if (!/\p{L}{2,}/u.test(trimmed)) return null;
  const key = fold(trimmed);
  let id = ctx.thirdParties.get(key);
  if (id === undefined) {
    id = ctx.thirdParties.size + 1;
    ctx.thirdParties.set(key, id);
  }
  return `TERCEIRO ${id}`;
}

function replaceThirdParties(text: string, ctx: AnonymizeContext, counts: Counts): string {
  return text.replace(THIRD_PARTY, (match, prefix: string, segment: string) => {
    const label = thirdPartyLabel(segment, ctx);
    if (!label) return match;
    counts.third_party++;
    return prefix + label;
  });
}

// ---------- padrões (CPF, conta, CEP, cartão, e-mail, telefone) ----------

const zeroDigits = (s: string) => s.replace(/\d/g, '0');
const hasNonZeroDigit = (s: string) => /[1-9]/.test(s);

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

const MASK = '[•*xX]';
const CPF_FORMATTED = new RegExp(
  String.raw`(?:\d{3}|${MASK}{3})\.(?:\d{3}|${MASK}{3})\.(?:\d{3}|${MASK}{3})-(?:\d{2}|${MASK}{2})`,
  'g',
);
const CPF_MASKED_PLAIN = new RegExp(
  String.raw`(?<![\w•*])${MASK}{3}\d{6}${MASK}{2}(?![\w•*])`,
  'g',
);
const CPF_BARE = /(?<!\d)\d{11}(?!\d)/g;
const ACCOUNT_LABEL = /(\b(?:conta(?: corrente)?|c\/c)\s*[:;]?\s*)(\d[\d.]{3,}(?:-[\dxX])?)/giu;
const BRANCH_LABEL = /(\b(?:ag[eê]ncia|ag\.)\s*[:;]?\s*)(\d{1,5}(?:-\d)?)(?!\d)/giu;
const CEP = /(?<!\d)\d{5}-\d{3}(?!\d)/g;
// Só 4-4-4-4 ou 16 dígitos corridos, fora de UUIDs (o "Identificador" do Nubank é a chave
// de deduplicação e não pode ser tocado).
const CARD_GROUPED = /(?<![\w-])\d{4}(?:[ -]\d{4}){3}(?![\w-])/g;
const CARD_PLAIN = /(?<![\w-])\d{16}(?![\w-])/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE_MOBILE = /(?<![\w-])(?:\+55\s?)?(?:\([1-9]{2}\)|[1-9]{2})\s?9\d{4}-?\d{4}(?![\w-])/g;
const PHONE_LANDLINE =
  /(?<![\w-])(?:\+55\s?)?(?:\([1-9]{2}\)|[1-9]{2})\s?[2-5]\d{3}-\d{4}(?![\w-])/g;

function maskCard(card: string): string {
  const digitCount = card.replace(/\D/g, '').length;
  let seen = 0;
  return card.replace(/\d/g, (d) => (++seen <= digitCount - 4 ? '0' : d));
}

function replacePatterns(text: string, counts: Counts): string {
  return text
    .replace(CPF_FORMATTED, (m) => {
      if (hasNonZeroDigit(m)) counts.cpf++;
      return zeroDigits(m);
    })
    .replace(CPF_MASKED_PLAIN, (m) => {
      if (hasNonZeroDigit(m)) counts.cpf++;
      return zeroDigits(m);
    })
    .replace(CPF_BARE, (m) => {
      if (!isValidCpf(m)) return m;
      counts.cpf++;
      return zeroDigits(m);
    })
    .replace(ACCOUNT_LABEL, (_, label: string, number: string) => {
      if (hasNonZeroDigit(number)) counts.account++;
      return label + zeroDigits(number);
    })
    .replace(BRANCH_LABEL, (_, label: string, number: string) => {
      if (hasNonZeroDigit(number)) counts.branch++;
      return label + zeroDigits(number);
    })
    .replace(CEP, (m) => {
      if (hasNonZeroDigit(m)) counts.cep++;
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
    .replace(PHONE_MOBILE, () => {
      counts.phone++;
      return '(00) 00000-0000';
    })
    .replace(PHONE_LANDLINE, () => {
      counts.phone++;
      return '(00) 0000-0000';
    });
}

// ---------- API ----------

export function anonymizeText(
  input: string,
  format: 'ofx' | 'csv' | 'txt',
  opts: AnonymizeOptions,
  ctx: AnonymizeContext = createContext(),
): AnonymizeResult {
  const counts = emptyCounts();
  // NFC: texto em NFD (comum em PDF) não casaria nomes acentuados
  let text = input.normalize('NFC');
  if (format === 'ofx') text = anonymizeOfxTags(text, opts.seed, counts);
  text = replaceNames(text, opts.names, counts);
  text = replaceThirdParties(text, ctx, counts);
  text = replacePatterns(text, counts);
  return { output: text, counts };
}

/**
 * Procura dados pessoais que tenham sobrado: CPF, conta, CEP, e-mail, telefone e, se
 * informados, os próprios nomes do casal. Valores zerados não contam.
 */
export function findSuspects(text: string, names: string[] = []): string[] {
  const suspects = new Set<string>();
  const add = (s: string) => suspects.add(s);
  for (const m of text.matchAll(CPF_FORMATTED)) if (hasNonZeroDigit(m[0])) add(m[0]);
  for (const m of text.matchAll(CPF_MASKED_PLAIN)) if (hasNonZeroDigit(m[0])) add(m[0]);
  for (const m of text.matchAll(CPF_BARE)) if (isValidCpf(m[0])) add(m[0]);
  for (const m of text.matchAll(ACCOUNT_LABEL)) if (hasNonZeroDigit(m[2]!)) add(m[0].trim());
  for (const m of text.matchAll(CEP)) if (hasNonZeroDigit(m[0])) add(m[0]);
  for (const m of text.matchAll(EMAIL)) {
    if (m[0].toLowerCase() !== 'pessoa@example.com') add(m[0]);
  }
  for (const m of text.matchAll(PHONE_MOBILE)) add(m[0]);
  for (const m of text.matchAll(PHONE_LANDLINE)) add(m[0]);

  const normalized = text.normalize('NFC');
  const folded = fold(normalized);
  for (const token of names.flatMap(nameTokens)) {
    for (const m of folded.matchAll(new RegExp(`\\b${escapeRegExp(token)}\\b`, 'g'))) {
      add(normalized.slice(m.index, m.index + m[0].length));
    }
  }
  return [...suspects];
}
