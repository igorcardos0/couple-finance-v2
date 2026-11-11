import type { ReactNode } from 'react';
import { BottomNav } from './bottom-nav';
import { SidebarNav } from './sidebar-nav';

/**
 * Casca do app: lateral no desktop, barra inferior no celular.
 * No celular o <main> reserva espaço para a barra (3,5 rem + área segura do iPhone + folga).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <SidebarNav />
      <main className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-8 lg:pl-60">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 lg:px-8">{children}</div>
      </main>
      <BottomNav />
    </div>
  );
}
