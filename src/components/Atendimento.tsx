'use client';
// Atendimento: aviso de segurança → dados exatos (auditados) → rota GPS → cronômetro → entrega com código.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { chamar, postar } from '@/lib/cliente/api';
import { obterLocalizacao, textoPrecisao } from '@/lib/cliente/localizacao';
import { EMERGENCIA, TIPOS_AJUDA, type TipoAjuda } from '@/lib/shared/config';
import { textoEspera } from '@/lib/shared/prioridade';
import { MapaDinamico } from './mapa/MapaDinamico';
import type { Bloqueio } from './mapa/Mapa';
import { Icone, IconeTipo } from './Icone';
import { Bloco, Cabecalho, Emergencia } from './Cabecalho';

type Detalhe = {
  id: string; tipo: TipoAjuda; pessoas: number; cidade: string; status: string; tem_vulneravel: boolean;
  aguardando_desde: string; aceito_em: string; prazo_ate: string; tem_foto: boolean;
  nome: string | null; telefone: string | null; endereco: string | null; coords: string | null; descricao: string | null; vulneraveis: string | null;
};
type Rota = { geometria: { type: 'LineString'; coordinates: [number, number][] }; distanciaM: number; duracaoS: number; fonte: string };

const CUIDADOS = [
  'Não entro em água com correnteza, nem a pé nem de carro. 30 cm de água correndo arrastam um carro.',
  'Não vou sozinho e avisei alguém para onde estou indo e quando volto.',
  'Se for de barco: colete salva-vidas para todos, cuidado com fios elétricos e galhos submersos.',
  'Se a situação for de risco de vida, ligo 193 (Bombeiros) antes de tentar sozinho.',
];

