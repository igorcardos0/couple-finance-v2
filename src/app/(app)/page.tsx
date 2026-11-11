import { House } from 'lucide-react';
import type { Metadata } from 'next';
import { SectionPlaceholder } from '@/components/app/section-placeholder';

export const metadata: Metadata = { title: 'Início' };

export default function InicioPage() {
  return <SectionPlaceholder title="Início" icon={House} />;
}
