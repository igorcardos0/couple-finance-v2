import { expect, test } from 'vitest';
import { nthBusinessDay } from '@/lib/business-days';
import { holidayCalendar, holidaySet } from '@/lib/holidays';

test('conjunto fixo de anos falha alto fora dos anos informados (antes: silêncio)', () => {
  const holidays = holidaySet([2026, 2027], 'national');
  expect(() => nthBusinessDay('2028-01-01', 5, { holidays })).toThrow(RangeError);
});

test('calendário sob demanda cobre qualquer ano, inclusive na virada', () => {
  const holidays = holidayCalendar('national');
  // 1º/01/2028 é sábado e feriado; sem sábado: 3, 4, 5, 6, 7
  expect(nthBusinessDay('2028-01-01', 5, { holidays })).toBe('2028-01-07');
  expect(holidays.has('2031-11-20')).toBe(true);
});

test('calendário sob demanda aceita feriados extras', () => {
  const holidays = holidayCalendar('banking', ['2028-01-25']);
  expect(holidays.has('2028-01-25')).toBe(true);
  expect(holidays.has('2028-02-29')).toBe(true); // Carnaval de 2028 (terça)
});
