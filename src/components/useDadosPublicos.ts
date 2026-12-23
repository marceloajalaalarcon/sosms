'use client';
import { useEffect, useState } from 'react';
import type { PedidoMapa } from '@/lib/shared/prioridade';
import { ouvirVersoes, ultimaRespostaEm } from '@/lib/cliente/versao';
import type { Abrigo, Bloqueio, PontoDoacao } from './mapa/Mapa';

const com = (rota: string, v?: string) => (v ? `${rota}?v=${encodeURIComponent(v)}` : rota);

/**
 * Pedidos, abrigos, pontos e bloqueios para o público. Atualiza em SEGUNDOS: a vigia de
 * versão (lib/cliente/versao) avisa o que mudou e só aquela lista é baixada de novo.
 * Se a vigia ficar fora do ar, cai para busca direta a cada 20 s.
 */
export function useDadosPublicos(comPedidos = true) {
  const [pedidos, setPedidos] = useState<PedidoMapa[]>([]);
  const [abrigos, setAbrigos] = useState<Abrigo[]>([]);
  const [pontos, setPontos] = useState<PontoDoacao[]>([]);
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([]);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    const ok = () => {
      if (!vivo) return;
      setFalhou(false);
      setAtualizadoEm(new Date().toISOString());
    };
    const erro = () => vivo && setFalhou(true);

    const buscarMapa = async (v?: string) => {
      try {
        const r = await fetch(com('/api/publico/mapa', v), { signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error();
        const p = await r.json();
        if (!vivo) return;
        setPedidos(p.pedidos);
        ok();
      } catch {
        erro();
      }
    };
    const buscarCamadas = async (v?: string) => {
      try {
        const r = await fetch(com('/api/publico/camadas', v), { signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error();
        const c = await r.json();
        if (!vivo) return;
        setAbrigos(c.abrigos);
        setPontos(c.pontos);
        setBloqueios(c.bloqueios);
        ok();
      } catch {
        erro();
      }
    };
    const tudo = () => Promise.all([comPedidos ? buscarMapa() : null, buscarCamadas()]);

    const parar = ouvirVersoes((v, mudou) => {
      if (comPedidos && mudou.has('mapa')) buscarMapa(v.mapa);
      if (mudou.has('camadas')) buscarCamadas(v.camadas);
      if (!mudou.size) ok(); // conferido agora: nada mudou
    });

    // Reserva: vigia sem responder há 15 s (ou nunca) → busca direto.
    const reserva = setInterval(() => {
      if (!document.hidden && Date.now() - ultimaRespostaEm() > 15000) tudo();
    }, 20000);
    const inicio = setTimeout(() => ultimaRespostaEm() === 0 && tudo(), 3000);

    return () => {
      vivo = false;
      parar();
      clearInterval(reserva);
      clearTimeout(inicio);
    };
  }, [comPedidos]);

  return { pedidos, abrigos, pontos, bloqueios, atualizadoEm, falhou };
}
