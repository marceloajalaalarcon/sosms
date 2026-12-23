'use client';
// Sem botão de exportar lista de vítimas — de propósito. Toda ação vai para o log_auditoria.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { chamar, postar } from '@/lib/cliente/api';
import { FONTES_OFICIAIS } from '@/lib/shared/config';
import { Icone } from './Icone';

type Dados = {
  papel: string;
  voluntarios: { id: string; nome: string; cidade: string; papel: string; verificado: boolean; criado_em: string }[];
  denuncias: { id: string; pedido_id: string; motivo: string; criada_em: string }[];
  noticias: { id: string; titulo: string; cidade: string; fonte_nome: string; publicada_em: string; expira_em: string }[];
  bloqueios: { id: string; rodovia: string; trecho: string; tipo: string; cidade: string; expira_em: string }[];
};

const vazioNoticia = { titulo: '', cidade: '', fonte: 'defesa_civil', fonte_nome: '', fonte_link: 'https://', horas_validade: 12 };
const vazioBloqueio = { rodovia: '', trecho: '', cidade: '', tipo: 'bloqueio_total', fonte: 'prf_rodovias', fonte_link: 'https://', horas_validade: 24, lat: '', lng: '' };
const vazioLocal = { tabela: 'abrigos', nome: '', cidade: '', endereco: '', fonte: '', capacidade: '', aceita: '', lat: '', lng: '' };

