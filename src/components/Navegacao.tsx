'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icone, Marca, type NomeIcone } from './Icone';

// Celular: 5 botões fixos embaixo (SOS no meio). PC: barra no topo — escondida nas telas
// de mapa (.app), onde o painel lateral já traz a marca e os links.
const ITENS: { href: string; rotulo: string; icone: NomeIcone; sos?: boolean }[] = [
  { href: '/', rotulo: 'Mapa', icone: 'mapa' },
  { href: '/abrigos', rotulo: 'Abrigos', icone: 'casa' },
  { href: '/pedir', rotulo: 'Pedir ajuda', icone: 'sos', sos: true },
  { href: '/noticias', rotulo: 'Avisos', icone: 'jornal' },
  { href: '/ajudar', rotulo: 'Ajudar', icone: 'coracao' },
];

export function Navegacao() {
  const caminho = usePathname();
  return (
    <nav className="nav" aria-label="Navegação principal">
      <span className="nav-marca"><Marca /></span>
      {ITENS.map((i) => {
        const ativo = i.href === '/' ? caminho === '/' : caminho.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`nav-item ${i.sos ? 'nav-sos' : ''}`} aria-current={ativo ? 'page' : undefined} prefetch={i.sos}>
            <span className={i.sos ? 'nav-bolha' : undefined}><Icone nome={i.icone} tamanho={i.sos ? 22 : 21} traco={i.sos ? 2.5 : 2.2} /></span>
            <span>{i.rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}
