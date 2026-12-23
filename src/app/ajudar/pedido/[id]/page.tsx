import { notFound } from 'next/navigation';
import { Atendimento } from '@/components/Atendimento';
import { uuid } from '@/lib/shared/validacao';

export const metadata = { title: 'Atendimento · SOS Enchente MS', robots: { index: false, follow: false } };

export default async function PaginaAtendimento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  return <Atendimento id={id} />;
}
