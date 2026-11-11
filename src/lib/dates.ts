/**
 * Datas civis ("YYYY-MM-DD") no fuso de São Paulo.
 * A aritmética é feita em UTC sobre a data civil, então o fuso do processo nunca interfere.
 */

export const TIMEZONE = 'America/Sao_Paulo';

/** Data civil no formato "YYYY-MM-DD". Meses são representados pelo dia 1 ("YYYY-MM-01"). */
export type CivilDate = string;

const CIVIL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function parse(date: CivilDate): { year: number; month: number; day: number } {
  const match = CIVIL_DATE.exec(date);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)) {
      return { year, month, day };
    }
  }
  throw new RangeError(`Data inválida: "${date}"`);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toUtcMs(date: CivilDate): number {
  const { year, month, day } = parse(date);
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms: number): CivilDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isValidCivilDate(value: string): boolean {
  try {
    parse(value);
    return true;
  } catch {
    return false;
  }
}

const civilFormatters = new Map<string, Intl.DateTimeFormat>();

/** Dia civil de um instante num fuso (padrão: São Paulo). */
export function toCivilDate(instant: Date, timeZone: string = TIMEZONE): CivilDate {
  let formatter = civilFormatters.get(timeZone);
  if (!formatter) {
    // en-CA formata como YYYY-MM-DD
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    civilFormatters.set(timeZone, formatter);
  }
  return formatter.format(instant);
}

/** "Hoje" em São Paulo. */
export function todayCivil(now: Date = new Date()): CivilDate {
  return toCivilDate(now);
}

/** Primeiro dia do mês da data ("YYYY-MM-01"). */
export function monthOf(date: CivilDate): CivilDate {
  parse(date);
  return `${date.slice(0, 7)}-01`;
}

export function addDays(date: CivilDate, days: number): CivilDate {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS);
}

/** Soma meses; o dia é limitado ao último dia do mês de destino (31/01 + 1 mês = 28/02). */
export function addMonths(date: CivilDate, months: number): CivilDate {
  const { year, month, day } = parse(date);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = index - targetYear * 12 + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return fromUtcMs(Date.UTC(targetYear, targetMonth - 1, targetDay));
}

/** Último dia do mês da data. */
export function lastDayOfMonth(date: CivilDate): CivilDate {
  const { year, month } = parse(date);
  return fromUtcMs(Date.UTC(year, month - 1, daysInMonth(year, month)));
}

/** Dia da semana: 0 = domingo … 6 = sábado. */
export function dayOfWeek(date: CivilDate): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  return new Date(toUtcMs(date)).getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}
