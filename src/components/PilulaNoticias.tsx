'use client';
// Avisos OFICIAIS numa linha só, sobre o mapa. Gira a cada 8 s; para com o mouse em cima,
// com a lista aberta, com a aba escondida e com "reduzir movimento". Toque abre a lista.
// O link da fonte vem do banco já validado (só https), e o texto é renderizado como texto.
import { useEffect, useRef, useState } from 'react';
import { Icone } from './Icone';
import { horaCurta, type Noticia } from './useNoticias';

const ESCONDER_POR_MS = 60 * 60 * 1000;
const CHAVE = 'sos-avisos-fechados-ate'; // só preferência de tela, nada sensível

export function PilulaNoticias({ noticias, ultimaAtualizacao, falhou }: { noticias: Noticia[]; ultimaAtualizacao: string | null; falhou: boolean }) {
  const [i, setI] = useState(0);
  const [aberta, setAberta] = useState(false);
  const [sobre, setSobre] = useState(false);
  const [sumindo, setSumindo] = useState(false);
  const [parada, setParada] = useState(false);
  const [fechada, setFechada] = useState(true);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFechada(Date.now() < Number(localStorage.getItem(CHAVE) ?? 0));
    setParada(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);

  useEffect(() => {
    if (parada || aberta || sobre || noticias.length < 2) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      setSumindo(true);
      setTimeout(() => {
        setI((x) => (x + 1) % noticias.length);
        setSumindo(false);
      }, 350);
    }, 8000);
    return () => clearInterval(t);
  }, [parada, aberta, sobre, noticias.length]);

  useEffect(() => {
    if (!aberta) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberta(false);
    const fora = (e: PointerEvent) => raiz.current && !raiz.current.contains(e.target as Node) && setAberta(false);
    window.addEventListener('keydown', esc);
    window.addEventListener('pointerdown', fora);
    return () => {
      window.removeEventListener('keydown', esc);
      window.removeEventListener('pointerdown', fora);
    };
  }, [aberta]);

  if (fechada) return null;
  const n = noticias.length ? noticias[i % noticias.length] : null;
  const atrasado = falhou && ultimaAtualizacao;

  return (
    <div ref={raiz}>
      <button
        type="button"
        className="pilula"
        aria-expanded={aberta}
        aria-controls="gaveta-avisos"
        onClick={() => setAberta((v) => !v)}
        onMouseEnter={() => setSobre(true)}
        onMouseLeave={() => setSobre(false)}
      >
        <span className={`ponto-vivo ${atrasado ? 'parado' : ''}`} aria-hidden="true" />
        <span className="ao-vivo">{atrasado ? `SEM ATUALIZAÇÃO DESDE ${horaCurta(ultimaAtualizacao)}` : 'AVISO OFICIAL'}</span>
        <span className={`pilula-texto ${sumindo ? 'sumindo' : ''}`} aria-live={parada ? 'off' : 'polite'}>
          {n ? `${horaCurta(n.publicada_em)} · ${n.fonte_nome}: ${n.titulo}` : 'Nenhum aviso oficial no momento.'}
        </span>
        <span className="seta"><Icone nome="seta" tamanho={16} traco={2.6} /></span>
      </button>

      {aberta && (
        <div className="gaveta" id="gaveta-avisos" role="region" aria-label="Avisos oficiais">
          <header>
            <span className={`ponto-vivo ${atrasado ? 'parado' : ''}`} aria-hidden="true" />
            <h2>Avisos oficiais</h2>
            <span className="pequeno">{ultimaAtualizacao ? `atualizado ${horaCurta(ultimaAtualizacao)}` : 'carregando…'}</span>
          </header>
          {noticias.length === 0 && <p className="pequeno" style={{ padding: '4px 12px' }}>Nenhum aviso oficial no momento.</p>}
          {noticias.map((x) => (
            <a key={x.id} className="noticia" href={x.fonte_link} target="_blank" rel="noopener noreferrer nofollow">
              <time dateTime={x.publicada_em}>{horaCurta(x.publicada_em)}</time>
              <span>
                <b>{x.titulo}</b>
                <small>{x.fonte_nome} · {x.cidade} · abrir fonte</small>
              </span>
            </a>
          ))}
          <div className="gaveta-rodape">
            <span>Só fonte oficial, com hora e link. Aviso vencido some sozinho.</span>
            <button
              type="button"
              onClick={() => {
                localStorage.setItem(CHAVE, String(Date.now() + ESCONDER_POR_MS));
                setFechada(true);
              }}
            >
              Esconder por 1 h
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
