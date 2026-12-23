'use client';
// Painel de monitoramento: mapa ao vivo (Supabase Realtime) + fila ordenada por RISCO.
// Se o Realtime cair ou a cota acabar, entra em "modo econômico" (consulta a cada 10 s e tenta religar) — com aviso.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { chamar, postar } from '@/lib/cliente/api';
import { clienteRealtime } from '@/lib/cliente/realtime';
import { STATUS_PEDIDO, TIPOS_AJUDA } from '@/lib/shared/config';
import { minutosEsperando, nivelAlerta, pontuacao, textoEspera, type PedidoMapa } from '@/lib/shared/prioridade';
import { CartaoPedido, classeNivel, seloPedido } from './CartaoPedido';
import { PilulaNoticias } from './PilulaNoticias';
import { FILTROS, Legenda } from './MapaPublico';
import { Icone, IconeTipo, Marca } from './Icone';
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
  const [f, setF] = useState({ cidade: '', tipo: 'todos', urgencia: '', espera: '', status: 'aberto', texto: '' });
  const camadas = useDadosPublicos(false);
  const { noticias, setNoticias, ultimaAtualizacao, falhou } = useNoticias(true);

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
    let religar: ReturnType<typeof setTimeout> | null = null;
    let falhas = 0;
    let ativo = true;

    // Tempo real caiu: consulta a cada 10 s E tenta religar (5 s, 10 s, 20 s… até 60 s).
    // Antes ficava preso em 30 s para sempre.
    const modoEconomico = () => {
      setConexao('economico');
      if (!poll) poll = setInterval(() => !document.hidden && carregarFila(), 10000);
      if (religar || !ativo || document.hidden) return;
      const espera = Math.min(60000, 5000 * 2 ** falhas++);
      religar = setTimeout(async () => {
        religar = null;
        if (!ativo || document.hidden) return;
        desligar();
        const s = await carregarSessao();
        if (s?.realtime) ligar(s.realtime.token, s.realtime.expiraEm);
      }, espera);
    };

    // Renova o token curto SEMPRE antes de vencer (antes renovava só uma vez e o canal caía).
    const agendarRenovacao = (expiraEm?: number) => {
      if (renovar) clearTimeout(renovar);
      if (!expiraEm) return;
      const ms = Math.max(30000, expiraEm * 1000 - Date.now() - 120000);
      renovar = setTimeout(async () => {
        const s = await carregarSessao();
        if (s?.realtime && ativo) {
          await sb.realtime.setAuth(s.realtime.token);
          agendarRenovacao(s.realtime.expiraEm);
        }
      }, ms);
    };

    const ligar = async (token: string, expiraEm?: number) => {
      await sb.realtime.setAuth(token);
      if (!ativo) return;
      const este = sb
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
        });
      canal = este;
      este.subscribe((estado) => {
          // Aviso de um canal antigo (já trocado/fechado por nós) não conta: evita religar em ciclo.
          if (canal !== este || !ativo) return;
          if (estado === 'SUBSCRIBED') {
            setConexao('vivo');
            falhas = 0;
            carregarFila(); // pega o que mudou enquanto estava desconectado
            if (poll) {
              clearInterval(poll);
              poll = null;
            }
          } else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') {
            modoEconomico();
          }
        });
      agendarRenovacao(expiraEm);
    };

    const desligar = () => {
      const c = canal;
      canal = null; // antes de remover: o "CLOSED" que vem depois é ignorado
      if (c) sb.removeChannel(c);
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
      ativo = false;
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      desligar();
      if (poll) clearInterval(poll);
      if (renovar) clearTimeout(renovar);
      if (religar) clearTimeout(religar);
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
      .filter((p) => { const t = FILTROS.find((x) => x.id === f.tipo)?.tipos; return !t || t.includes(p.tipo); })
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

  const contagem = useMemo(() => {
    const v = [...pedidos.values()];
    return { aberto: v.filter((p) => p.status === 'aberto').length, indo: v.filter((p) => p.status !== 'aberto').length };
  }, [pedidos]);

  return (
    <section className="app" aria-label="Painel de quem ajuda">
      <aside className="app-painel" aria-label="Fila de prioridade">
        <div className="app-rolagem">
          <Marca />
          <nav className="app-links" aria-label="Outras páginas">
            <Link href="/">Mapa público</Link>
            <Link href="/abrigos">Abrigos</Link>
            <Link href="/perfil">Meu perfil</Link>
            {sessao && ['moderador', 'admin'].includes(sessao.perfil.papel) && <Link href="/moderacao">Moderação</Link>}
          </nav>

          <div className="modo" role="group" aria-label="Modo de uso">
            <Link href="/pedir" className="modo-sos"><Icone nome="alerta" tamanho={17} traco={2.4} /> Preciso de ajuda</Link>
            <span aria-current="page"><Icone nome="coracao" tamanho={17} traco={2.4} /> Quero ajudar</span>
          </div>

          <div className="linha" style={{ marginBottom: 10 }}>
            <span className={`status-conexao ${conexao === 'vivo' ? 'vivo' : 'economico'}`} role="status">
              <span className={`ponto-vivo ${conexao === 'vivo' ? '' : 'parado'}`} aria-hidden="true" />
              {conexao === 'vivo' ? 'AO VIVO' : conexao === 'economico' ? 'Reconectando · atualiza a cada 10 s' : 'Conectando…'}
            </span>
            {sessao && <span className="pequeno">Olá, {sessao.perfil.nome || 'voluntário'}</span>}
          </div>

          <label className="busca" role="search">
            <Icone nome="busca" tamanho={19} traco={2.4} />
            <span className="sr">Buscar cidade ou bairro</span>
            <input ref={busca} type="search" placeholder="Cidade ou bairro (Enter busca no mapa)" maxLength={80} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && buscarLugar()} />
          </label>

          <div className="numeros" aria-label="Resumo">
            <div className="numero quente"><b>{contagem.aberto}</b><span>esperando ajuda</span></div>
            <div className="numero bom"><b>{contagem.indo}</b><span>com alguém indo</span></div>
            <div className="numero"><b>{camadas.bloqueios.length}</b><span>trechos bloqueados</span></div>
          </div>

          {sessao && !sessao.perfil.verificado && (
            <div className="alerta">Seu cadastro ainda <b>não foi verificado</b>. Você vê a fila, mas só aceita depois que um moderador conferir seu telefone. <Link href="/perfil">Completar perfil</Link></div>
          )}
          {meus.length > 0 && (
            <div className="ok">
              <b>Meus atendimentos</b>
              <div className="linha" style={{ marginTop: 8 }}>
                {meus.map((m, i) => (
                  <Link key={m.pedido_id} href={`/ajudar/pedido/${m.pedido_id}`} className="botao botao-verde">Abrir atendimento {meus.length > 1 ? i + 1 : ''}</Link>
                ))}
              </div>
            </div>
          )}

          <div className="secao">
            <h2>Fila por risco</h2>
            <span>{lista.length} {lista.length === 1 ? 'pedido' : 'pedidos'}</span>
          </div>

          <div className="chips" role="group" aria-label="Filtrar por tipo">
            {FILTROS.map((x) => (
              <button key={x.id} type="button" className="chip" aria-pressed={f.tipo === x.id} onClick={() => setF({ ...f, tipo: x.id })}>{x.rotulo}</button>
            ))}
          </div>
          <div className="filtros-extra">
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
            <select aria-label="Urgência" value={f.urgencia} onChange={(e) => setF({ ...f, urgencia: e.target.value })}>
              <option value="">Qualquer urgência</option>
              <option value="alta">Só urgentes</option>
            </select>
            <select aria-label="Tempo esperando" value={f.espera} onChange={(e) => setF({ ...f, espera: e.target.value })}>
              <option value="">Qualquer espera</option>
              <option value="60">+1 h esperando</option>
              <option value="180">+3 h esperando</option>
            </select>
          </div>

          <div className="lista">
            {lista.map((p, i) => (
              <CartaoPedido key={p.id} p={p} posicao={i + 1} agora={agora} selecionado={p.id === sel} onClick={() => selecionar(p.id)} />
            ))}
          </div>
          {lista.length === 0 && <div className="vazio">Nenhum pedido com esses filtros.</div>}
          <p className="atalhos"><kbd>j</kbd>/<kbd>k</kbd> navegar · <kbd>/</kbd> buscar · <kbd>Esc</kbd> fechar · <kbd>r</kbd> recarregar</p>

          <section className="avisos-painel" aria-label="Avisos oficiais">
            <div className="secao"><h2>Avisos oficiais</h2><span>{noticias.length}</span></div>
            {noticias.length === 0 && <p>Nenhum aviso oficial no momento.</p>}
            {noticias.map((n) => (
              <p key={n.id}>
                <b>{horaCurta(n.publicada_em)}</b> · {n.cidade} · <b>{n.fonte_nome}</b>: {n.titulo}{' '}
                <a href={n.fonte_link} target="_blank" rel="noopener noreferrer nofollow">fonte</a>
              </p>
            ))}
          </section>
        </div>
      </aside>

      <div className="app-mapa">
        <MapaDinamico ref={mapa} pedidos={[...pedidos.values()]} abrigos={camadas.abrigos} pontos={camadas.pontos} bloqueios={camadas.bloqueios} selecionado={sel} onSelecionar={selecionar} />
        <PilulaNoticias noticias={noticias} ultimaAtualizacao={ultimaAtualizacao} falhou={falhou} />
        <Legenda />

        {selecionado && (
          <div className={`detalhe ${classeNivel(selecionado, agora)}`} role="dialog" aria-label="Detalhe do pedido">
            <button type="button" className="detalhe-fechar" aria-label="Fechar detalhe" onClick={() => setSel(null)}><Icone nome="x" tamanho={18} /></button>
            <span className="selo">{seloPedido(selecionado, agora)} · {selecionado.status === 'aberto' ? `esperando há ${textoEspera(minutosEsperando(selecionado, agora))}` : STATUS_PEDIDO[selecionado.status]}</span>
            <h3 className="com-icone"><IconeTipo tipo={selecionado.tipo} tamanho={34} />{TIPOS_AJUDA[selecionado.tipo].rotulo}</h3>
            <p>
              <b>{selecionado.pessoas}</b> {selecionado.pessoas === 1 ? 'pessoa' : 'pessoas'} · {selecionado.cidade} · nível {['', 'atenção', 'alto', 'URGENTE'][nivelAlerta(selecionado, agora)]}
              {selecionado.tem_vulneravel && ' · tem criança, idoso ou doente'}
              {selecionado.urgencia === 'alta' && ' · PERIGO AGORA'}
            </p>
            {selecionado.denunciado && <div className="alerta">Pedido denunciado, aguardando moderação. Cuidado redobrado.</div>}
            <p>Ponto deslocado 200–500 m. Endereço e telefone só depois de aceitar, e fica registrado que você viu.</p>
            {msg && <div className="info" role="status">{msg}</div>}
            <div className="acoes">
              {selecionado.status === 'aberto' ? (
                <button type="button" className="botao botao-verde" disabled={ocupado || !sessao?.perfil.verificado} onClick={() => aceitar(selecionado.id)}>Vou ajudar</button>
              ) : (
                <span className="pequeno">{STATUS_PEDIDO[selecionado.status]}</span>
              )}
              <button type="button" className="botao" onClick={() => denunciar(selecionado.id)}>Parece falso</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
