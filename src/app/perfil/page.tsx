import { Perfil } from '@/components/Perfil';
import { Cabecalho } from '@/components/Cabecalho';

export const metadata = { title: 'Meu perfil · SOS Enchente MS', robots: { index: false, follow: false } };

export default function PaginaPerfil() {
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho icone="usuario" kicker="Voluntário" titulo="Meu perfil">Dados de contato, verificação e 2º fator.</Cabecalho>
      <Perfil />
    </div>
  );
}
