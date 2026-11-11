import { addDays, type CivilDate } from './dates';

/**
 * Feriados brasileiros.
 * - Nacional: feriados nacionais por lei (vale para o prazo de salário da CLT).
 * - Bancário: o nacional + Carnaval (segunda e terça) e Corpus Christi, dias sem expediente
 *   bancário (vale para vencimentos).
 */

function assertYear(year: number): void {
  if (!Number.isInteger(year) || year < 1583 || year > 9999) {
    throw new RangeError(`Ano inválido: ${year}`);
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Domingo de Páscoa (algoritmo gregoriano anônimo de Meeus/Jones/Butcher). */
export function easterSunday(year: number): CivilDate {
  assertYear(year);
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function nationalHolidays(year: number): CivilDate[] {
  assertYear(year);
  const fixed = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '12-25'];
  // Dia Nacional de Zumbi e da Consciência Negra: feriado nacional a partir de 2024 (Lei 14.759/2023).
  if (year >= 2024) fixed.push('11-20');
  const goodFriday = addDays(easterSunday(year), -2);
  return [...fixed.map((md) => `${year}-${md}`), goodFriday].sort();
}

export function bankingHolidays(year: number): CivilDate[] {
  const easter = easterSunday(year);
  const extra = [addDays(easter, -48), addDays(easter, -47), addDays(easter, 60)];
  return [...nationalHolidays(year), ...extra].sort();
}

/** Consulta de feriados usada pelo cálculo de dias úteis. */
export interface HolidayLookup {
  has(date: CivilDate): boolean;
}

type Calendar = 'national' | 'banking';

const sourceFor = (calendar: Calendar) =>
  calendar === 'banking' ? bankingHolidays : nationalHolidays;
const yearOf = (date: CivilDate) => Number(date.slice(0, 4));

/**
 * Feriados de anos fixos. Consultar uma data de outro ano lança erro (em vez de tratá-la
 * como dia útil em silêncio). Para jobs que olham meses à frente, use `holidayCalendar`.
 */
export function holidaySet(
  years: number[],
  calendar: Calendar,
  extra: CivilDate[] = [],
): HolidayLookup {
  const covered = new Set(years);
  const dates = new Set([...years.flatMap((y) => sourceFor(calendar)(y)), ...extra]);
  return {
    has(date) {
      if (!covered.has(yearOf(date))) {
        throw new RangeError(`Feriados de ${yearOf(date)} não carregados (use holidayCalendar)`);
      }
      return dates.has(date);
    },
  };
}

/** Feriados de qualquer ano, calculados sob demanda (e guardados por ano). */
export function holidayCalendar(calendar: Calendar, extra: CivilDate[] = []): HolidayLookup {
  const extras = new Set(extra);
  const byYear = new Map<number, Set<CivilDate>>();
  return {
    has(date) {
      if (extras.has(date)) return true;
      const year = yearOf(date);
      let dates = byYear.get(year);
      if (!dates) {
        dates = new Set(sourceFor(calendar)(year));
        byYear.set(year, dates);
      }
      return dates.has(date);
    },
  };
}
