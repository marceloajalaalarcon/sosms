import { Entrar } from '@/components/Entrar';
import { Cabecalho } from '@/components/Cabecalho';

export const metadata = { title: 'Entrar · SOS Enchente MS', robots: { index: false, follow: false } };

export default function PaginaEntrar() {
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho icone="coracao" kicker="Voluntários" titulo="Entrar para ajudar">
        Cada voluntário tem a própria conta: é ela que registra quem viu o endereço de cada família.
      </Cabecalho>
      <Entrar />
    </div>
  );
}
