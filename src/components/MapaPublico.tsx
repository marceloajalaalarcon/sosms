'use client';
// Tela inicial: painel (lista por risco) + mapa. Só dados PÚBLICOS: ponto borrado 200–500 m,
// tipo, cidade, nº de pessoas e espera. Endereço e telefone nunca chegam aqui — só o servidor
// os entrega, e só a quem aceitou o pedido.
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapaDinamico } from './mapa/MapaDinamico';
import type { MapaRef } from './mapa/Mapa';
import { useDadosPublicos } from './useDadosPublicos';
import { useNoticias } from './useNoticias';
import { PilulaNoticias } from './PilulaNoticias';
import { CartaoPedido, classeNivel, seloPedido } from './CartaoPedido';
import { Icone, IconeTipo, Marca } from './Icone';
import { COR_NIVEL, COR_STATUS, minutosEsperando, pontuacao, textoEspera, type PedidoMapa } from '@/lib/shared/prioridade';
import { STATUS_PEDIDO, TIPOS_AJUDA, type TipoAjuda } from '@/lib/shared/config';

export const FILTROS: { id: string; rotulo: string; tipos: TipoAjuda[] | null }[] = [
  { id: 'todos', rotulo: 'Todos', tipos: null },
  { id: 'resgate', rotulo: 'Resgate', tipos: ['resgate', 'barco'] },
  { id: 'agua', rotulo: 'Água e comida', tipos: ['agua', 'comida'] },
  { id: 'abrigo', rotulo: 'Abrigo', tipos: ['abrigo'] },
  { id: 'remedio', rotulo: 'Remédio', tipos: ['remedio'] },
  { id: 'outro', rotulo: 'Outro', tipos: ['outro'] },
];

export function Legenda() {
  return (
    <div className="legenda" aria-label="Legenda">
      <span><i className="bolinha" style={{ background: COR_NIVEL[3] }} /> Urgente</span>
      <span><i className="bolinha" style={{ background: COR_NIVEL[2] }} /> Alto</span>
      <span><i className="bolinha" style={{ background: COR_NIVEL[1] }} /> Atenção</span>
      <span><i className="bolinha" style={{ background: COR_STATUS.em_atendimento }} /> Alguém indo</span>
      <span><i className="bolinha" style={{ background: '#1f9d63' }} /> Abrigo · <i className="bolinha" style={{ background: '#7048e8' }} /> Doação</span>
      <span><i className="bolinha" style={{ background: '#0b2233', boxShadow: '0 0 0 2px #f5a300' }} /> Estrada bloqueada</span>
    </div>
  );
}

export function CaixaPrivacidade() {
  return (
    <div className="privacidade">
      <div><Icone nome="olho" tamanho={17} traco={2.3} /><span><b>Local borrado no mapa público</b> (200–500 m). O ponto exato só aparece para o voluntário que aceitou.</span></div>
      <div><Icone nome="cadeado" tamanho={17} traco={2.3} /><span><b>Nome, telefone e endereço criptografados</b> campo a campo. Sem a chave, um vazamento do banco é só texto embaralhado.</span></div>
      <div><Icone nome="telefone" tamanho={17} traco={2.3} /><span><b>Telefone só depois do aceite</b>, com registro de quem viu. Pedido expira em 24 h.</span></div>
    </div>
  );
}

