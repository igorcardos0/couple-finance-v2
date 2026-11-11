import { expect, test } from 'vitest';
import { bankingHolidays, easterSunday, holidaySet, nationalHolidays } from '@/lib/holidays';

test('Páscoa', () => {
  expect(easterSunday(2025)).toBe('2025-04-20');
  expect(easterSunday(2026)).toBe('2026-04-05');
  expect(easterSunday(2027)).toBe('2027-03-28');
});

test('feriados nacionais 2026 e 2027', () => {
  expect(nationalHolidays(2026)).toEqual([
    '2026-01-01',
    '2026-04-03',
    '2026-04-21',
    '2026-05-01',
    '2026-09-07',
    '2026-10-12',
    '2026-11-02',
    '2026-11-15',
    '2026-11-20',
    '2026-12-25',
  ]);
  expect(nationalHolidays(2027)).toEqual([
    '2027-01-01',
    '2027-03-26',
    '2027-04-21',
    '2027-05-01',
    '2027-09-07',
    '2027-10-12',
    '2027-11-02',
    '2027-11-15',
    '2027-11-20',
    '2027-12-25',
  ]);
});

test('calendário bancário soma Carnaval e Corpus Christi', () => {
  const extra = (y: number) => bankingHolidays(y).filter((d) => !nationalHolidays(y).includes(d));
  expect(extra(2026)).toEqual(['2026-02-16', '2026-02-17', '2026-06-04']);
  expect(extra(2027)).toEqual(['2027-02-08', '2027-02-09', '2027-05-27']);
});

test('feriado municipal extra entra no conjunto', () => {
  const set = holidaySet([2026], 'national', ['2026-01-25']);
  expect(set.has('2026-01-25')).toBe(true);
  expect(set.has('2026-11-20')).toBe(true);
});
