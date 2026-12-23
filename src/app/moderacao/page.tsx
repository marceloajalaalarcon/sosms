import { Moderacao } from '@/components/Moderacao';

export const metadata = { title: 'Moderação', robots: { index: false, follow: false } };

export default function PaginaModeracao() {
  return (
    <div className="pagina">
      <h1>Moderação</h1>
      <Moderacao />
    </div>
  );
}
