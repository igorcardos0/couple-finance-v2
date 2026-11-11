import type { LucideIcon } from 'lucide-react';
import { EmptyState } from './empty-state';

/** Conteúdo provisório das seções até cada uma ganhar sua fase. */
export function SectionPlaceholder({ title, icon }: { title: string; icon: LucideIcon }) {
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
      <EmptyState
        icon={icon}
        title="Em construção"
        description="Esta tela chega numa próxima fase."
      />
    </>
  );
}
