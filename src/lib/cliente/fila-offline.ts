'use client';
// Fila offline: o pedido é salvo NO APARELHO antes de qualquer tentativa de envio.
// Se a internet cair, ele fica "AINDA NÃO ENVIADO" e é reenviado sozinho quando voltar.
// O idCliente gerado aqui faz o servidor reconhecer reenvio — não duplica pedido.
import { get, set, update } from 'idb-keyval';
import { obterTokenTurnstile } from './turnstile';
import type { DadosPedido } from '../shared/validacao';

export type ItemFila = {
  idCliente: string;
  criadoEm: number;
  dados: Omit<DadosPedido, 'turnstile'>;
  foto: Blob | null;
  estado: 'pendente' | 'enviando' | 'enviado' | 'recusado';
  tentativas: number;
  ultimoErro?: string;
  /** Não tentar antes disto (limite de pedidos atingido). */
  esperarAte?: number;
  resultado?: { id: string; codigo: string | null };
};

export type MeuPedido = { id: string; token: string; codigo: string | null; tipo: string; criadoEm: number };

const CHAVE_FILA = 'sos-fila-v1';
const CHAVE_MEUS = 'sos-meus-pedidos-v1';
const ouvintes = new Set<() => void>();

export const ouvirFila = (f: () => void) => {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
};
const avisar = () => ouvintes.forEach((f) => f());

export async function lerFila(): Promise<ItemFila[]> {
  return (await get<ItemFila[]>(CHAVE_FILA)) ?? [];
}

export async function lerMeusPedidos(): Promise<MeuPedido[]> {
  return (await get<MeuPedido[]>(CHAVE_MEUS)) ?? [];
}

export async function guardarMeuPedido(p: MeuPedido) {
  await update<MeuPedido[]>(CHAVE_MEUS, (l = []) => [p, ...l.filter((x) => x.id !== p.id)].slice(0, 10));
}

export async function esquecerMeuPedido(id: string) {
  await update<MeuPedido[]>(CHAVE_MEUS, (l = []) => l.filter((x) => x.id !== id));
}

export async function enfileirar(item: Omit<ItemFila, 'estado' | 'tentativas' | 'criadoEm'>) {
  await update<ItemFila[]>(CHAVE_FILA, (l = []) => [...l, { ...item, criadoEm: Date.now(), estado: 'pendente', tentativas: 0 }]);
  avisar();
}

async function salvarItem(idCliente: string, mudar: Partial<ItemFila>) {
  await update<ItemFila[]>(CHAVE_FILA, (l = []) => l.map((i) => (i.idCliente === idCliente ? { ...i, ...mudar } : i)));
  avisar();
}

export async function removerDaFila(idCliente: string) {
  await update<ItemFila[]>(CHAVE_FILA, (l = []) => l.filter((i) => i.idCliente !== idCliente));
  avisar();
}

let enviando = false;
let preferido: string | null = null;
let novaTentativa: ReturnType<typeof setTimeout> | null = null;

/** Falha passageira: tenta de novo logo (5 s, 10 s, 20 s, até 30 s), sem esperar o ciclo de 30 s. */
function agendarNovaTentativa(tentativas: number) {
  if (novaTentativa) clearTimeout(novaTentativa);
  const espera = Math.min(30000, 5000 * 2 ** Math.max(0, tentativas - 1));
  novaTentativa = setTimeout(() => {
    novaTentativa = null;
    processarFila();
  }, espera);
}

/** Envia 1 item. false = sem rede: não adianta tentar os outros agora. */
async function enviarItem(item: ItemFila): Promise<boolean> {
  const tentativas = item.tentativas + 1;
  const adiar = async (ultimoErro: string, esperarAte?: number) => {
    await salvarItem(item.idCliente, { estado: 'pendente', tentativas, ultimoErro, esperarAte });
    if (!esperarAte) agendarNovaTentativa(tentativas);
  };
  await salvarItem(item.idCliente, { estado: 'enviando' });
  let r: Response;
  try {
    const corpo = new FormData();
    corpo.set('dados', JSON.stringify({ ...item.dados, turnstile: await obterTokenTurnstile() }));
    if (item.foto) corpo.set('foto', item.foto, 'foto.jpg');
    r = await fetch('/api/pedidos', { method: 'POST', body: corpo, signal: AbortSignal.timeout(45000) });
  } catch {
    await adiar('Sem conexão');
    return false;
  }
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.ok) {
    await guardarMeuPedido({ id: j.id, token: item.dados.token, codigo: j.codigo, tipo: item.dados.tipo, criadoEm: item.criadoEm });
    await salvarItem(item.idCliente, { estado: 'enviado', resultado: { id: j.id, codigo: j.codigo }, foto: null, ultimoErro: undefined });
  } else if (r.status === 429) {
    await adiar(j.erro ?? 'Muitos pedidos. Aguarde um pouco.', Date.now() + 5 * 60000); // insistir a cada 30 s não resolve
  } else if (r.status >= 500 || r.status === 403) {
    await adiar(j.erro ?? 'Tentando de novo'); // erro nosso ou anti-robô
  } else {
    await salvarItem(item.idCliente, { estado: 'recusado', tentativas, ultimoErro: j.erro ?? 'Pedido recusado' });
  }
  return true;
}

/**
 * Envia tudo que está pendente. `idPrimeiro` (o pedido que a pessoa acabou de mandar) passa na
 * frente. Um pedido com problema NÃO segura os outros: a fila segue para o próximo.
 */
export async function processarFila(idPrimeiro?: string): Promise<void> {
  if (idPrimeiro) preferido = idPrimeiro; // se já há envio em andamento, ele entra em seguida
  if (enviando || !navigator.onLine) return;
  enviando = true;
  const tentados = new Set<string>();
  try {
    for (;;) {
      if (preferido) tentados.delete(preferido);
      const daVez = preferido;
      preferido = null;
      const espera = (await lerFila()) // relê sempre: pode ter entrado pedido novo durante o envio
        .filter((i) => (i.estado === 'pendente' || i.estado === 'enviando') && !tentados.has(i.idCliente))
        .filter((i) => i.idCliente === daVez || (i.esperarAte ?? 0) <= Date.now())
        .sort((a, b) => Number(b.idCliente === daVez) - Number(a.idCliente === daVez) || b.criadoEm - a.criadoEm);
      if (!espera.length) break;
      tentados.add(espera[0].idCliente);
      if (!(await enviarItem(espera[0]))) break;
    }
    // Enviados há mais de 1 dia saem da fila (o pedido continua em "Meu pedido").
    await update<ItemFila[]>(CHAVE_FILA, (l = []) => l.filter((i) => !(i.estado === 'enviado' && Date.now() - i.criadoEm > 86400000)));
  } finally {
    enviando = false;
    avisar();
  }
}

/** Token de 256 bits da vítima: é a "chave" do pedido dela. */
export function novoToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function inicializar() {
  if (!(await get(CHAVE_FILA))) await set(CHAVE_FILA, []);
}
