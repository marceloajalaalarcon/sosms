import Link from 'next/link';
import { Icone } from '@/components/Icone';
import { Emergencia } from '@/components/Cabecalho';

export default function NaoEncontrado() {
  return (
    <div className="pagina pagina-estreita">
      <div className="bloco estado-grande">
        <span className="cabecalho-icone c-navy" aria-hidden="true"><Icone nome="mapa" tamanho={30} /></span>
        <h1>Página não encontrada</h1>
        <p>O endereço pode ter mudado. Escolha para onde ir:</p>
        <div className="acoes-grade">
          <Link href="/pedir" className="botao botao-sos"><Icone nome="boia" /> Pedir ajuda</Link>
          <Link href="/" className="botao"><Icone nome="mapa" /> Ver o mapa</Link>
        </div>
        <Emergencia />
      </div>
    </div>
  );
}
