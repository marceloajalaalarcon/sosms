import { Moderacao } from '@/components/Moderacao';
import { Cabecalho } from '@/components/Cabecalho';

export const metadata = { title: 'Moderação', robots: { index: false, follow: false } };

export default function PaginaModeracao() {
  return (
    <div className="pagina">
      <Cabecalho icone="escudo" cor="navy" kicker="Acesso restrito · tudo fica registrado" titulo="Moderação">
        Denúncias, verificação de voluntários, avisos oficiais, bloqueios e locais.
      </Cabecalho>
      <Moderacao />
    </div>
  );
}
