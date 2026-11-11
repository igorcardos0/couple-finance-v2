import { expect, test } from 'vitest';
import { lastBusinessDay, nthBusinessDay, shiftToBusinessDay } from '@/lib/business-days';
import { holidaySet } from '@/lib/holidays';

const nat = { holidays: holidaySet([2026, 2027], 'national') };
const bank = { holidays: holidaySet([2026, 2027], 'banking') };
const clt = { ...nat, saturdayIsBusinessDay: true };

test('5º dia útil com e sem sábado', () => {
  expect(nthBusinessDay('2026-05-01', 5, clt)).toBe('2026-05-07'); // 1º/05 é sexta e feriado
  expect(nthBusinessDay('2026-05-01', 5, nat)).toBe('2026-05-08');
  expect(nthBusinessDay('2026-09-01', 5, clt)).toBe('2026-09-05');
  expect(nthBusinessDay('2026-09-01', 5, nat)).toBe('2026-09-08'); // 07/09 é segunda
  expect(nthBusinessDay('2027-01-01', 5, clt)).toBe('2027-01-07');
  expect(nthBusinessDay('2027-01-01', 5, nat)).toBe('2027-01-08');
});

test('último dia útil', () => expect(lastBusinessDay('2026-10-01', bank)).toBe('2026-10-30'));

test('vencimento que cai em feriado ou fim de semana', () => {
  expect(shiftToBusinessDay('2026-02-16', 'next_business_day', bank)).toBe('2026-02-18'); // Carnaval
  expect(shiftToBusinessDay('2026-02-16', 'next_business_day', nat)).toBe('2026-02-16');
  expect(shiftToBusinessDay('2027-03-26', 'next_business_day', nat)).toBe('2027-03-29');
  expect(shiftToBusinessDay('2027-03-26', 'previous_business_day', nat)).toBe('2027-03-25');
  expect(shiftToBusinessDay('2026-11-20', 'next_business_day', nat)).toBe('2026-11-23');
  expect(shiftToBusinessDay('2026-11-21', 'none', nat)).toBe('2026-11-21');
});

test('n inválido', () => {
  expect(() => nthBusinessDay('2026-05-01', 0, nat)).toThrow(RangeError);
  expect(() => nthBusinessDay('2026-02-01', 25, bank)).toThrow(RangeError);
});