export function MapaPublico() {
  const d = useDadosPublicos(true);
  const avisos = useNoticias(true);
  const mapa = useRef<MapaRef>(null);
  const [filtro, setFiltro] = useState('todos');
  const [texto, setTexto] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 30000); // o alerta cresce mesmo sem dado novo
    return () => clearInterval(t);
  }, []);

  const lista = useMemo(() => {
    const tipos = FILTROS.find((f) => f.id === filtro)?.tipos;
    const q = texto.trim().toLocaleLowerCase('pt-BR');
    return d.pedidos
      .filter((p) => !tipos || tipos.includes(p.tipo))
      .filter((p) => !q || p.cidade.toLocaleLowerCase('pt-BR').includes(q))
      .sort((a, b) => pontuacao(b, agora) - pontuacao(a, agora));
  }, [d.pedidos, filtro, texto, agora]);

  const esperando = d.pedidos.filter((p) => p.status === 'aberto').length;
  const indo = d.pedidos.length - esperando;
  const selecionado: PedidoMapa | null = sel ? d.pedidos.find((p) => p.id === sel) ?? null : null;

  const escolher = (p: PedidoMapa) => {
    setSel(p.id);
    mapa.current?.voarPara(p.lng, p.lat, 14.5);
  };

  return (
    <section className="app" aria-label="Mapa de pedidos de ajuda">
      <aside className="app-painel" aria-label="Pedidos">
        <div className="app-rolagem">
          <Marca />
          <nav className="app-links" aria-label="Outras páginas">
            <Link href="/abrigos">Abrigos e doações</Link>
            <Link href="/noticias">Avisos oficiais</Link>
            <Link href="/meu-pedido">Meu pedido</Link>
            <Link href="/privacidade">Privacidade</Link>
          </nav>

          <div className="modo" role="group" aria-label="O que você quer fazer">
            <Link href="/pedir" className="modo-sos"><Icone nome="alerta" tamanho={17} traco={2.4} /> Preciso de ajuda</Link>
            <Link href="/ajudar"><Icone nome="coracao" tamanho={17} traco={2.4} /> Quero ajudar</Link>
          </div>

          <label className="busca">
            <Icone nome="busca" tamanho={19} traco={2.4} />
            <span className="sr">Filtrar por cidade</span>
            <input type="search" placeholder="Filtrar por cidade…" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={60} />
          </label>

          <div className="numeros" aria-label="Resumo">
            <div className="numero quente"><b>{esperando}</b><span>esperando ajuda</span></div>
            <div className="numero bom"><b>{indo}</b><span>com alguém indo</span></div>
            <div className="numero"><b>{d.bloqueios.length}</b><span>trechos bloqueados</span></div>
          </div>

          <div className="secao">
            <h2>Pedidos abertos</h2>
            <span>{lista.length} {lista.length === 1 ? 'pedido' : 'pedidos'} · por risco</span>
          </div>

          <div className="chips" role="group" aria-label="Filtrar por tipo">
            {FILTROS.map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.rotulo}</button>
            ))}
          </div>

          <div className="lista">
            {lista.map((p, i) => (
              <CartaoPedido key={p.id} p={p} posicao={i + 1} agora={agora} selecionado={p.id === sel} onClick={() => escolher(p)} />
            ))}
          </div>
          {lista.length === 0 && (
            <div className="vazio">
              {d.pedidos.length === 0 ? 'Nenhum pedido aberto agora.' : 'Nenhum pedido com esse filtro.'}
              {filtro !== 'todos' || texto ? <><br />Toque em “Todos” para ver de novo.</> : null}
            </div>
          )}
          {d.falhou && d.atualizadoEm && (
            <p className="pequeno" role="status">Sem atualização desde {new Date(d.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Tentando de novo…</p>
          )}

          <CaixaPrivacidade />
        </div>
      </aside>

      <div className="app-mapa">
        <MapaDinamico ref={mapa} pedidos={d.pedidos} abrigos={d.abrigos} pontos={d.pontos} bloqueios={d.bloqueios} selecionado={sel} onSelecionar={(id) => setSel(id)} />
        <PilulaNoticias noticias={avisos.noticias} ultimaAtualizacao={avisos.ultimaAtualizacao} falhou={avisos.falhou} />
        <Legenda />

        {selecionado && (
          <div className={`detalhe ${classeNivel(selecionado, agora)}`} role="dialog" aria-label="Detalhe do pedido">
            <button type="button" className="detalhe-fechar" aria-label="Fechar detalhe" onClick={() => setSel(null)}><Icone nome="x" tamanho={18} /></button>
            <span className="selo">{seloPedido(selecionado, agora)} · {selecionado.status === 'aberto' ? `esperando há ${textoEspera(minutosEsperando(selecionado, agora))}` : STATUS_PEDIDO[selecionado.status]}</span>
            <h3 className="com-icone"><IconeTipo tipo={selecionado.tipo} tamanho={34} />{TIPOS_AJUDA[selecionado.tipo].rotulo}</h3>
            <p>
              {selecionado.cidade} · {selecionado.pessoas} {selecionado.pessoas === 1 ? 'pessoa' : 'pessoas'}
              {selecionado.tem_vulneravel ? ' · tem criança, idoso ou doente' : ''}
            </p>
            <p>Local aproximado, de propósito: a pessoa está dentro do círculo vermelho. Endereço e telefone só aparecem para o voluntário verificado que aceitar.</p>
            <div className="acoes">
              <Link href="/ajudar" className="botao botao-verde">Quero ajudar</Link>
              <button type="button" className="botao" onClick={() => setSel(null)}>Fechar</button>
            </div>
          </div>
        )}

        <Link href="/pedir" className="sos-flutuante" prefetch>
          <Icone nome="mais" tamanho={21} traco={2.5} /> Pedir ajuda
        </Link>
      </div>
    </section>
  );
}
