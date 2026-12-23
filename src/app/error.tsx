'use client';
// Erro genérico: nada de stack, SQL ou nome de arquivo na tela. O digest é só uma referência.
import Link from 'next/link';
import { Icone } from '@/components/Icone';
import { Emergencia } from '@/components/Cabecalho';

export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="pagina pagina-estreita">
      <div className="bloco estado-grande">
        <span className="cabecalho-icone c-red" aria-hidden="true"><Icone nome="alerta" tamanho={30} /></span>
        <h1>Algo deu errado</h1>
        <p>Tente de novo em alguns segundos.{error.digest && <><br /><small>Referência: {error.digest.slice(0, 10)}</small></>}</p>
        <div className="acoes-grade">
          <button className="botao botao-azul" onClick={reset}>Tentar de novo</button>
          <Link href="/" className="botao">Voltar ao mapa</Link>
        </div>
        <Emergencia />
      </div>
    </div>
  );
}
