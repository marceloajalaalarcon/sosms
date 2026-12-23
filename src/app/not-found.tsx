import Link from 'next/link';

export default function NaoEncontrado() {
  return (
    <div className="pagina">
      <h1>Página não encontrada</h1>
      <p>Perigo agora? Ligue <a href="tel:193"><b>193</b></a>.</p>
      <div className="grade-botoes">
        <Link href="/pedir" className="botao botao-sos">Pedir ajuda</Link>
        <Link href="/" className="botao">Ver o mapa</Link>
      </div>
    </div>
  );
}
