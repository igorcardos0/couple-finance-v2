import { Ellipsis } from 'lucide-react';
import type { Metadata } from 'next';
import { SectionPlaceholder } from '@/components/app/section-placeholder';

export const metadata: Metadata = { title: 'Mais' };

export default function MaisPage() {
  return <SectionPlaceholder title="Mais" icon={Ellipsis} />;
}
