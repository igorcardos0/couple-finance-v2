import {
  ArrowLeftRight,
  ClipboardList,
  Ellipsis,
  House,
  Inbox,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: '/' | '/transacoes' | '/a-classificar' | '/planejamento' | '/mais';
  label: string;
  icon: LucideIcon;
  /** Contador exibido junto ao item (ex.: itens a classificar). */
  badge?: number;
}

/** Seções da navegação principal, na ordem da especificação (4.1). */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Início', icon: House },
  { href: '/transacoes', label: 'Transações', icon: ArrowLeftRight },
  { href: '/a-classificar', label: 'A classificar', icon: Inbox },
  { href: '/planejamento', label: 'Planejamento', icon: ClipboardList },
  { href: '/mais', label: 'Mais', icon: Ellipsis },
];

/** "/" só fica ativo na raiz; as demais seções valem também para as subpáginas. */
export function isActive(pathname: string, href: NavItem['href']): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}
