'use client';
// Sem botão de exportar lista de vítimas — de propósito. Toda ação vai para o log_auditoria.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { chamar, postar } from '@/lib/cliente/api';
import { FONTES_OFICIAIS } from '@/lib/shared/config';
import { Icone, type NomeIcone } from './Icone';
import { Bloco } from './Cabecalho';

type Dados = {
  papel: string;
  eu: string;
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
  const [aba, setAba] = useState<'denuncias' | 'voluntarios' | 'avisos' | 'bloqueios' | 'locais'>('denuncias');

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
      <div className="bloco estado-grande">
        <span className="cabecalho-icone c-red" aria-hidden="true"><Icone nome="cadeado" tamanho={28} /></span>
        <h2>Acesso bloqueado</h2>
        <p>{erro.msg}</p>
        {erro.precisa2fa && <Link href="/perfil" className="botao botao-azul"><Icone nome="escudo" /> Ativar ou confirmar o 2º fator</Link>}
      </div>
    );
  if (!d) return <p className="texto-suave">Carregando…</p>;

  const pendentes = d.voluntarios.filter((v) => !v.verificado).length;
  const ABAS: { id: typeof aba; rotulo: string; icone: NomeIcone; n: number; alerta?: boolean }[] = [
    { id: 'denuncias', rotulo: 'Denúncias', icone: 'bandeira', n: d.denuncias.length, alerta: d.denuncias.length > 0 },
    { id: 'voluntarios', rotulo: 'Voluntários', icone: 'usuario', n: pendentes, alerta: pendentes > 0 },
    { id: 'avisos', rotulo: 'Avisos', icone: 'jornal', n: d.noticias.length },
    { id: 'bloqueios', rotulo: 'Bloqueios', icone: 'estrada', n: d.bloqueios.length },
    { id: 'locais', rotulo: 'Abrigos e doação', icone: 'casa', n: 0 },
  ];
  const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  return (
    <>
      <div className="abas" role="tablist" aria-label="Áreas da moderação">
        {ABAS.map((x) => (
          <button key={x.id} type="button" role="tab" className="aba" aria-selected={aba === x.id} onClick={() => setAba(x.id)}>
            <Icone nome={x.icone} tamanho={17} /> {x.rotulo}
            {x.n > 0 && <span className={`contagem ${x.alerta && aba !== x.id ? 'alerta-n' : ''}`}>{x.n}</span>}
          </button>
        ))}
      </div>

      {msg && <div className="info" role="status">{msg}</div>}

      {aba === 'denuncias' && (
        <Bloco titulo="Denúncias abertas" icone="bandeira" lado={`${d.denuncias.length} na fila`}>
          {d.denuncias.length === 0 && <div className="vazio">Nenhuma denúncia aberta.</div>}
          <div className="linhas">
            {d.denuncias.map((x) => (
              <div key={x.id} className="linha-item">
                <span className="tipo-icone t-resgate" style={{ width: 40, height: 40 }} aria-hidden="true"><Icone nome="bandeira" tamanho={19} /></span>
                <div className="info-linha">
                  <b>Motivo: {x.motivo}</b>
                  <small>Pedido {x.pedido_id.slice(0, 8)} · {dataHora(x.criada_em)}</small>
                </div>
                <button className="botao" onClick={() => acao({ acao: 'moderar', pedido: x.pedido_id, decisao: 'mantido' })}>Manter</button>
                {confirmarRemocao === x.pedido_id ? (
                  <button className="botao botao-sos" onClick={() => acao({ acao: 'moderar', pedido: x.pedido_id, decisao: 'removido' })}>Confirmar remoção</button>
                ) : (
                  <button className="botao botao-fraco" onClick={() => setConfirmarRemocao(x.pedido_id)}>Remover</button>
                )}
              </div>
            ))}
          </div>
        </Bloco>
      )}

      {aba === 'voluntarios' && (
        <Bloco titulo="Voluntários" icone="usuario" lado={`${pendentes} aguardando`}>
          <p className="pequeno">Ligue, confirme que a pessoa existe e é dona do número, e só então verifique. Ver o telefone fica registrado.</p>
          <div className="linhas">
            {d.voluntarios.map((v) => (
              <div key={v.id} className="linha-item">
                <span className="avatar">{(v.nome || '?').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</span>
                <div className="info-linha">
                  <b>{v.nome || '(sem nome)'} <span className={`etiqueta ${v.verificado ? 'etiqueta-ok' : 'etiqueta-espera'}`}>{v.verificado ? 'verificado' : 'pendente'}</span></b>
                  <small>{v.cidade || 'cidade não informada'} · {v.papel}{v.id === d.eu ? ' · você' : ''}</small>
                  {tel[v.id] && <small className="com-icone" style={{ display: 'flex', marginTop: 4 }}><Icone nome="telefone" tamanho={14} /><a href={`tel:${tel[v.id]}`}>{tel[v.id]}</a></small>}
                </div>
                <button className="botao botao-fraco" onClick={async () => { const r = await acao({ acao: 'telefone', voluntario: v.id }, 'Telefone exibido (registrado no log)'); if (r.ok) setTel((t) => ({ ...t, [v.id]: r.telefone ?? 'sem telefone' })); }}><Icone nome="telefone" tamanho={16} /> Ver</button>
                {v.id !== d.eu && <button className={`botao ${v.verificado ? '' : 'botao-verde'}`} onClick={() => acao({ acao: 'verificar', voluntario: v.id, verificado: !v.verificado })}>{v.verificado ? 'Revogar' : 'Verificar'}</button>}
                {d.papel === 'admin' && v.id !== d.eu && (
                  <select aria-label={`Papel de ${v.nome || 'voluntário'}`} value={v.papel} onChange={(e) => acao({ acao: 'papel', voluntario: v.id, papel: e.target.value })}>
                    <option value="voluntario">voluntário</option>
                    <option value="moderador">moderador</option>
                    <option value="admin">admin</option>
                  </select>
                )}
              </div>
            ))}
          </div>
        </Bloco>
      )}

      {aba === 'avisos' && (
        <>
          <Bloco titulo="Publicar aviso oficial" icone="jornal">
            <form onSubmit={(e) => { e.preventDefault(); acao({ acao: 'noticia', noticia: { ...n, horas_validade: Number(n.horas_validade) } }, 'Aviso publicado').then((r) => r.ok && setN(vazioNoticia)); }}>
              <div className="grade-form">
                <label className="campo largo">Título curto (10 a 160 letras)<input className="entrada" value={n.titulo} maxLength={160} onChange={(e) => setN({ ...n, titulo: e.target.value })} required /></label>
                <label className="campo">Cidade<input className="entrada" value={n.cidade} onChange={(e) => setN({ ...n, cidade: e.target.value })} required /></label>
                <label className="campo">Tipo de fonte
                  <select className="entrada" value={n.fonte} onChange={(e) => setN({ ...n, fonte: e.target.value })}>{Object.entries(FONTES_OFICIAIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
                <label className="campo">Nome da fonte<input className="entrada" value={n.fonte_nome} placeholder="Defesa Civil de Dourados" onChange={(e) => setN({ ...n, fonte_nome: e.target.value })} required /></label>
                <label className="campo">Vale por (horas)<input className="entrada" type="number" min={1} max={168} value={n.horas_validade} onChange={(e) => setN({ ...n, horas_validade: Number(e.target.value) })} /></label>
                <label className="campo largo">Link da fonte oficial (https)<input className="entrada" type="url" value={n.fonte_link} onChange={(e) => setN({ ...n, fonte_link: e.target.value })} required /></label>
              </div>
              <button className="botao botao-azul botao-largo" style={{ marginTop: 14 }}>Publicar aviso</button>
            </form>
          </Bloco>
          <Bloco titulo="No ar agora" icone="relogio" lado={`${d.noticias.length}`}>
            {d.noticias.length === 0 && <div className="vazio">Nenhum aviso publicado.</div>}
            <div className="linhas">
              {d.noticias.map((x) => (
                <div key={x.id} className="linha-item">
                  <div className="info-linha"><b>{x.titulo}</b><small>{x.fonte_nome} · {x.cidade} · {dataHora(x.publicada_em)} · vence {dataHora(x.expira_em)}</small></div>
                  <button className="botao botao-fraco" onClick={() => acao({ acao: 'remover_noticia', id: x.id })}><Icone nome="lixeira" tamanho={16} /> Remover</button>
                </div>
              ))}
            </div>
          </Bloco>
        </>
      )}

      {aba === 'bloqueios' && (
        <>
          <Bloco titulo="Novo bloqueio de via" icone="estrada">
            <form onSubmit={(e) => { e.preventDefault(); acao({ acao: 'bloqueio', ...b, lat: Number(b.lat), lng: Number(b.lng), horas_validade: Number(b.horas_validade) }, 'Bloqueio publicado').then((r) => r.ok && setB(vazioBloqueio)); }}>
              <div className="grade-form">
                <label className="campo">Rodovia<input className="entrada" value={b.rodovia} onChange={(e) => setB({ ...b, rodovia: e.target.value })} placeholder="BR-163" required /></label>
                <label className="campo">Trecho<input className="entrada" value={b.trecho} onChange={(e) => setB({ ...b, trecho: e.target.value })} placeholder="km 255 a 262" required /></label>
                <label className="campo">Latitude<input className="entrada" inputMode="decimal" value={b.lat} onChange={(e) => setB({ ...b, lat: e.target.value })} placeholder="-21.80" required /></label>
                <label className="campo">Longitude<input className="entrada" inputMode="decimal" value={b.lng} onChange={(e) => setB({ ...b, lng: e.target.value })} placeholder="-54.54" required /></label>
                <label className="campo">Tipo
                  <select className="entrada" value={b.tipo} onChange={(e) => setB({ ...b, tipo: e.target.value })}>
                    <option value="bloqueio_total">Bloqueio total</option><option value="meia_pista">Meia pista</option><option value="alagamento">Alagamento</option><option value="ponte_caida">Ponte caída</option><option value="desvio">Desvio</option>
                  </select>
                </label>
                <label className="campo">Fonte
                  <select className="entrada" value={b.fonte} onChange={(e) => setB({ ...b, fonte: e.target.value })}>{Object.entries(FONTES_OFICIAIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
                <label className="campo">Cidade<input className="entrada" value={b.cidade} onChange={(e) => setB({ ...b, cidade: e.target.value })} /></label>
                <label className="campo">Link da fonte (https)<input className="entrada" type="url" value={b.fonte_link} onChange={(e) => setB({ ...b, fonte_link: e.target.value })} required /></label>
              </div>
              <button className="botao botao-azul botao-largo" style={{ marginTop: 14 }}>Publicar bloqueio</button>
            </form>
          </Bloco>
          <Bloco titulo="Bloqueios ativos" icone="proibido" lado={`${d.bloqueios.length}`}>
            {d.bloqueios.length === 0 && <div className="vazio">Nenhum bloqueio ativo.</div>}
            <div className="linhas">
              {d.bloqueios.map((x) => (
                <div key={x.id} className="linha-item"><div className="info-linha"><b>{x.rodovia} · {x.trecho}</b><small>{x.tipo.replace('_', ' ')} · {x.cidade} · vence {dataHora(x.expira_em)}</small></div></div>
              ))}
            </div>
          </Bloco>
        </>
      )}

      {aba === 'locais' && (
        <Bloco titulo="Cadastrar abrigo ou ponto de doação" icone="casa">
          <form onSubmit={(e) => {
            e.preventDefault();
            acao({
              acao: 'abrigo', tabela: l.tabela, nome: l.nome, cidade: l.cidade, endereco: l.endereco, fonte: l.fonte,
              capacidade: l.capacidade ? Number(l.capacidade) : null, aceita: l.aceita.split(',').map((s) => s.trim()).filter(Boolean),
              lat: Number(l.lat), lng: Number(l.lng),
            }, 'Cadastrado').then((r) => r.ok && setL(vazioLocal));
          }}>
            <div className="segmentado" role="group" aria-label="Tipo de local">
              <button type="button" aria-pressed={l.tabela === 'abrigos'} onClick={() => setL({ ...l, tabela: 'abrigos' })}>Abrigo</button>
              <button type="button" aria-pressed={l.tabela === 'pontos_doacao'} onClick={() => setL({ ...l, tabela: 'pontos_doacao' })}>Ponto de doação</button>
            </div>
            <div className="grade-form">
              <label className="campo">Nome<input className="entrada" value={l.nome} onChange={(e) => setL({ ...l, nome: e.target.value })} required /></label>
              <label className="campo">Cidade<input className="entrada" value={l.cidade} onChange={(e) => setL({ ...l, cidade: e.target.value })} required /></label>
              <label className="campo largo">Endereço<input className="entrada" value={l.endereco} onChange={(e) => setL({ ...l, endereco: e.target.value })} required /></label>
              <label className="campo">Latitude<input className="entrada" inputMode="decimal" value={l.lat} onChange={(e) => setL({ ...l, lat: e.target.value })} required /></label>
              <label className="campo">Longitude<input className="entrada" inputMode="decimal" value={l.lng} onChange={(e) => setL({ ...l, lng: e.target.value })} required /></label>
              {l.tabela === 'abrigos' && <label className="campo">Capacidade<input className="entrada" type="number" min={0} value={l.capacidade} onChange={(e) => setL({ ...l, capacidade: e.target.value })} /></label>}
              <label className="campo">Aceita (separe por vírgula)<input className="entrada" value={l.aceita} onChange={(e) => setL({ ...l, aceita: e.target.value })} placeholder="pets, roupas, água" /></label>
              <label className="campo largo">Fonte da informação<input className="entrada" value={l.fonte} onChange={(e) => setL({ ...l, fonte: e.target.value })} placeholder="Prefeitura de Aquidauana" /></label>
            </div>
            <button className="botao botao-azul botao-largo" style={{ marginTop: 14 }}>Cadastrar</button>
          </form>
        </Bloco>
      )}
    </>
  );
}
