'use client';
// A vítima acompanha o pedido pelo token guardado NESTE celular (sem conta, sem senha).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { postar } from '@/lib/cliente/api';
import { esquecerMeuPedido, guardarMeuPedido, lerMeusPedidos, type MeuPedido } from '@/lib/cliente/fila-offline';
import { STATUS_PEDIDO, TIPOS_AJUDA, type StatusPedido, type TipoAjuda } from '@/lib/shared/config';
import { Icone, IconeTipo } from './Icone';

type Status = { id: string; status: StatusPedido; tipo: TipoAjuda; cidade: string; expira_em: string; criado_em: string; codigo: string | null };

function Cartao({ p, aoMudar }: { p: MeuPedido; aoMudar: () => void }) {
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarApagar, setConfirmarApagar] = useState(false);

  const acao = useCallback(
    async (a: 'status' | 'renovar' | 'recebi' | 'cancelar' | 'apagar') => {
      setOcupado(true);
      const r = await postar<{ pedido: Status }>('/api/pedidos/gestao', { token: p.token, acao: a });
      setOcupado(false);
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
    acao('status');
    const t = setInterval(() => !document.hidden && acao('status'), 60000);
    return () => clearInterval(t);
  }, [acao]);

  const status = st?.status;
  const tipo = (st?.tipo ?? p.tipo) as TipoAjuda;
  const codigo = st?.codigo ?? p.codigo;
  const venceEm = st ? Math.max(0, Math.round((new Date(st.expira_em).getTime() - Date.now()) / 3600000)) : null;

  return (
    <div className="cartao">
      <h2 className="com-icone"><IconeTipo tipo={tipo} tamanho={36} />{TIPOS_AJUDA[tipo]?.rotulo ?? 'Pedido'}</h2>
      <p><b>{status ? STATUS_PEDIDO[status] : 'Carregando…'}</b>{st?.cidade ? ` · ${st.cidade}` : ''}</p>
      {status === 'aberto' && venceEm != null && <p className="pequeno">Vence em cerca de {venceEm} h.</p>}
      {status === 'em_atendimento' && <div className="ok">Um voluntário aceitou e está a caminho. Fique perto do telefone.</div>}
      {codigo && status && ['aberto', 'em_atendimento', 'aguardando_confirmacao'].includes(status) && (
        <>
          <p><b>Seu código.</b> Diga ao voluntário SÓ depois de receber a ajuda:</p>
          <div className="codigo-grande">{codigo}</div>
        </>
      )}
      {msg && <div className="info" role="status">{msg}</div>}
      <div className="grade-botoes" style={{ marginTop: 12 }}>
        {(status === 'aberto' || status === 'expirado') && <button className="botao botao-azul" disabled={ocupado} onClick={() => acao('renovar')}><Icone nome="relogio" /> Ainda preciso (renovar)</button>}
        {(status === 'em_atendimento' || status === 'aguardando_confirmacao') && <button className="botao botao-verde" disabled={ocupado} onClick={() => acao('recebi')}><Icone nome="checkCirculo" /> Recebi a ajuda</button>}
        {status && ['aberto', 'em_atendimento', 'aguardando_confirmacao', 'expirado'].includes(status) && (
          <button className="botao" disabled={ocupado} onClick={() => acao('cancelar')}>Não preciso mais</button>
        )}
        {!confirmarApagar ? (
          <button className="botao botao-fraco" disabled={ocupado} onClick={() => setConfirmarApagar(true)}><Icone nome="lixeira" /> Apagar meus dados</button>
        ) : (
          <button className="botao botao-sos" disabled={ocupado} onClick={() => acao('apagar')}>Confirmar: apagar tudo agora</button>
        )}
      </div>
    </div>
  );
}

export function MeusPedidos() {
  const [lista, setLista] = useState<MeuPedido[] | null>(null);
  const carregar = useCallback(() => {
    lerMeusPedidos().then(setLista);
  }, []);
  useEffect(carregar, [carregar]);

  if (!lista) return <p>Carregando…</p>;
  if (!lista.length)
    return (
      <div className="info">
        Nenhum pedido feito neste celular. <Link href="/pedir">Pedir ajuda</Link>
        <p className="pequeno">O acompanhamento fica guardado só neste aparelho. Se trocou de celular, faça um novo pedido.</p>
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
