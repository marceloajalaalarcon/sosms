'use client';
// Cartão da fila. Só campos PÚBLICOS (tipo, cidade, pessoas, espera, status): nenhum dado
// pessoal chega ao navegador por esta tela — a API pública já entrega o ponto borrado.
import { STATUS_PEDIDO, TIPOS_AJUDA } from '@/lib/shared/config';
import { minutosEsperando, nivelAlerta, textoEspera, type PedidoMapa } from '@/lib/shared/prioridade';
import { Icone, IconeTipo } from './Icone';

export const SELO_NIVEL = { 1: 'ATENÇÃO', 2: 'ALTO', 3: 'URGENTE' } as const;

export function classeNivel(p: PedidoMapa, agora: number) {
  if (p.status === 'em_atendimento') return 'indo';
  if (p.status === 'aguardando_confirmacao') return 'confirmar';
  return `n${nivelAlerta(p, agora)}`;
}

export function seloPedido(p: PedidoMapa, agora: number) {
  if (p.status === 'em_atendimento') return 'ALGUÉM INDO';
  if (p.status === 'aguardando_confirmacao') return 'FALTA CONFIRMAR';
  return SELO_NIVEL[nivelAlerta(p, agora)];
}

export function CartaoPedido({ p, posicao, agora, selecionado, onClick }: { p: PedidoMapa; posicao: number; agora: number; selecionado: boolean; onClick: () => void }) {
  const t = TIPOS_AJUDA[p.tipo];
  const min = minutosEsperando(p, agora);
  const urgente = p.status === 'aberto' && nivelAlerta(p, agora) === 3;
  return (
    <button type="button" className={`card ${classeNivel(p, agora)}`} aria-pressed={selecionado} onClick={onClick}>
      <span className="card-topo">
        <span className="card-num">{posicao}</span>
        {urgente && <span className="pulso-ponto" aria-hidden="true" />}
        <span className="selo">{seloPedido(p, agora)}</span>
        <span className="espera">{p.status === 'aberto' ? `esperando há ${textoEspera(min)}` : STATUS_PEDIDO[p.status]}</span>
      </span>
      <span className="card-corpo">
        <IconeTipo tipo={p.tipo} />
        <span>
          <h3>{t.rotulo}</h3>
          <p>
        {p.pessoas} {p.pessoas === 1 ? 'pessoa' : 'pessoas'}
        {p.tem_vulneravel ? ' · tem criança, idoso ou doente' : ''}
        {p.urgencia === 'alta' ? ' · perigo agora' : ''}
          </p>
        </span>
      </span>
      <span className="meta">
        <span><Icone nome="pino" tamanho={14} traco={2.4} />{p.cidade}</span>
        <span><Icone nome="olho" tamanho={14} traco={2.4} />local aproximado</span>
        {p.denunciado && <span className="alerta-meta">denunciado · em análise</span>}
      </span>
    </button>
  );
}
