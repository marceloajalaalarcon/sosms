'use client';
import { useEffect, useState } from 'react';
import { ouvirVersoes, ultimaRespostaEm } from '@/lib/cliente/versao';

export type Noticia = { id: string; titulo: string; cidade: string; fonte: string; fonte_nome: string; fonte_link: string; publicada_em: string; expira_em: string };

export const horaCurta = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/**
 * Avisos oficiais. Aviso novo aparece em segundos (vigia de versão); a lista só é baixada
 * quando muda. `intervaloReservaMs`: busca direta se a vigia ficar fora do ar.
 */
export function useNoticias(ativo = true, intervaloReservaMs = 20000) {
  const [noticias, setNoticias] = useState<Noticia[]>([]);
  const [ultimaAtualizacao, setUltima] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const buscar = async (v?: string) => {
      try {
        const r = await fetch(v ? `/api/publico/noticias?v=${encodeURIComponent(v)}` : '/api/publico/noticias', { signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error();
        const j = await r.json();
        if (!vivo) return;
        // Notícia vencida some sozinha, mesmo se o cache de borda ainda a trouxer.
        setNoticias((j.noticias as Noticia[]).filter((n) => new Date(n.expira_em).getTime() > Date.now()));
        setUltima(new Date().toISOString());
        setFalhou(false);
      } catch {
        if (vivo) setFalhou(true);
      }
    };

    const parar = ouvirVersoes((v, mudou) => {
      if (mudou.has('noticias')) buscar(v.noticias);
      else if (vivo) {
        setUltima(new Date().toISOString());
        setNoticias((l) => l.filter((n) => new Date(n.expira_em).getTime() > Date.now()));
      }
    });
    const reserva = setInterval(() => {
      if (!document.hidden && Date.now() - ultimaRespostaEm() > 15000) buscar();
    }, intervaloReservaMs);
    const inicio = setTimeout(() => ultimaRespostaEm() === 0 && buscar(), 3000);

    return () => {
      vivo = false;
      parar();
      clearInterval(reserva);
      clearTimeout(inicio);
    };
  }, [ativo, intervaloReservaMs]);

  return { noticias, setNoticias, ultimaAtualizacao, falhou };
}
