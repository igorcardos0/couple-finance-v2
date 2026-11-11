import { expect, test } from 'vitest';
import { isActive, NAV_ITEMS } from '@/components/app/nav-items';

test('itens da navegação na ordem e com os rótulos da especificação', () => {
  expect(NAV_ITEMS.map((i) => [i.href, i.label])).toEqual([
    ['/', 'Início'],
    ['/transacoes', 'Transações'],
    ['/a-classificar', 'A classificar'],
    ['/planejamento', 'Planejamento'],
    ['/mais', 'Mais'],
  ]);
});

test('Início só fica ativo na raiz; as outras seções valem para as subpáginas', () => {
  expect(isActive('/', '/')).toBe(true);
  expect(isActive('/transacoes', '/')).toBe(false);
  expect(isActive('/transacoes', '/transacoes')).toBe(true);
  expect(isActive('/transacoes/abc', '/transacoes')).toBe(true);
  expect(isActive('/transacoes-antigas', '/transacoes')).toBe(false);
  expect(isActive('/mais/contas', '/mais')).toBe(true);
});
