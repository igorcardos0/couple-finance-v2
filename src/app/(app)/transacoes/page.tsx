import { ArrowLeftRight } from 'lucide-react';
import type { Metadata } from 'next';
import { SectionPlaceholder } from '@/components/app/section-placeholder';

export const metadata: Metadata = { title: 'Transações' };

export default function TransacoesPage() {
  return <SectionPlaceholder title="Transações" icon={ArrowLeftRight} />;
}