export function Moderacao() {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<{ msg: string; precisa2fa?: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [tel, setTel] = useState<Record<string, string>>({});
  const [n, setN] = useState(vazioNoticia);
  const [b, setB] = useState(vazioBloqueio);
  const [l, setL] = useState(vazioLocal);
  const [confirmarRemocao, setConfirmarRemocao] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const r = await chamar<Dados>('/api/moderacao');
    if (!r.ok) return setErro({ msg: r.erro, precisa2fa: !!r.precisa2fa });
    setD(r);
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const acao = async (corpo: Record<string, unknown>, ok = 'Feito.') => {
    const r = await postar<{ telefone?: string }>('/api/moderacao', corpo);
    setMsg(r.ok ? ok : r.erro);
    if (r.ok) carregar();
    return r;
  };

  if (erro)
    return (
      <div className="alerta">
        {erro.msg} {erro.precisa2fa && <Link href="/perfil">Ativar/confirmar 2º fator</Link>}
      </div>
    );
  if (!d) return <p>Carregando…</p>;

  return (
    <>
      {msg && <div className="info" role="status">{msg}</div>}

      <h2>Denúncias abertas ({d.denuncias.length})</h2>
      {d.denuncias.map((x) => (
        <div key={x.id} className="cartao">
          Pedido <code>{x.pedido_id.slice(0, 8)}</code> · motivo: <b>{x.motivo}</b> · {new Date(x.criada_em).toLocaleString('pt-BR')}
          <div className="grade-botoes" style={{ marginTop: 8 }}>
            <button className="botao" onClick={() => acao({ acao: 'moderar', pedido: x.pedido_id, decisao: 'mantido' })}>Manter pedido</button>
            {confirmarRemocao === x.pedido_id ? (
              <button className="botao botao-sos" onClick={() => acao({ acao: 'moderar', pedido: x.pedido_id, decisao: 'removido' })}>Confirmar remoção</button>
            ) : (
              <button className="botao botao-fraco" onClick={() => setConfirmarRemocao(x.pedido_id)}>Remover pedido</button>
            )}
          </div>
        </div>
      ))}

      <h2>Voluntários</h2>
      <p className="pequeno">Ligue para o telefone, confirme que a pessoa existe e é dona do número, e só então verifique. Ver o telefone fica registrado.</p>
      {d.voluntarios.map((v) => (
        <div key={v.id} className="cartao">
          <b>{v.nome || '(sem nome)'}</b> · {v.cidade || '—'} · {v.papel} · <span className={`etiqueta ${v.verificado ? 'etiqueta-ok' : 'etiqueta-espera'}`}>{v.verificado ? 'verificado' : 'pendente'}</span>
          {tel[v.id] && <p className="com-icone"><Icone nome="telefone" tamanho={16} /><a href={`tel:${tel[v.id]}`}>{tel[v.id]}</a></p>}
          <div className="linha" style={{ marginTop: 8 }}>
            <button className="botao botao-fraco" onClick={async () => { const r = await acao({ acao: 'telefone', voluntario: v.id }, 'Telefone exibido (registrado no log)'); if (r.ok) setTel((t) => ({ ...t, [v.id]: r.telefone ?? 'sem telefone' })); }}>Ver telefone</button>
            <button className="botao" onClick={() => acao({ acao: 'verificar', voluntario: v.id, verificado: !v.verificado })}>{v.verificado ? 'Revogar' : 'Verificar'}</button>
            {d.papel === 'admin' && (
              <select aria-label="Papel" value={v.papel} onChange={(e) => acao({ acao: 'papel', voluntario: v.id, papel: e.target.value })}>
                <option value="voluntario">voluntário</option>
                <option value="moderador">moderador</option>
                <option value="admin">admin</option>
              </select>
            )}
          </div>
        </div>
      ))}

      <h2>Publicar aviso oficial</h2>
      <form className="cartao" onSubmit={(e) => { e.preventDefault(); acao({ acao: 'noticia', noticia: { ...n, horas_validade: Number(n.horas_validade) } }, 'Aviso publicado').then((r) => r.ok && setN(vazioNoticia)); }}>
        <label className="campo">Título curto (10–160)<input className="entrada" value={n.titulo} maxLength={160} onChange={(e) => setN({ ...n, titulo: e.target.value })} required /></label>
        <label className="campo">Cidade<input className="entrada" value={n.cidade} onChange={(e) => setN({ ...n, cidade: e.target.value })} required /></label>
        <label className="campo">Tipo de fonte
          <select className="entrada" value={n.fonte} onChange={(e) => setN({ ...n, fonte: e.target.value })}>{Object.entries(FONTES_OFICIAIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="campo">Nome da fonte (ex.: Defesa Civil de Dourados)<input className="entrada" value={n.fonte_nome} onChange={(e) => setN({ ...n, fonte_nome: e.target.value })} required /></label>
        <label className="campo">Link da fonte oficial (https)<input className="entrada" type="url" value={n.fonte_link} onChange={(e) => setN({ ...n, fonte_link: e.target.value })} required /></label>
        <label className="campo">Vale por quantas horas<input className="entrada" type="number" min={1} max={168} value={n.horas_validade} onChange={(e) => setN({ ...n, horas_validade: Number(e.target.value) })} /></label>
        <button className="botao botao-azul botao-largo" style={{ marginTop: 10 }}>Publicar</button>
      </form>
      {d.noticias.map((x) => (
        <p key={x.id} className="pequeno">
          {new Date(x.publicada_em).toLocaleString('pt-BR')} · {x.fonte_nome}: {x.titulo}{' '}
          <button className="botao botao-fraco" onClick={() => acao({ acao: 'remover_noticia', id: x.id })}>Remover</button>
        </p>
      ))}

      <h2>Bloqueio de via (fonte oficial)</h2>
      <form className="cartao" onSubmit={(e) => { e.preventDefault(); acao({ acao: 'bloqueio', ...b, lat: Number(b.lat), lng: Number(b.lng), horas_validade: Number(b.horas_validade) }, 'Bloqueio publicado').then((r) => r.ok && setB(vazioBloqueio)); }}>
        <div className="grade-botoes">
          <label className="campo">Rodovia<input className="entrada" value={b.rodovia} onChange={(e) => setB({ ...b, rodovia: e.target.value })} placeholder="BR-163" required /></label>
          <label className="campo">Trecho<input className="entrada" value={b.trecho} onChange={(e) => setB({ ...b, trecho: e.target.value })} placeholder="km 255 a 262" required /></label>
          <label className="campo">Latitude<input className="entrada" inputMode="decimal" value={b.lat} onChange={(e) => setB({ ...b, lat: e.target.value })} required /></label>
          <label className="campo">Longitude<input className="entrada" inputMode="decimal" value={b.lng} onChange={(e) => setB({ ...b, lng: e.target.value })} required /></label>
        </div>
        <label className="campo">Tipo
          <select className="entrada" value={b.tipo} onChange={(e) => setB({ ...b, tipo: e.target.value })}>
            <option value="bloqueio_total">Bloqueio total</option><option value="meia_pista">Meia pista</option><option value="alagamento">Alagamento</option><option value="ponte_caida">Ponte caída</option><option value="desvio">Desvio</option>
          </select>
        </label>
        <label className="campo">Fonte
          <select className="entrada" value={b.fonte} onChange={(e) => setB({ ...b, fonte: e.target.value })}>{Object.entries(FONTES_OFICIAIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="campo">Link da fonte (https)<input className="entrada" type="url" value={b.fonte_link} onChange={(e) => setB({ ...b, fonte_link: e.target.value })} required /></label>
        <label className="campo">Cidade<input className="entrada" value={b.cidade} onChange={(e) => setB({ ...b, cidade: e.target.value })} /></label>
        <button className="botao botao-azul botao-largo" style={{ marginTop: 10 }}>Publicar bloqueio</button>
      </form>

      <h2>Abrigo ou ponto de doação</h2>
      <form className="cartao" onSubmit={(e) => {
        e.preventDefault();
        acao({
          acao: 'abrigo', tabela: l.tabela, nome: l.nome, cidade: l.cidade, endereco: l.endereco, fonte: l.fonte,
          capacidade: l.capacidade ? Number(l.capacidade) : null, aceita: l.aceita.split(',').map((s) => s.trim()).filter(Boolean),
          lat: Number(l.lat), lng: Number(l.lng),
        }, 'Cadastrado').then((r) => r.ok && setL(vazioLocal));
      }}>
        <label className="campo">Tipo
          <select className="entrada" value={l.tabela} onChange={(e) => setL({ ...l, tabela: e.target.value })}><option value="abrigos">Abrigo</option><option value="pontos_doacao">Ponto de doação</option></select>
        </label>
        <label className="campo">Nome<input className="entrada" value={l.nome} onChange={(e) => setL({ ...l, nome: e.target.value })} required /></label>
        <label className="campo">Cidade<input className="entrada" value={l.cidade} onChange={(e) => setL({ ...l, cidade: e.target.value })} required /></label>
        <label className="campo">Endereço<input className="entrada" value={l.endereco} onChange={(e) => setL({ ...l, endereco: e.target.value })} required /></label>
        <div className="grade-botoes">
          <label className="campo">Latitude<input className="entrada" inputMode="decimal" value={l.lat} onChange={(e) => setL({ ...l, lat: e.target.value })} required /></label>
          <label className="campo">Longitude<input className="entrada" inputMode="decimal" value={l.lng} onChange={(e) => setL({ ...l, lng: e.target.value })} required /></label>
        </div>
        {l.tabela === 'abrigos' && <label className="campo">Capacidade<input className="entrada" type="number" min={0} value={l.capacidade} onChange={(e) => setL({ ...l, capacidade: e.target.value })} /></label>}
        <label className="campo">Aceita (separe por vírgula)<input className="entrada" value={l.aceita} onChange={(e) => setL({ ...l, aceita: e.target.value })} placeholder="pets, roupas, água" /></label>
        <label className="campo">Fonte da informação<input className="entrada" value={l.fonte} onChange={(e) => setL({ ...l, fonte: e.target.value })} placeholder="Prefeitura de Aquidauana" /></label>
        <button className="botao botao-azul botao-largo" style={{ marginTop: 10 }}>Cadastrar</button>
      </form>
    </>
  );
}