export function Atendimento({ id }: { id: string }) {
  const router = useRouter();
  const [marcados, setMarcados] = useState<boolean[]>(CUIDADOS.map(() => false));
  const [liberado, setLiberado] = useState(false);
  const [d, setD] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [rota, setRota] = useState<Rota | null>(null);
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([]);
  const [avisoRota, setAvisoRota] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [codigo, setCodigo] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const carregar = useCallback(async () => {
    const r = await chamar<{ pedido: Detalhe }>(`/api/voluntario/pedidos/${id}`);
    if (!r.ok) return setErro(r.erro);
    setD(r.pedido);
  }, [id]);

  useEffect(() => {
    if (liberado) carregar();
  }, [liberado, carregar]);

  const destino: [number, number] | null = d?.coords ? (d.coords.split(',').map(Number).reverse() as [number, number]) : null;

  const [tracando, setTracando] = useState(false);
  const tracarRota = async () => {
    if (!destino || tracando) return;
    setTracando(true);
    setAvisoRota('Pegando sua localização…');
    const l = await obterLocalizacao({ alvoM: 50, melhorarPorMs: 6000 });
    if (!l.ok) {
      setTracando(false);
      return setAvisoRota(
        l.motivo === 'bloqueada'
          ? 'A localização está bloqueada para este site. Libere no cadeado ao lado do endereço, ou use os botões abaixo.'
          : 'Não consegui sua localização. Use os botões do app de mapas abaixo.',
      );
    }
    setAvisoRota('Calculando a rota…');
    // O servidor pode tentar 2 serviços de rota: a espera aqui precisa ser maior que a dele.
    const r = await chamar<{ rota: Rota | null; bloqueios: Bloqueio[]; aviso?: string }>('/api/voluntario/rota', {
      method: 'POST',
      body: JSON.stringify({ origem: [l.posicao.lng, l.posicao.lat], destino }),
      timeoutMs: 25000,
    });
    setTracando(false);
    if (!r.ok) return setAvisoRota(r.status === 400 ? 'Sua localização veio de longe do Mato Grosso do Sul. Use os botões abaixo.' : `${r.erro}. Use os botões do app de mapas.`);
    setRota(r.rota);
    setBloqueios(r.bloqueios);
    setAvisoRota(r.aviso ?? (l.posicao.precisao > 100 ? `Sua localização está aproximada (erro de até ${textoPrecisao(l.posicao.precisao)}): confira o começo da rota.` : null));
  };

  const copiarLocal = async () => {
    try {
      await navigator.clipboard.writeText(d?.coords ?? '');
      setAvisoRota('Coordenadas copiadas. Cole na busca do seu app de mapas.');
    } catch {
      setAvisoRota(`Coordenadas: ${d?.coords ?? ''}`);
    }
  };

  const acao = async (a: 'desistir' | 'estender') => {
    setOcupado(true);
    const r = await postar<{ prazo: string }>(`/api/voluntario/pedidos/${id}`, { acao: a });
    setOcupado(false);
    if (!r.ok) return setMsg(r.erro);
    if (a === 'desistir') return router.push('/ajudar');
    setD((x) => (x ? { ...x, prazo_ate: r.prazo } : x));
    setMsg('Prazo estendido em 1 hora.');
  };

  const entregar = async (comCodigo: boolean) => {
    setOcupado(true);
    const r = await postar<{ resultado: string }>(`/api/voluntario/pedidos/${id}/entrega`, { codigo: comCodigo ? codigo : '' });
    setOcupado(false);
    if (!r.ok) return setMsg(r.erro);
    const textos: Record<string, string> = {
      concluido: 'Entrega confirmada com o código. Obrigado!',
      aguardando_confirmacao: 'Registrado. O pedido fecha quando a pessoa confirmar no celular dela.',
      codigo_errado: 'Código não confere. Peça para a pessoa ler de novo.',
      bloqueado: 'Muitas tentativas erradas. Agora só a pessoa pode confirmar pelo celular dela.',
    };
    setMsg(textos[r.resultado] ?? r.resultado);
    if (r.resultado === 'concluido' || r.resultado === 'aguardando_confirmacao') setTimeout(() => router.push('/ajudar'), 2500);
  };

  // ---------- 1) aviso de segurança ----------
  if (!liberado) {
    return (
      <div className="pagina pagina-estreita">
        <Cabecalho icone="escudo" cor="red" kicker="Segurança primeiro" titulo="Antes de sair">Confirme cada item. O site não manda ninguém para o perigo sem avisar.</Cabecalho>
        <div className="checklist">
          {CUIDADOS.map((c, i) => (
            <label key={i}>
              <input type="checkbox" checked={marcados[i]} onChange={(e) => setMarcados((m) => m.map((v, j) => (j === i ? e.target.checked : v)))} />
              <span className="caixinha" aria-hidden="true">{marcados[i] && <Icone nome="check" tamanho={15} traco={3} />}</span>
              <span>{c}</span>
            </label>
          ))}
        </div>
        <button className="botao botao-verde botao-largo" disabled={!marcados.every(Boolean)} onClick={() => setLiberado(true)}>
          <Icone nome="olho" /> Entendi, mostrar endereço e telefone
        </button>
        <p className="pequeno" style={{ textAlign: 'center' }}>Ao abrir, fica registrado que você viu estes dados (LGPD e segurança da vítima).</p>
        <Link href="/ajudar" className="botao botao-fraco botao-largo">Voltar ao painel</Link>
      </div>
    );
  }

  if (erro)
    return (
      <div className="pagina pagina-estreita">
        <div className="bloco estado-grande">
          <span className="cabecalho-icone c-red" aria-hidden="true"><Icone nome="alerta" tamanho={28} /></span>
          <h2>Não foi possível abrir</h2>
          <p>{erro}</p>
          <Link href="/ajudar" className="botao">Voltar ao painel</Link>
        </div>
      </div>
    );
  if (!d) return <div className="pagina"><p className="texto-suave">Carregando…</p></div>;

  const decorrido = (agora - new Date(d.aceito_em).getTime()) / 60000;
  const restante = Math.max(0, (new Date(d.prazo_ate).getTime() - agora) / 60000);
  const tel = d.telefone ?? '';
  const [lat, lng] = d.coords?.split(',') ?? [];

  return (
    <div className="pagina">
      <header className="cabecalho">
        <IconeTipo tipo={d.tipo} tamanho={54} />
        <div>
          <div className="kicker">Atendimento em andamento</div>
          <h1>{TIPOS_AJUDA[d.tipo].rotulo} · {d.pessoas} {d.pessoas === 1 ? 'pessoa' : 'pessoas'}</h1>
          <p>{d.cidade}</p>
        </div>
      </header>

      <div className="cronometro" aria-live="off">
        <Icone nome="relogio" tamanho={34} />
        <div>
          <b>{textoEspera(decorrido)}</b>
          <small>desde que você aceitou · prazo: {textoEspera(restante)} restantes. Se vencer, o pedido volta para a fila.</small>
        </div>
      </div>

      <Bloco titulo="Contato e local" icone="usuario">
        <div className="dados">
          {d.nome && <div className="dado"><span>Nome</span><b>{d.nome}</b></div>}
          <div className="dado"><span>Telefone</span><b>{tel}</b></div>
          {d.endereco && <div className="dado"><span>Endereço ou referência</span><b>{d.endereco}</b></div>}
          <div className="dado"><span>Cidade</span><b>{d.cidade}</b></div>
          {d.vulneraveis && <div className="dado destaque"><span>Atenção</span><b>{d.vulneraveis}</b></div>}
        </div>
        {d.descricao && <p className="texto-suave"><b>Recado:</b> {d.descricao}</p>}
        <div className="acoes-grade">
          <a className="botao botao-azul" href={`tel:${tel}`}><Icone nome="telefone" /> Ligar</a>
          <a className="botao" href={`https://wa.me/55${tel}`} target="_blank" rel="noopener noreferrer"><Icone nome="mensagem" /> WhatsApp</a>
        </div>
        {d.tem_foto && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="foto-pedido" src={`/api/voluntario/pedidos/${d.id}/foto`} alt="Foto enviada pela pessoa" />
        )}
      </Bloco>

      <Bloco titulo="Como chegar" icone="bussola" lado={rota ? `${(rota.distanciaM / 1000).toFixed(1)} km · ~${Math.round(rota.duracaoS / 60)} min` : undefined}>
        <div className="alerta">A rota é de carro e <b>não sabe onde está alagado</b>. Confira os bloqueios e pergunte à pessoa pelo telefone.</div>
        <div className="mapa-escolha"><MapaDinamico rota={rota?.geometria ?? null} destino={destino} bloqueios={bloqueios} camadasIniciais={{ pedidos: false, pontos: false }} /></div>
        {rota && <p className="pequeno" style={{ marginTop: 8 }}>Fonte da rota: {rota.fonte}</p>}
        {bloqueios.length > 0 && (
          <div className="alerta" role="alert">
            <b className="com-icone"><Icone nome="proibido" tamanho={18} />Bloqueio oficial no caminho:</b>
            <ul>{bloqueios.map((b) => <li key={b.id}>{b.rodovia}, {b.trecho} ({b.tipo.replace('_', ' ')}) · <a href={b.fonte_link} target="_blank" rel="noopener noreferrer nofollow">fonte</a></li>)}</ul>
          </div>
        )}
        {avisoRota && <p className="info">{avisoRota}</p>}
        <div className="acoes-grade">
          <button className="botao botao-azul largo" disabled={tracando} onClick={tracarRota}><Icone nome="bussola" /> {tracando ? 'Aguarde…' : 'Traçar rota aqui'}</button>
          <a className="botao" href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`} target="_blank" rel="noopener noreferrer">Google Maps</a>
          <a className="botao" href={`https://waze.com/ul?ll=${lat},${lng}&navigate=yes`} target="_blank" rel="noopener noreferrer">Waze</a>
          {/* "geo:" só existe no Android; no iPhone abre o Mapas da Apple. */}
          {/Android/i.test(navigator.userAgent) && <a className="botao" href={`geo:${lat},${lng}?q=${lat},${lng}`}>Outro app</a>}
          {/iPhone|iPad/i.test(navigator.userAgent) && <a className="botao" href={`https://maps.apple.com/?daddr=${lat},${lng}&dirflg=d`}>Mapas da Apple</a>}
          <button type="button" className="botao" onClick={copiarLocal}>Copiar local</button>
        </div>
      </Bloco>

      <Bloco titulo="Entrega" icone="checkCirculo">
        <label className="campo" htmlFor="codigo" style={{ marginTop: 0 }}>Código de 4 números que a pessoa vai te dizer</label>
        <input id="codigo" className="entrada" inputMode="numeric" pattern="\d{4}" maxLength={4} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} autoComplete="off" style={{ letterSpacing: '0.4em', fontSize: 26, textAlign: 'center', fontWeight: 900 }} />
        {msg && <div className="info" role="status">{msg}</div>}
        <div className="acoes-grade">
          <button className="botao botao-verde largo" disabled={ocupado || codigo.length !== 4} onClick={() => entregar(true)}><Icone nome="checkCirculo" /> Entreguei (com código)</button>
          <button className="botao" disabled={ocupado} onClick={() => entregar(false)}>Entreguei, sem código</button>
          <button className="botao" disabled={ocupado} onClick={() => acao('estender')}><Icone nome="relogio" /> Ainda estou indo (+1 h)</button>
          <button className="botao botao-fraco largo" disabled={ocupado} onClick={() => acao('desistir')}>Não consigo ir (devolver para a fila)</button>
        </div>
      </Bloco>
      <Emergencia />
    </div>
  );
}
