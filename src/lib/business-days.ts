import { addDays, type CivilDate, dayOfWeek, lastDayOfMonth, monthOf } from './dates';
import type { HolidayLookup } from './holidays';

export interface BusinessDayOptions {
  /** `holidayCalendar(...)` para qualquer ano; `holidaySet(...)` para anos fixos. */
  holidays: HolidayLookup;
  /** Na contagem do prazo de salário (CLT), o sábado conta como dia útil. */
  saturdayIsBusinessDay?: boolean;
}

export function isBusinessDay(date: CivilDate, opts: BusinessDayOptions): boolean {
  const dow = dayOfWeek(date);
  if (dow === 0) return false;
  if (dow === 6 && !opts.saturdayIsBusinessDay) return false;
  return !opts.holidays.has(date);
}

/** N-ésimo dia útil do mês da data informada. */
export function nthBusinessDay(
  anyDayOfMonth: CivilDate,
  n: number,
  opts: BusinessDayOptions,
): CivilDate {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`Posição de dia útil inválida: ${n}`);
  const first = monthOf(anyDayOfMonth);
  let count = 0;
  for (let date = first; monthOf(date) === first; date = addDays(date, 1)) {
    if (isBusinessDay(date, opts) && ++count === n) return date;
  }
  throw new RangeError(`O mês de ${first} não tem ${n} dias úteis`);
}

/** Último dia útil do mês da data informada. */
export function lastBusinessDay(anyDayOfMonth: CivilDate, opts: BusinessDayOptions): CivilDate {
  const first = monthOf(anyDayOfMonth);
  for (let date = lastDayOfMonth(first); monthOf(date) === first; date = addDays(date, -1)) {
    if (isBusinessDay(date, opts)) return date;
  }
  throw new RangeError(`O mês de ${first} não tem dia útil`);
}

/** Move uma data que cai em fim de semana ou feriado para o dia útil seguinte ou anterior. */
export function shiftToBusinessDay(
  date: CivilDate,
  rule: 'none' | 'next_business_day' | 'previous_business_day',
  opts: BusinessDayOptions,
): CivilDate {
  if (rule === 'none') return date;
  const step = rule === 'next_business_day' ? 1 : -1;
  let current = date;
  // Nenhum período real sem dia útil passa de duas semanas; o limite evita laço infinito.
  for (let i = 0; i < 31; i++) {
    if (isBusinessDay(current, opts)) return current;
    current = addDays(current, step);
  }
  throw new RangeError(`Nenhum dia útil encontrado perto de ${date}`);
}
