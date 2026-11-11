import { ClipboardList } from 'lucide-react';
import type { Metadata } from 'next';
import { SectionPlaceholder } from '@/components/app/section-placeholder';

export const metadata: Metadata = { title: 'Planejamento' };

export default function PlanejamentoPage() {
  return <SectionPlaceholder title="Planejamento" icon={ClipboardList} />;
}
