import { expect, test } from 'vitest';

test('testes rodam em UTC para expor uso de hora local', () => {
  expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(0);
});
