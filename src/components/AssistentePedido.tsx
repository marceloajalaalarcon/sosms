'use client';
// Pedir ajuda: 1 pergunta por tela, botões grandes, sem conta e sem senha.
// O pedido é SALVO NO CELULAR antes de enviar (fila offline).
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CIDADES_MS, EMERGENCIA, LISTA_TIPOS, REGIAO, TIPOS_AJUDA, VULNERAVEIS, type TipoAjuda } from '@/lib/shared/config';
import { normalizarTelefone } from '@/lib/shared/validacao';
import { enfileirar, lerFila, novoToken, ouvirFila, processarFila, type ItemFila } from '@/lib/cliente/fila-offline';
import { comprimirFoto } from '@/lib/cliente/imagem';
import { carregarTurnstile, prepararTokenTurnstile } from '@/lib/cliente/turnstile';
import { cidadeDoPonto, obterLocalizacao, textoPrecisao } from '@/lib/cliente/localizacao';
import { MapaDinamico } from './mapa/MapaDinamico';
import { Icone, IconeTipo } from './Icone';
import { CodigoEntrega } from './MeusPedidos';

type Estado = {
  tipo: TipoAjuda | null;
  urgente: boolean | null;
  pessoas: number;
  vulneraveis: string[];
  lat: number | null;
  lng: number | null;
  precisao: number | null;
  cidade: string;
  endereco: string;
  telefone: string;
  nome: string;
  descricao: string;
  foto: Blob | null;
  consentimento: boolean;
  /** O que foi preenchido sozinho a partir do ponto (para não trocar o que a pessoa digitou). */
  auto: { cidade: string; endereco: string };
};

const INICIAL: Estado = { tipo: null, urgente: null, pessoas: 1, vulneraveis: [], lat: null, lng: null, precisao: null, cidade: '', endereco: '', telefone: '', nome: '', descricao: '', foto: null, consentimento: false, auto: { cidade: '', endereco: '' } };
const PASSOS = ['tipo', 'perigo', 'pessoas', 'vulneraveis', 'local', 'contato', 'foto', 'enviar'] as const;
type Passo = (typeof PASSOS)[number];

const dentroDaRegiao = (lat: number, lng: number) =>
  lat >= REGIAO.limites.latMin && lat <= REGIAO.limites.latMax && lng >= REGIAO.limites.lngMin && lng <= REGIAO.limites.lngMax;

