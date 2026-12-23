'use client';
import Link from 'next/link';
import { MapaDinamico } from './mapa/MapaDinamico';
import { useDadosPublicos } from './useDadosPublicos';
import { COR_NIVEL, COR_STATUS } from '@/lib/shared/prioridade';

export function MapaPublico() {
  const d = useDadosPublicos(true);
  return (
    <div className="tela-mapa">
      <MapaDinamico pedidos={d.pedidos} abrigos={d.abrigos} pontos={d.pontos} bloqueios={d.bloqueios} />
      <div className="legenda" aria-label="Legenda">
        <span><i className="bolinha" style={{ background: COR_NIVEL[3] }} />Urgente / muito tempo</span>
        <span><i className="bolinha" style={{ background: COR_NIVEL[2] }} />Atenção</span>
        <span><i className="bolinha" style={{ background: COR_NIVEL[1] }} />Recente</span>
        <span><i className="bolinha" style={{ background: COR_STATUS.em_atendimento }} />Alguém indo</span>
        <span><i className="bolinha" style={{ background: '#00a651' }} />Abrigo</span>
        <span><i className="bolinha" style={{ background: '#7b2cbf' }} />Doação</span>
        <span><i className="bolinha" style={{ background: '#111' }} />Bloqueio</span>
        <span className="pequeno">Pontos deslocados 200–500 m</span>
        {d.falhou && d.atualizadoEm && <b>Sem atualização desde {new Date(d.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b>}
      </div>
      <Link href="/pedir" className="botao botao-sos sos-flutuante">🆘 PEDIR AJUDA</Link>
    </div>
  );
}
