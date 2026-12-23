'use client';
import { useEffect, useState } from 'react';

export type Noticia = { id: string; titulo: string; cidade: string; fonte: string; fonte_nome: string; fonte_link: string; publicada_em: string; expira_em: string };

export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Busca leve com pausa automática quando a aba está escondida. */
export function useNoticias(ativo = true, intervaloMs = 60000) {
  const [noticias, setNoticias] = useState<Noticia[]>([]);
  const [ultimaAtualizacao, setUltima] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (!ativo) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let vivo = true;
    const buscar = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch('/api/publico/noticias', { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error();
        const j = await r.json();
        if (!vivo) return;
        // Notícia vencida some sozinha, mesmo se o cache de borda ainda a trouxer.
        setNoticias((j.noticias as Noticia[]).filter((n) => new Date(n.expira_em).getTime() > Date.now()));
        setUltima(j.geradoEm);
        setFalhou(false);
      } catch {
        if (vivo) setFalhou(true);
      }
    };
    const ciclo = async () => {
      await buscar();
      if (vivo) t = setTimeout(ciclo, intervaloMs);
    };
    ciclo();
    const aoVoltar = () => !document.hidden && buscar();
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      vivo = false;
      clearTimeout(t);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [ativo, intervaloMs]);

  return { noticias, setNoticias, ultimaAtualizacao, falhou };
}
