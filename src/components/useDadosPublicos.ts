'use client';
import { useEffect, useState } from 'react';
import type { PedidoMapa } from '@/lib/shared/prioridade';
import type { Abrigo, Bloqueio, PontoDoacao } from './mapa/Mapa';

/** Atualização LEVE para o público (rota com cache de CDN), pausada com a aba escondida. */
export function useDadosPublicos(comPedidos = true) {
  const [pedidos, setPedidos] = useState<PedidoMapa[]>([]);
  const [abrigos, setAbrigos] = useState<Abrigo[]>([]);
  const [pontos, setPontos] = useState<PontoDoacao[]>([]);
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([]);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    const buscar = async () => {
      if (document.hidden) return;
      try {
        const [rp, rc] = await Promise.all([
          comPedidos ? fetch('/api/publico/mapa', { signal: AbortSignal.timeout(12000) }) : Promise.resolve(null),
          fetch('/api/publico/camadas', { signal: AbortSignal.timeout(12000) }),
        ]);
        if ((rp && !rp.ok) || !rc.ok) throw new Error();
        const c = await rc.json();
        if (!vivo) return;
        if (rp) {
          const p = await rp.json();
          setPedidos(p.pedidos);
          setAtualizadoEm(p.geradoEm);
        } else setAtualizadoEm(c.geradoEm);
        setAbrigos(c.abrigos);
        setPontos(c.pontos);
        setBloqueios(c.bloqueios);
        setFalhou(false);
      } catch {
        if (vivo) setFalhou(true);
      }
    };
    buscar();
    const t = setInterval(buscar, 60000);
    const volta = () => !document.hidden && buscar();
    document.addEventListener('visibilitychange', volta);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', volta);
    };
  }, [comPedidos]);

  return { pedidos, abrigos, pontos, bloqueios, atualizadoEm, falhou };
}
