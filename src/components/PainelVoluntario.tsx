'use client';
// Painel de monitoramento: mapa ao vivo (Supabase Realtime) + fila ordenada por RISCO.
// Se o Realtime cair ou a cota acabar, entra em "modo econômico" (consulta a cada 30 s) — com aviso.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { chamar, postar } from '@/lib/cliente/api';
import { clienteRealtime } from '@/lib/cliente/realtime';
import { LISTA_TIPOS, STATUS_PEDIDO, TIPOS_AJUDA } from '@/lib/shared/config';
import { corMarcador, minutosEsperando, nivelAlerta, pontuacao, textoEspera, type PedidoMapa } from '@/lib/shared/prioridade';
import { MapaDinamico } from './mapa/MapaDinamico';
import type { MapaRef } from './mapa/Mapa';
import { useDadosPublicos } from './useDadosPublicos';
import { horaCurta, useNoticias, type Noticia } from './useNoticias';

type Perfil = { id: string; nome: string; cidade: string; papel: string; verificado: boolean };
type Sessao = { perfil: Perfil; aal2: boolean; realtime: { token: string; expiraEm?: number } | null };
type Meu = { pedido_id: string; aceito_em: string; prazo_ate: string };

const ESTADOS_ATIVOS = ['aberto', 'em_atendimento', 'aguardando_confirmacao'];

