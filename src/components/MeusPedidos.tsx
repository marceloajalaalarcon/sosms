'use client';
// A vítima acompanha o pedido pelo token guardado NESTE celular (sem conta, sem senha).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { postar } from '@/lib/cliente/api';
import { esquecerMeuPedido, guardarMeuPedido, lerMeusPedidos, type MeuPedido } from '@/lib/cliente/fila-offline';
import { STATUS_PEDIDO, TIPOS_AJUDA, type StatusPedido, type TipoAjuda } from '@/lib/shared/config';
import { Icone, IconeTipo } from './Icone';

type Status = { id: string; status: StatusPedido; tipo: TipoAjuda; cidade: string; expira_em: string; criado_em: string; codigo: string | null };

/** O código prova que a ajuda CHEGOU: o voluntário só fecha o pedido digitando o que a vítima falar. */
export function CodigoEntrega({ codigo }: { codigo: string }) {
  return (
    <div className="codigo-caixa" aria-label={`Seu código de entrega: ${codigo.split('').join(' ')}`}>
      <small>Código de entrega</small>
      <b>{codigo}</b>
      <p className="codigo-explica">
        Quando <u>receber</u> a ajuda, fale este código para o voluntário. Ele digita no celular dele e o pedido é dado como entregue.
        Não fale antes de receber.
      </p>
    </div>
  );
}

function Cartao({ p, aoMudar }: { p: MeuPedido; aoMudar: () => void }) {
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const [semRede, setSemRede] = useState(false);

  const acao = useCallback(
    async (a: 'status' | 'renovar' | 'recebi' | 'cancelar' | 'apagar') => {
      setOcupado(true);
      const r = await postar<{ pedido: Status }>('/api/pedidos/gestao', { token: p.token, acao: a });
      setOcupado(false);
      setSemRede(!r.ok && r.status === 0);
      if (!r.ok) {
        setMsg(r.status === 0 ? 'Sem internet. Mostrando o que está salvo no celular.' : r.erro);
        if (r.status === 404) setSt(null);
        return;
      }
      if (a === 'apagar') {
        await esquecerMeuPedido(p.id);
        aoMudar();
        return;
      }
      setSt(r.pedido);
      if (r.pedido.codigo && r.pedido.codigo !== p.codigo) await guardarMeuPedido({ ...p, codigo: r.pedido.codigo });
      setMsg(a === 'renovar' ? 'Renovado por mais 24 h.' : a === 'recebi' ? 'Obrigado! Pedido concluído.' : a === 'cancelar' ? 'Pedido cancelado.' : null);
    },
    [p, aoMudar],
  );

  useEffect(() => {
    // A vítima precisa ver "alguém está indo" logo: confere a cada 15 s e ao voltar para a tela.
    acao('status');
    const t = setInterval(() => !document.hidden && acao('status'), 15000);
    const volta = () => !document.hidden && acao('status');
    document.addEventListener('visibilitychange', volta);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', volta);
    };
  }, [acao]);

  const status = st?.status;
  const tipo = (st?.tipo ?? p.tipo) as TipoAjuda;
  const codigo = st?.codigo ?? p.codigo;
  const venceEm = st ? Math.max(0, Math.round((new Date(st.expira_em).getTime() - Date.now()) / 3600000)) : null;

  const etapa = !status ? 0 : status === 'aberto' || status === 'expirado' ? 1 : status === 'em_atendimento' ? 2 : 3;
  const ativo = status && ['aberto', 'em_atendimento', 'aguardando_confirmacao'].includes(status);

  return (
    <section className="bloco">
      <div className="bloco-topo">
        <h2><IconeTipo tipo={tipo} tamanho={38} />{TIPOS_AJUDA[tipo]?.rotulo ?? 'Pedido'}</h2>
        <span className="pequeno">{st?.cidade ?? ''}</span>
      </div>

      <div className="passos-status" aria-label={`Situação: ${status ? STATUS_PEDIDO[status] : 'carregando'}`}>
        {['Enviado', 'Alguém indo', 'Entregue'].map((rotulo, i) => (
          <div key={rotulo} className={`passo-status ${etapa > i ? 'feito' : ''} ${etapa === i + 1 && status !== 'concluido' ? 'atual' : ''}`}>
            <i>{etapa > i ? <Icone nome="check" tamanho={15} traco={3} /> : i + 1}</i>
            {rotulo}
          </div>
        ))}
      </div>

      <p><b>{status ? STATUS_PEDIDO[status] : 'Carregando…'}</b>{status === 'aberto' && venceEm != null ? <span className="pequeno"> · vence em cerca de {venceEm} h</span> : null}</p>
      {status === 'em_atendimento' && <div className="ok">Um voluntário aceitou e está a caminho. Fique perto do telefone.</div>}
      {/* Sem internet o código salvo no celular continua visível: é justamente na hora da entrega que ele faz falta. */}
      {codigo && (ativo || (!status && semRede)) && <CodigoEntrega codigo={codigo} />}
      {msg && <div className="info" role="status">{msg}</div>}
      <div className="acoes-grade">
        {(status === 'aberto' || status === 'expirado') && <button className="botao botao-azul" disabled={ocupado} onClick={() => acao('renovar')}><Icone nome="relogio" /> Ainda preciso</button>}
        {(status === 'em_atendimento' || status === 'aguardando_confirmacao') && <button className="botao botao-verde" disabled={ocupado} onClick={() => acao('recebi')}><Icone nome="checkCirculo" /> Recebi a ajuda</button>}
        {status && ['aberto', 'em_atendimento', 'aguardando_confirmacao', 'expirado'].includes(status) && (
          <button className="botao" disabled={ocupado} onClick={() => acao('cancelar')}>Não preciso mais</button>
        )}
        {!confirmarApagar ? (
          <button className="botao botao-fraco largo" disabled={ocupado} onClick={() => setConfirmarApagar(true)}><Icone nome="lixeira" /> Apagar meus dados</button>
        ) : (
          <button className="botao botao-sos largo" disabled={ocupado} onClick={() => acao('apagar')}>Confirmar: apagar tudo agora</button>
        )}
      </div>
    </section>
  );
}

export function MeusPedidos() {
  const [lista, setLista] = useState<MeuPedido[] | null>(null);
  const carregar = useCallback(() => {
    lerMeusPedidos().then(setLista);
  }, []);
  useEffect(carregar, [carregar]);

  if (!lista) return <p className="texto-suave">Carregando…</p>;
  if (!lista.length)
    return (
      <div className="bloco estado-grande">
        <span className="cabecalho-icone c-navy" aria-hidden="true"><Icone nome="pino" tamanho={28} /></span>
        <h2>Nenhum pedido neste celular</h2>
        <p>O acompanhamento fica guardado só no aparelho usado para pedir. Se trocou de celular, faça um novo pedido.</p>
        <Link href="/pedir" className="botao botao-sos"><Icone nome="boia" /> Pedir ajuda</Link>
      </div>
    );
  return (
    <>
      {lista.map((p) => (
        <Cartao key={p.id} p={p} aoMudar={carregar} />
      ))}
    </>
  );
}
