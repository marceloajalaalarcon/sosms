'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITENS = [
  { href: '/', rotulo: 'Mapa', icone: '🗺️' },
  { href: '/pedir', rotulo: 'Pedir ajuda', icone: '🆘', destaque: true },
  { href: '/ajudar', rotulo: 'Ajudar', icone: '🤝' },
  { href: '/abrigos', rotulo: 'Abrigos', icone: '🏠' },
];

/** 4 botões grandes fixos embaixo (celular) / no topo (PC). Sem menu escondido. */
export function Navegacao() {
  const caminho = usePathname();
  return (
    <nav className="nav" aria-label="Navegação principal">
      {ITENS.map((i) => {
        const ativo = i.href === '/' ? caminho === '/' : caminho.startsWith(i.href);
        return (
          <Link key={i.href} href={i.href} className={`nav-item ${i.destaque ? 'nav-sos' : ''} ${ativo ? 'ativo' : ''}`} aria-current={ativo ? 'page' : undefined} prefetch={i.href === '/pedir'}>
            <span aria-hidden="true" className="nav-icone">{i.icone}</span>
            <span>{i.rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}