export function PainelVoluntario() {
  const router = useRouter();
  const mapa = useRef<MapaRef>(null);
  const busca = useRef<HTMLInputElement>(null);
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [pedidos, setPedidos] = useState<Map<string, PedidoMapa>>(new Map());
  const [meus, setMeus] = useState<Meu[]>([]);
  const [conexao, setConexao] = useState<'conectando' | 'vivo' | 'economico'>('conectando');
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [agora, setAgora] = useState(Date.now());
  const [f, setF] = useState({ cidade: '', tipo: '', urgencia: '', espera: '', status: 'aberto', texto: '' });
  const camadas = useDadosPublicos(false);
  const { noticias, setNoticias } = useNoticias(true, 5 * 60000);

  // ---------- carga inicial / recarga ----------
  const carregarFila = useCallback(async () => {
    const r = await chamar<{ pedidos: PedidoMapa[]; meus: Meu[] }>('/api/voluntario/fila');
    if (!r.ok) {
      if (r.status === 401) router.replace('/entrar');
      return;
    }
    setPedidos(new Map(r.pedidos.map((p) => [p.id, p])));
    setMeus(r.meus);
  }, [router]);

  const carregarSessao = useCallback(async () => {
    const r = await chamar<Sessao>('/api/voluntario/sessao');
    if (!r.ok) {
      if (r.status === 401) router.replace('/entrar');
      return null;
    }
    setSessao(r);
    return r;
  }, [router]);

  useEffect(() => {
    carregarSessao();
    carregarFila();
    const t = setInterval(() => setAgora(Date.now()), 30000);
    return () => clearInterval(t);
  }, [carregarSessao, carregarFila]);

  // ---------- Realtime (pausa com a aba escondida) ----------
  useEffect(() => {
    if (!sessao?.realtime) return;
    const sb = clienteRealtime();
    let canal: RealtimeChannel | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let renovar: ReturnType<typeof setTimeout> | null = null;

    const modoEconomico = () => {
      setConexao('economico');
      if (!poll) poll = setInterval(() => !document.hidden && carregarFila(), 30000);
    };

    const ligar = async (token: string, expiraEm?: number) => {
      await sb.realtime.setAuth(token);
      canal = sb
        .channel('painel-voluntario')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_mapa' }, (ev) => {
          setPedidos((atual) => {
            const novo = new Map(atual);
            if (ev.eventType === 'DELETE') novo.delete((ev.old as { id: string }).id);
            else {
              const p = ev.new as PedidoMapa;
              if (ESTADOS_ATIVOS.includes(p.status)) novo.set(p.id, p);
              else novo.delete(p.id);
            }
            return novo;
          });
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'noticias' }, (ev) => {
          setNoticias((l) => [ev.new as Noticia, ...l]);
        })
        .subscribe((estado) => {
          if (estado === 'SUBSCRIBED') {
            setConexao('vivo');
            if (poll) {
              clearInterval(poll);
              poll = null;
            }
          } else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') {
            modoEconomico();
          }
        });
      // Renova o token curto antes de vencer (pede de novo ao servidor).
      if (expiraEm) {
        const ms = Math.max(30000, expiraEm * 1000 - Date.now() - 120000);
        renovar = setTimeout(async () => {
          const s = await carregarSessao();
          if (s?.realtime) await sb.realtime.setAuth(s.realtime.token);
        }, ms);
      }
    };

    const desligar = () => {
      if (canal) sb.removeChannel(canal);
      canal = null;
    };

    const aoMudarVisibilidade = async () => {
      if (document.hidden) {
        desligar(); // economiza bateria e conexões da cota grátis
      } else if (!canal) {
        await carregarFila();
        const s = await carregarSessao();
        if (s?.realtime) ligar(s.realtime.token, s.realtime.expiraEm);
      }
    };

    ligar(sessao.realtime.token, sessao.realtime.expiraEm);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      desligar();
      if (poll) clearInterval(poll);
      if (renovar) clearTimeout(renovar);
    };
    // só reconecta quando muda o usuário
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessao?.perfil.id]);

  // ---------- fila por RISCO ----------
  const lista = useMemo(() => {
    const t = f.texto.trim().toLowerCase();
    return [...pedidos.values()]
      .filter((p) => (f.status ? p.status === f.status : true))
      .filter((p) => (f.cidade ? p.cidade === f.cidade : true))
      .filter((p) => (f.tipo ? p.tipo === f.tipo : true))
      .filter((p) => (f.urgencia === 'alta' ? p.urgencia === 'alta' || p.tipo === 'resgate' : true))
      .filter((p) => (f.espera ? minutosEsperando(p, agora) >= Number(f.espera) : true))
      .filter((p) => (t ? p.cidade.toLowerCase().includes(t) : true))
      .sort((a, b) => pontuacao(b, agora) - pontuacao(a, agora));
  }, [pedidos, f, agora]);

  const cidades = useMemo(() => [...new Set([...pedidos.values()].map((p) => p.cidade))].sort(), [pedidos]);
  const selecionado = sel ? pedidos.get(sel) ?? null : null;

  const selecionar = useCallback(
    (id: string) => {
      setSel(id);
      setMsg(null);
      const p = pedidos.get(id);
      if (p) mapa.current?.voarPara(p.lng, p.lat, 14);
    },
    [pedidos],
  );

  // ---------- atalhos de teclado ----------
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      const alvo = ev.target as HTMLElement;
      if (alvo.tagName === 'INPUT' || alvo.tagName === 'SELECT' || alvo.tagName === 'TEXTAREA') {
        if (ev.key === 'Escape') alvo.blur();
        return;
      }
      const i = lista.findIndex((p) => p.id === sel);
      if (ev.key === 'j' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        const p = lista[Math.min(lista.length - 1, i + 1)];
        if (p) selecionar(p.id);
      } else if (ev.key === 'k' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const p = lista[Math.max(0, i - 1)];
        if (p) selecionar(p.id);
      } else if (ev.key === '/') {
        ev.preventDefault();
        busca.current?.focus();
      } else if (ev.key === 'Escape') setSel(null);
      else if (ev.key === 'r') carregarFila();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [lista, sel, selecionar, carregarFila]);

  // Busca de bairro/lugar (Nominatim/OSM, gratuito, 1 consulta por Enter — política de uso deles).
  const buscarLugar = async () => {
    const q = f.texto.trim();
    if (q.length < 3 || cidades.some((c) => c.toLowerCase().includes(q.toLowerCase()))) return;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q + ', Mato Grosso do Sul')}`, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      if (j?.[0]) {
        mapa.current?.voarPara(Number(j[0].lon), Number(j[0].lat), 13);
        setF((x) => ({ ...x, texto: '' }));
      } else setMsg('Lugar não encontrado.');
    } catch {
      setMsg('Busca de lugar indisponível.');
    }
  };

  const aceitar = async (id: string) => {
    setOcupado(true);
    const r = await postar<{ prazo: string }>(`/api/voluntario/pedidos/${id}`, { acao: 'aceitar' });
    setOcupado(false);
    if (!r.ok) {
      setMsg(r.erro);
      carregarFila();
      return;
    }
    router.push(`/ajudar/pedido/${id}`);
  };

  const denunciar = async (id: string) => {
    const r = await postar(`/api/pedidos/${id}/denuncia`, { motivo: 'falso' });
    setMsg(r.ok ? 'Denúncia registrada. A moderação vai olhar.' : r.erro);
  };

  return (
    <div className="painel">
      <div className="painel-filtros" role="search">
        <span className={`status-conexao ${conexao === 'vivo' ? 'vivo' : 'economico'}`}>
          {conexao === 'vivo' ? '● AO VIVO' : conexao === 'economico' ? '◐ Modo econômico (atualiza a cada 30 s)' : '○ Conectando…'}
        </span>
        <select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="aberto">Esperando ajuda</option>
          <option value="em_atendimento">Alguém indo</option>
          <option value="aguardando_confirmacao">Falta confirmar</option>
          <option value="">Todos ativos</option>
        </select>
        <select aria-label="Cidade" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })}>
          <option value="">Todas as cidades</option>
          {cidades.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Tipo de ajuda" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
          <option value="">Todo tipo</option>
          {LISTA_TIPOS.map((t) => <option key={t} value={t}>{TIPOS_AJUDA[t].rotulo}</option>)}
        </select>
        <select aria-label="Urgência" value={f.urgencia} onChange={(e) => setF({ ...f, urgencia: e.target.value })}>
          <option value="">Qualquer urgência</option>
          <option value="alta">Só urgentes</option>
        </select>
        <select aria-label="Tempo esperando" value={f.espera} onChange={(e) => setF({ ...f, espera: e.target.value })}>
          <option value="">Qualquer espera</option>
          <option value="60">+1 h esperando</option>
          <option value="180">+3 h esperando</option>
        </select>
        <input ref={busca} aria-label="Buscar cidade ou bairro" placeholder="Cidade ou bairro (/)" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && buscarLugar()} />
        <span className="atalhos"><kbd>j</kbd>/<kbd>k</kbd> navegar · <kbd>/</kbd> buscar · <kbd>Esc</kbd> fechar · <kbd>r</kbd> recarregar</span>
      </div>

      <div className="painel-corpo">
        <MapaDinamico ref={mapa} pedidos={[...pedidos.values()]} abrigos={camadas.abrigos} pontos={camadas.pontos} bloqueios={camadas.bloqueios} selecionado={sel} onSelecionar={selecionar} />

        <div className="painel-lista" aria-label="Fila de prioridade">
          {sessao && !sessao.perfil.verificado && (
            <div className="alerta" style={{ margin: 8 }}>
              Seu cadastro ainda <b>não foi verificado</b>. Você vê a fila, mas só pode aceitar depois que um moderador conferir seu telefone. <Link href="/perfil">Completar perfil</Link>
            </div>
          )}
          {meus.length > 0 && (
            <div className="ok" style={{ margin: 8 }}>
              <b>Meus atendimentos:</b>{' '}
              {meus.map((m) => (
                <Link key={m.pedido_id} href={`/ajudar/pedido/${m.pedido_id}`} className="botao botao-verde" style={{ margin: 4 }}>Abrir atendimento</Link>
              ))}
            </div>
          )}
          <p className="pequeno" style={{ padding: '0 8px' }}>{lista.length} pedido(s) · ordem por risco, não por chegada · <Link href="/perfil">Perfil</Link></p>
          {lista.map((p) => {
            const min = minutosEsperando(p, agora);
            return (
              <button key={p.id} type="button" className={`item-pedido ${p.id === sel ? 'sel' : ''}`} onClick={() => selecionar(p.id)} aria-pressed={p.id === sel}>
                <span className="cor" style={{ background: corMarcador(p, agora) }} aria-hidden="true" />
                <span>
                  <b>{TIPOS_AJUDA[p.tipo].emoji} {TIPOS_AJUDA[p.tipo].rotulo}</b> · {p.pessoas} pess. · {p.cidade}
                  <br />
                  <span className="pequeno">
                    {p.tem_vulneravel && '👶👴 vulnerável · '}
                    {p.urgencia === 'alta' && 'URGENTE · '}
                    {p.denunciado && '⚠️ denunciado · '}
                    {STATUS_PEDIDO[p.status]}
                  </span>
                </span>
                <span className="pequeno"><b>{textoEspera(min)}</b></span>
              </button>
            );
          })}
        </div>

        <aside className="painel-noticias" aria-label="Avisos oficiais">
          <h2 style={{ fontSize: '1rem' }}>Avisos oficiais</h2>
          {noticias.length === 0 && <p>Nenhum aviso oficial no momento.</p>}
          {noticias.map((n) => (
            <p key={n.id}>
              <b>{horaCurta(n.publicada_em)}</b> · {n.cidade} · <b>{n.fonte_nome}</b>: {n.titulo}{' '}
              <a href={n.fonte_link} target="_blank" rel="noopener noreferrer nofollow">fonte</a>
            </p>
          ))}
        </aside>
      </div>

      {selecionado && (
        <div className="detalhe" role="dialog" aria-label="Detalhe do pedido">
          <div className="linha" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>{TIPOS_AJUDA[selecionado.tipo].emoji} {TIPOS_AJUDA[selecionado.tipo].rotulo}</h2>
            <button className="botao botao-fraco" onClick={() => setSel(null)} aria-label="Fechar">✕</button>
          </div>
          <p>
            <b>{selecionado.pessoas}</b> pessoa(s) · {selecionado.cidade} · esperando <b>{textoEspera(minutosEsperando(selecionado, agora))}</b>
            <br />
            Nível de alerta: <b>{['', 'amarelo', 'laranja', 'VERMELHO'][nivelAlerta(selecionado, agora)]}</b>
            {selecionado.tem_vulneravel && ' · tem criança/idoso/doente'}
            {selecionado.urgencia === 'alta' && ' · PERIGO AGORA'}
          </p>
          {selecionado.denunciado && <div className="alerta">Este pedido foi denunciado e aguarda moderação. Vá com cuidado redobrado.</div>}
          <p className="pequeno">O ponto no mapa está deslocado 200–500 m. Endereço e telefone aparecem só depois de aceitar — e fica registrado que você viu.</p>
          {msg && <div className="info" role="status">{msg}</div>}
          <div className="grade-botoes">
            {selecionado.status === 'aberto' ? (
              <button className="botao botao-verde" disabled={ocupado || !sessao?.perfil.verificado} onClick={() => aceitar(selecionado.id)}>🤝 Vou ajudar</button>
            ) : (
              <span className="pequeno">{STATUS_PEDIDO[selecionado.status]}</span>
            )}
            <button className="botao botao-fraco" onClick={() => denunciar(selecionado.id)}>⚠️ Parece falso</button>
          </div>
        </div>
      )}
    </div>
  );
}
