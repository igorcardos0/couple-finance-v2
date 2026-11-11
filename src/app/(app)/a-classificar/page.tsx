import { Inbox } from 'lucide-react';
import type { Metadata } from 'next';
import { SectionPlaceholder } from '@/components/app/section-placeholder';

export const metadata: Metadata = { title: 'A classificar' };

export default function AClassificarPage() {
  return <SectionPlaceholder title="A classificar" icon={Inbox} />;
}
