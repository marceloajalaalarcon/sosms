'use client';
// Faixa fina de avisos OFICIAIS, só na tela de Abrigos (no mapa e no painel vira a pílula).
// Público: busca leve a cada 60 s numa rota com cache de CDN (não abre conexão Realtime,
// para não gastar a cota de 200 conexões simultâneas do plano grátis).
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useNoticias, horaCurta } from './useNoticias';
import { Icone } from './Icone';

const ESCONDER_POR_MS = 60 * 60 * 1000;

export function FaixaNoticias() {
  const caminho = usePathname();
  // Só em Abrigos. No mapa e no painel os avisos já ficam na pílula; nas demais telas
  // (pedir, meu pedido, entrar…) uma faixa a mais só disputa atenção. "Avisos" está no menu.
  const oculta = !caminho.startsWith('/abrigos');
  const { noticias, ultimaAtualizacao, falhou } = useNoticias(!oculta);
  const [indice, setIndice] = useState(0);
  const [fechada, setFechada] = useState(true);
  const [parada, setParada] = useState(false);

  useEffect(() => {
    const ate = Number(localStorage.getItem('sos-faixa-fechada-ate') ?? 0);
    setFechada(Date.now() < ate);
    setParada(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (parada || noticias.length < 2) return;
    const t = setInterval(() => setIndice((i) => (i + 1) % noticias.length), 8000);
    return () => clearInterval(t);
  }, [parada, noticias.length]);

  if (oculta || fechada) return null;
  const n = noticias[indice % Math.max(1, noticias.length)];

  return (
    <div className="faixa" role="region" aria-label="Avisos oficiais" aria-live={parada ? 'off' : 'polite'}>
      <span className="ponto-vivo" aria-hidden="true" />
      <Link href="/noticias" className="faixa-texto">
        {n ? (
          <>
            <b>{horaCurta(n.publicada_em)}</b> · {n.cidade} · <b>{n.fonte_nome}</b>: {n.titulo}
          </>
        ) : (
          <>Nenhum aviso oficial no momento.</>
        )}
        {falhou && ultimaAtualizacao && <span className="faixa-atraso"> · sem atualização desde {horaCurta(ultimaAtualizacao)}</span>}
      </Link>
      {parada && noticias.length > 1 && (
        <button type="button" className="faixa-botao" aria-label="Próximo aviso" onClick={() => setIndice((i) => (i + 1) % noticias.length)}>›</button>
      )}
      <button
        type="button"
        className="faixa-botao"
        aria-label="Esconder avisos por 1 hora"
        onClick={() => {
          localStorage.setItem('sos-faixa-fechada-ate', String(Date.now() + ESCONDER_POR_MS));
          setFechada(true);
        }}
      >
        <Icone nome="x" tamanho={16} />
      </button>
    </div>
  );
}
