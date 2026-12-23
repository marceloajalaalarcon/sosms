'use client';
import { FONTES_OFICIAIS, type FonteOficial } from '@/lib/shared/config';
import { horaCurta, useNoticias } from './useNoticias';

export function ListaNoticias() {
  const { noticias, ultimaAtualizacao, falhou } = useNoticias(true);
  return (
    <>
      {falhou && ultimaAtualizacao && <div className="alerta">Sem atualização desde {horaCurta(ultimaAtualizacao)}.</div>}
      {noticias.length === 0 && <p>Nenhum aviso oficial no momento.</p>}
      {noticias.map((n) => (
        <article key={n.id} className="cartao">
          <p className="pequeno">
            <b>{new Date(n.publicada_em).toLocaleDateString('pt-BR')} {horaCurta(n.publicada_em)}</b> · {n.cidade} · {FONTES_OFICIAIS[n.fonte as FonteOficial] ?? n.fonte}
          </p>
          <p style={{ fontSize: '1.1rem' }}><b>{n.fonte_nome}:</b> {n.titulo}</p>
          <p className="pequeno">
            <a href={n.fonte_link} target="_blank" rel="noopener noreferrer nofollow">Ver na fonte oficial</a> · vale até {horaCurta(n.expira_em)}
          </p>
        </article>
      ))}
    </>
  );
}
