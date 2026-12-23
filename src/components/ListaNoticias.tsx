'use client';
import { FONTES_OFICIAIS, type FonteOficial } from '@/lib/shared/config';
import { horaCurta, useNoticias } from './useNoticias';
import { Icone } from './Icone';

export function ListaNoticias() {
  const { noticias, ultimaAtualizacao, falhou } = useNoticias(true);
  return (
    <section className="bloco">
      <div className="bloco-topo">
        <h2><span className={`ponto-vivo ${falhou ? 'parado' : ''}`} aria-hidden="true" />Agora</h2>
        <span className="pequeno">{ultimaAtualizacao ? `${falhou ? 'sem atualização desde' : 'atualizado'} ${horaCurta(ultimaAtualizacao)}` : 'carregando…'}</span>
      </div>
      {noticias.length === 0 && <div className="vazio">Nenhum aviso oficial no momento.</div>}
      {noticias.map((n) => (
        <article key={n.id} className="aviso-item">
          <time dateTime={n.publicada_em}>{horaCurta(n.publicada_em)}<small>{new Date(n.publicada_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</small></time>
          <div>
            <h3>{n.titulo}</h3>
            <p>{n.fonte_nome} · {FONTES_OFICIAIS[n.fonte as FonteOficial] ?? n.fonte} · {n.cidade} · vale até {horaCurta(n.expira_em)}</p>
            <a className="com-icone" style={{ marginTop: 6, fontSize: 13.5 }} href={n.fonte_link} target="_blank" rel="noopener noreferrer nofollow">Ver na fonte oficial <Icone nome="externo" tamanho={14} /></a>
          </div>
        </article>
      ))}
    </section>
  );
}
