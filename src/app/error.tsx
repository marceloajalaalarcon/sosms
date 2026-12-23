'use client';
// Erro genérico: nada de stack, SQL ou nome de arquivo na tela. O digest é só uma referência.
import Link from 'next/link';

export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="pagina">
      <h1>Algo deu errado</h1>
      <p>Tente de novo. Se for emergência, ligue <a href="tel:193"><b>193</b></a>.</p>
      {error.digest && <p className="pequeno">Referência: {error.digest.slice(0, 10)}</p>}
      <div className="grade-botoes">
        <button className="botao botao-azul" onClick={reset}>Tentar de novo</button>
        <Link href="/" className="botao">Voltar ao mapa</Link>
      </div>
    </div>
  );
}
