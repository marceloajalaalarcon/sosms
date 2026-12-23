// O "alerta que cresce". Mesma regra no mapa, na lista e na fila.
//
// OPINIÃO (ajuste da regra sugerida): criança/idoso/doente sozinho deixa o
// pedido LARANJA, não vermelho. Motivo: numa enchente quase toda família tem
// criança ou idoso; se tudo fica vermelho, nada é vermelho e o voluntário
// perde a capacidade de ver o caso realmente grave. Vira VERMELHO quando
// soma vulnerável + 1 h de espera, ou é resgate, ou passou de 3 h.
//
//   AMARELO  (nível 1): esperando < 1 h, urgência normal.
//   LARANJA  (nível 2): 1 h a 3 h, OU urgência alta, OU vulnerável, OU 6+ pessoas.
//   VERMELHO (nível 3): > 3 h, OU resgate, OU vulnerável esperando > 1 h.
//
// RISCO: se a vítima marca "resgate" sem precisar, ela fura a fila. A denúncia
// em 1 toque e a moderação existem para isso.

import type { TipoAjuda, StatusPedido } from './config';

export type PedidoMapa = {
  id: string;
  tipo: TipoAjuda;
  urgencia: 'normal' | 'alta';
  pessoas: number;
  tem_vulneravel: boolean;
  cidade: string;
  lat: number;
  lng: number;
  status: StatusPedido;
  aguardando_desde: string;
  expira_em: string;
  denunciado: boolean;
};

const PESO_TIPO: Record<TipoAjuda, number> = {
  resgate: 1000, barco: 400, remedio: 350, agua: 300, abrigo: 250, comida: 200, outro: 100,
};

export function minutosEsperando(p: Pick<PedidoMapa, 'aguardando_desde'>, agora = Date.now()) {
  return Math.max(0, (agora - new Date(p.aguardando_desde).getTime()) / 60000);
}

export function nivelAlerta(p: PedidoMapa, agora = Date.now()): 1 | 2 | 3 {
  const min = minutosEsperando(p, agora);
  if (p.tipo === 'resgate' || min > 180 || (p.tem_vulneravel && min > 60)) return 3;
  if (min >= 60 || p.urgencia === 'alta' || p.tem_vulneravel || p.pessoas >= 6) return 2;
  return 1;
}

/** Pontuação de risco: a fila é ordenada por isto, não por ordem de chegada. */
export function pontuacao(p: PedidoMapa, agora = Date.now()): number {
  const min = Math.min(minutosEsperando(p, agora), 24 * 60);
  return (
    PESO_TIPO[p.tipo] +
    (p.urgencia === 'alta' ? 300 : 0) +
    (p.tem_vulneravel ? 200 : 0) +
    Math.min(p.pessoas, 20) * 15 +
    min * 2 // cada minuto parado pesa
  );
}

/** Raio em pixels: cresce com nível, pessoas e tempo (limitado para não cobrir o mapa). */
export function raioMarcador(p: PedidoMapa, agora = Date.now()): number {
  if (p.status !== 'aberto') return 7;
  const min = minutosEsperando(p, agora);
  return Math.round(Math.min(34, 8 + nivelAlerta(p, agora) * 4 + Math.min(min / 30, 8) + Math.min(p.pessoas, 10) * 0.6));
}

export const COR_NIVEL = { 1: '#f5c400', 2: '#ff7a00', 3: '#e00000' } as const;
export const COR_STATUS = { em_atendimento: '#1e6bff', aguardando_confirmacao: '#8a3ffc' } as const;

export function corMarcador(p: PedidoMapa, agora = Date.now()): string {
  if (p.status === 'em_atendimento') return COR_STATUS.em_atendimento;
  if (p.status === 'aguardando_confirmacao') return COR_STATUS.aguardando_confirmacao;
  return COR_NIVEL[nivelAlerta(p, agora)];
}

export function textoEspera(min: number): string {
  if (min < 1) return 'agora';
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}