export function AssistentePedido() {
  const [e, setE] = useState<Estado>(INICIAL);
  const [passo, setPasso] = useState<Passo>('tipo');
  const [gps, setGps] = useState<'parado' | 'buscando' | 'ok' | 'falhou'>('parado');
  const [mostrarMapa, setMostrarMapa] = useState(false);
  const [idEnviado, setIdEnviado] = useState<string | null>(null);
  const [item, setItem] = useState<ItemFila | null>(null);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  const muda = <K extends keyof Estado>(k: K, v: Estado[K]) => setE((s) => ({ ...s, [k]: v }));
  const indice = PASSOS.indexOf(passo);
  const ir = (p: Passo) => {
    setErroForm(null);
    setPasso(p);
  };
  const proximo = () => {
    let i = indice + 1;
    if (PASSOS[i] === 'perigo' && e.tipo === 'resgate') i++;
    ir(PASSOS[i]);
  };
  const voltar = () => {
    let i = indice - 1;
    if (PASSOS[i] === 'perigo' && e.tipo === 'resgate') i--;
    if (i >= 0) ir(PASSOS[i]);
  };

  useEffect(() => titulo.current?.focus(), [passo]);

  // Na tela final o estado do envio já está grande aqui: a faixa global da fila seria repetição.
  useEffect(() => {
    if (!idEnviado) return;
    document.body.classList.add('fila-na-tela');
    return () => document.body.classList.remove('fila-na-tela');
  }, [idEnviado]);

  // Baixa o script anti-robô enquanto a pessoa preenche: no "Enviar" ele já está pronto.
  useEffect(() => {
    carregarTurnstile().catch(() => {});
  }, []);
  // Na última tela já deixa pronto o anti-robô e "acorda" o servidor (a 1ª chamada é a mais lenta).
  useEffect(() => {
    if (passo !== 'enviar') return;
    prepararTokenTurnstile();
    fetch('/api/pedidos').catch(() => {});
  }, [passo]);

  // Acompanha o estado do pedido na fila depois de enviar
  useEffect(() => {
    if (!idEnviado) return;
    const ler = () => lerFila().then((f) => setItem(f.find((i) => i.idCliente === idEnviado) ?? null));
    ler();
    return ouvirFila(ler);
  }, [idEnviado]);

  const buscaGps = useRef<AbortController | null>(null);
  useEffect(() => () => buscaGps.current?.abort(), []);

  const pegarGps = async () => {
    buscaGps.current?.abort();
    const busca = new AbortController();
    buscaGps.current = busca;
    setGps('buscando');
    setErroForm(null);
    const r = await obterLocalizacao({
      signal: busca.signal,
      // Mostra a primeira leitura na hora e vai corrigindo o ponto enquanto o GPS melhora.
      aoMelhorar: ({ lat, lng, precisao }) => {
        if (!dentroDaRegiao(lat, lng)) return;
        setE((s) => ({ ...s, lat, lng, precisao }));
        setMostrarMapa(true);
      },
    });
    if (busca.signal.aborted) return; // a pessoa marcou no mapa: vale o que ela marcou
    if (r.ok && dentroDaRegiao(r.posicao.lat, r.posicao.lng)) return setGps('ok');
    setGps('falhou');
    setMostrarMapa(true);
    setErroForm(
      r.ok
        ? 'A localização veio de fora do Mato Grosso do Sul (no computador ela costuma ser imprecisa). Toque no mapa onde você está.'
        : r.motivo === 'bloqueada'
          ? 'A localização está bloqueada para este site. Toque no cadeado ao lado do endereço, em “Permissões”, e libere “Localização”. Ou marque no mapa.'
          : r.motivo === 'sem-suporte'
            ? 'Este navegador não libera a localização aqui. Marque no mapa onde você está.'
            : 'Não consegui achar sua localização agora. Toque no mapa onde você está.',
    );
  };

  // Preenche cidade e rua a partir do ponto. Só mexe em campo vazio ou que NÓS preenchemos:
  // o que a pessoa digitou nunca é trocado.
  const preencher = (campo: 'cidade' | 'endereco', valor: string) =>
    setE((s) => {
      if (s[campo].trim() && s[campo] !== s.auto[campo]) return s;
      return { ...s, [campo]: valor, auto: { ...s.auto, [campo]: valor } };
    });
  useEffect(() => {
    if (e.lat == null || e.lng == null) return;
    const { lat, lng } = e;
    const busca = new AbortController();
    // Espera o ponto assentar (o GPS vai corrigindo; a pessoa pode tocar várias vezes).
    const t = setTimeout(async () => {
      const cidade = await cidadeDoPonto(lat, lng, CIDADES_MS, busca.signal);
      if (cidade && !busca.signal.aborted) preencher('cidade', cidade);
    }, 1100);
    return () => {
      clearTimeout(t);
      busca.abort();
    };
  }, [e.lat, e.lng]);

  const escolherFoto = async (arq: File | undefined) => {
    if (!arq) return muda('foto', null);
    if (!arq.type.startsWith('image/')) return setErroForm('Escolha uma foto.');
    try {
      muda('foto', await comprimirFoto(arq));
    } catch {
      muda('foto', arq.size < 4_500_000 ? arq : null);
    }
  };

  const enviar = async () => {
    const tel = normalizarTelefone(e.telefone);
    if (!e.tipo || e.lat == null || e.lng == null || !e.consentimento || tel.length < 10) {
      setErroForm('Faltou algo: tipo, local, telefone ou o aceite.');
      return;
    }
    const idCliente = crypto.randomUUID();
    await enfileirar({
      idCliente,
      foto: e.foto,
      dados: {
        idCliente,
        token: novoToken(),
        tipo: e.tipo,
        urgente: e.tipo === 'resgate' ? true : !!e.urgente,
        pessoas: e.pessoas,
        vulneraveis: e.vulneraveis as (typeof VULNERAVEIS)[number][],
        lat: Number(e.lat.toFixed(6)),
        lng: Number(e.lng.toFixed(6)),
        precisaoGps: e.precisao == null ? null : Math.min(100000, e.precisao),
        cidade: e.cidade,
        endereco: e.endereco,
        nome: e.nome,
        telefone: tel,
        descricao: e.descricao,
        consentimento: true,
      },
    });
    setIdEnviado(idCliente);
    processarFila(idCliente);
  };

  // ---------- Tela final ----------
  if (idEnviado) {
    const enviado = item?.estado === 'enviado';
    const recusado = item?.estado === 'recusado';
    return (
      <section className="passo" aria-live="polite">
        {enviado ? (
          <>
            <h1 ref={titulo} tabIndex={-1} className="titulo-estado ok-cor"><Icone nome="checkCirculo" tamanho={30} />Pedido ENVIADO</h1>
            <div className="ok">Voluntários já podem ver seu pedido no mapa. Fique com o celular ligado e perto.</div>
            {item?.resultado?.codigo && <CodigoEntrega codigo={item.resultado.codigo} />}
            <p className="pequeno">O pedido vence em 24 h. Se ainda precisar, renove em “Meu pedido”.</p>
            <Link href="/meu-pedido" className="botao botao-largo">Ver meu pedido</Link>
          </>
        ) : recusado ? (
          <>
            <h1 ref={titulo} tabIndex={-1} className="titulo-estado erro-cor"><Icone nome="alerta" tamanho={30} />Pedido não aceito</h1>
            <div className="alerta">{item?.ultimoErro}</div>
            <button className="botao botao-largo" onClick={() => { setIdEnviado(null); setPasso('tipo'); }}>Tentar de novo</button>
          </>
        ) : (
          <>
            <h1 ref={titulo} tabIndex={-1} className="titulo-estado espera-cor"><Icone nome="relogio" tamanho={30} />{!item || (item.estado === 'enviando' && !item.ultimoErro) ? 'Enviando seu pedido…' : 'Salvo no celular — AINDA NÃO ENVIADO'}</h1>
            <div className="alerta">
              {typeof navigator !== 'undefined' && !navigator.onLine
                ? 'Sem internet agora. Vamos enviar sozinhos quando a conexão voltar.'
                : item?.ultimoErro
                  ? <><b>{item.ultimoErro}</b> Seu pedido está salvo e vamos tentar de novo sozinhos.</>
                  : 'Leva alguns segundos. Não feche esta tela.'}
            </div>
            <button className="botao botao-largo" onClick={() => processarFila(idEnviado)}>Tentar enviar agora</button>
          </>
        )}
        <div className="info">Perigo de vida AGORA? Ligue <a href={`tel:${EMERGENCIA.bombeiros}`}><b>193</b></a> (Bombeiros) ou <a href={`tel:${EMERGENCIA.defesaCivil}`}><b>199</b></a> (Defesa Civil).</div>
      </section>
    );
  }

  const progresso = Math.round(((indice + 1) / PASSOS.length) * 100);

  return (
    <section className="passo">
      <div className="passo-progresso" aria-hidden="true"><div style={{ width: `${progresso}%` }} /></div>
      <p className="pequeno">Passo {indice + 1} de {PASSOS.length} · Perigo agora? <a href={`tel:${EMERGENCIA.bombeiros}`}><b>Ligue 193</b></a></p>

      {passo === 'tipo' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Do que você precisa?</h1>
          <div className="grade-tipos">
            {LISTA_TIPOS.map((t) => (
              <button key={t} type="button" className={`opcao-tipo ${t === 'resgate' ? 'opcao-resgate' : ''}`} onClick={() => { muda('tipo', t); if (t === 'resgate') muda('urgente', true); setPasso(t === 'resgate' ? 'pessoas' : 'perigo'); }}>
                <IconeTipo tipo={t} tamanho={t === 'resgate' ? 52 : 46} />
                <span>
                  <b>{TIPOS_AJUDA[t].rotulo}</b>
                  <small>{TIPOS_AJUDA[t].descricao}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {passo === 'perigo' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Alguém corre perigo AGORA?</h1>
          <p>Água subindo, pessoa ilhada, sem remédio que não pode faltar.</p>
          <div className="grade-botoes">
            <button type="button" className="botao botao-sos" onClick={() => { muda('urgente', true); ir('pessoas'); }}>Sim</button>
            <button type="button" className="botao" onClick={() => { muda('urgente', false); ir('pessoas'); }}>Não</button>
          </div>
        </>
      )}

      {passo === 'pessoas' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Quantas pessoas?</h1>
          <div className="numero-grande">
            <button type="button" className="botao" aria-label="Menos uma" onClick={() => muda('pessoas', Math.max(1, e.pessoas - 1))}>−</button>
            <output aria-live="polite">{e.pessoas}</output>
            <button type="button" className="botao" aria-label="Mais uma" onClick={() => muda('pessoas', Math.min(200, e.pessoas + 1))}>+</button>
          </div>
        </>
      )}

      {passo === 'vulneraveis' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Tem criança, idoso ou doente?</h1>
          <p className="pequeno">Toque em todos que tiver. Essa informação fica protegida (criptografada).</p>
          <div className="grade-botoes">
            {VULNERAVEIS.map((v) => {
              const sel = e.vulneraveis.includes(v);
              return (
                <button key={v} type="button" aria-pressed={sel} className="botao opcao-marcar" onClick={() => muda('vulneraveis', sel ? e.vulneraveis.filter((x) => x !== v) : [...e.vulneraveis, v])}>
                  <span className="caixinha" aria-hidden="true">{sel && <Icone nome="check" tamanho={15} traco={3} />}</span>
                  {v}
                </button>
              );
            })}
            <button type="button" className="botao" onClick={() => { muda('vulneraveis', []); ir('local'); }}>Não tem</button>
          </div>
        </>
      )}

      {passo === 'local' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Onde você está?</h1>
          <button type="button" className="botao botao-azul botao-largo" onClick={pegarGps} disabled={gps === 'buscando'}>
            <Icone nome={gps === 'ok' ? 'checkCirculo' : 'pino'} /> {gps === 'buscando' ? (e.precisao != null ? 'Melhorando a precisão…' : 'Procurando…') : gps === 'ok' ? 'Localização pega (pegar de novo)' : 'Usar minha localização'}
          </button>
          {e.lat != null && e.precisao != null && (
            e.precisao > 100
              ? <div className="alerta" role="status">Local ainda impreciso (erro de até {textoPrecisao(e.precisao)}). Toque de novo no mapa, no ponto exato, para preencher a rua.</div>
              : <p className="pequeno" role="status">Precisão: cerca de {textoPrecisao(e.precisao)}. Se o ponto estiver errado, toque no lugar certo.</p>
          )}
          {gps === 'falhou' && !erroForm && <div className="alerta">Não consegui a localização. Toque no mapa onde você está.</div>}
          <button type="button" className="botao botao-fraco botao-largo" style={{ marginTop: 8 }} onClick={() => setMostrarMapa((v) => !v)}>
            {mostrarMapa ? 'Esconder mapa' : 'Marcar no mapa'}
          </button>
          {mostrarMapa && (
            <div className="mapa-escolha" style={{ marginTop: 8 }}>
              <MapaDinamico
                mostrarControleCamadas={false}
                camadasIniciais={{ pedidos: false, abrigos: false, pontos: false, bloqueios: false }}
                marcador={e.lat != null && e.lng != null ? [e.lng, e.lat] : null}
                precisaoM={e.precisao}
                onRua={(rua) => preencher('endereco', rua && (e.precisao ?? 0) <= 100 ? rua : '')}
                onClicarMapa={([lng, lat], erroM) => {
                  if (!dentroDaRegiao(lat, lng)) return setErroForm('Esse ponto está fora da área atendida.');
                  buscaGps.current?.abort();
                  setGps('parado');
                  setE((s) => ({ ...s, lat, lng, precisao: erroM }));
                  setErroForm(null);
                }}
              />
            </div>
          )}
          {(e.cidade || e.endereco) && e.lat != null && <p className="pequeno">Confira a cidade e a rua abaixo. Se estiver errado, é só corrigir.</p>}
          <label className="campo" htmlFor="cidade">Cidade</label>
          <input id="cidade" className="entrada" list="cidades-ms" value={e.cidade} onChange={(x) => muda('cidade', x.target.value)} autoComplete="address-level2" />
          <datalist id="cidades-ms">{CIDADES_MS.map((c) => <option key={c} value={c} />)}</datalist>
          <label className="campo" htmlFor="endereco">Rua, número ou ponto de referência (opcional)</label>
          <input id="endereco" className="entrada" value={e.endereco} maxLength={200} onChange={(x) => muda('endereco', x.target.value)} />
          <p className="pequeno com-icone"><Icone nome="cadeado" tamanho={16} />O mapa público mostra seu ponto deslocado 200–500 m. O local exato só aparece para o voluntário que aceitar.</p>
        </>
      )}

      {passo === 'contato' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Seu telefone</h1>
          <p className="pequeno">O voluntário liga ou manda mensagem quando estiver chegando.</p>
          <label className="campo" htmlFor="tel">Telefone com DDD</label>
          <input id="tel" className="entrada" type="tel" inputMode="tel" autoComplete="tel" placeholder="67 99999-9999" value={e.telefone} onChange={(x) => muda('telefone', x.target.value)} />
          <label className="campo" htmlFor="nome">Nome ou apelido (opcional)</label>
          <input id="nome" className="entrada" value={e.nome} maxLength={60} autoComplete="given-name" onChange={(x) => muda('nome', x.target.value)} />
          <label className="campo" htmlFor="desc">Algo importante? (opcional)</label>
          <textarea id="desc" className="entrada" maxLength={500} value={e.descricao} onChange={(x) => muda('descricao', x.target.value)} placeholder="Ex.: estamos no telhado; casa azul; acesso só de barco" />
        </>
      )}

      {passo === 'foto' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Foto do lugar (opcional)</h1>
          <p className="pequeno">Ajuda o voluntário a achar você. A localização escondida na foto é apagada antes de guardar.</p>
          <label className="botao botao-largo">
            <Icone nome="camera" /> {e.foto ? 'Trocar foto' : 'Tirar ou escolher foto'}
            <input type="file" accept="image/*" capture="environment" hidden onChange={(x) => escolherFoto(x.target.files?.[0])} />
          </label>
          {e.foto && <p className="com-icone"><Icone nome="checkCirculo" tamanho={18} />Foto pronta ({Math.round(e.foto.size / 1024)} KB). <button type="button" className="botao botao-fraco" onClick={() => muda('foto', null)}>Remover</button></p>}
        </>
      )}

      {passo === 'enviar' && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="passo-pergunta">Conferir e enviar</h1>
          <div className="cartao">
            <p className="com-icone">{e.tipo && <IconeTipo tipo={e.tipo} tamanho={32} />}<b>{e.tipo && TIPOS_AJUDA[e.tipo].rotulo}</b> · {e.pessoas} pessoa(s){e.urgente ? ' · PERIGO AGORA' : ''}</p>
            <p>{e.cidade || 'Cidade não informada'} · {e.lat != null ? 'local marcado' : 'SEM LOCAL'}</p>
            <p>Telefone: {e.telefone || 'NÃO INFORMADO'}</p>
          </div>
          <div className="info">
            <b>Seus dados, em linguagem simples:</b>
            <ul>
              <li>Usamos telefone, local, nome e o que você precisa <b>só para mandar ajuda</b>.</li>
              <li>O público vê só um ponto aproximado. Telefone e endereço só para o voluntário que aceitar, e fica registrado quem viu.</li>
              <li>Tudo é guardado criptografado e <b>apagado 30 dias</b> depois que o pedido terminar. Você pode apagar antes em “Meu pedido”.</li>
            </ul>
            <Link href="/privacidade">Quem cuida dos dados e como falar com ele</Link>
          </div>
          <label className="camada-item" style={{ fontSize: '1.1rem' }}>
            <input type="checkbox" checked={e.consentimento} onChange={(x) => muda('consentimento', x.target.checked)} style={{ width: 32, height: 32 }} />
            Entendi e quero enviar meu pedido
          </label>
        </>
      )}

      {erroForm && <div className="alerta" role="alert">{erroForm}</div>}

      <div className="passo-acoes">
        {passo === 'enviar' ? (
          <button type="button" className="botao botao-sos botao-largo" style={{ minHeight: 72, fontSize: '1.3rem' }} onClick={enviar} disabled={!e.consentimento}>
            <Icone nome="boia" tamanho={22} /> ENVIAR PEDIDO
          </button>
        ) : (
          passo !== 'tipo' && passo !== 'perigo' && (
            <button
              type="button"
              className="botao botao-azul botao-largo"
              onClick={() => {
                if (passo === 'local' && (e.lat == null || e.cidade.trim().length < 2)) return setErroForm('Marque o local e escreva a cidade.');
                if (passo === 'contato' && normalizarTelefone(e.telefone).length < 10) return setErroForm('Telefone com DDD, ex.: 67 99999-9999.');
                proximo();
              }}
            >
              {passo === 'foto' ? (e.foto ? 'Continuar' : 'Pular foto') : 'Continuar'}
            </button>
          )
        )}
        {indice > 0 && <button type="button" className="botao botao-fraco botao-largo" onClick={voltar}>Voltar</button>}
      </div>
    </section>
  );
}
