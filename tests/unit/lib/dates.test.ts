import { expect, test } from 'vitest';
import {
  addDays,
  addMonths,
  dayOfWeek,
  isValidCivilDate,
  monthOf,
  toCivilDate,
  todayCivil,
} from '@/lib/dates';

test('dia civil de São Paulo, não de UTC', () => {
  expect(toCivilDate(new Date('2026-11-12T02:30:00Z'))).toBe('2026-11-11');
  expect(toCivilDate(new Date('2026-11-12T03:00:00Z'))).toBe('2026-11-12');
  expect(todayCivil(new Date('2026-12-31T23:59:00-03:00'))).toBe('2026-12-31');
});

test('aritmética de datas civis', () => {
  expect(monthOf('2026-11-23')).toBe('2026-11-01');
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
  expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(dayOfWeek('2026-11-20')).toBe(5);
  expect(isValidCivilDate('2026-02-29')).toBe(false);
  expect(isValidCivilDate('2028-02-29')).toBe(true);
  expect(isValidCivilDate('2026-13-01')).toBe(false);
});

test('data civil inválida é rejeitada', () => {
  expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
});
