'use client';
import { useMemo, useState } from 'react';
import { MapaDinamico } from './mapa/MapaDinamico';
import { useDadosPublicos } from './useDadosPublicos';
import { Icone } from './Icone';
import { Bloco, Cabecalho } from './Cabecalho';

const dataBR = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function ListaAbrigos() {
  const d = useDadosPublicos(false);
  const [cidade, setCidade] = useState('');
  const cidades = useMemo(() => [...new Set([...d.abrigos, ...d.pontos].map((x) => x.cidade))].sort(), [d.abrigos, d.pontos]);
  const abrigos = d.abrigos.filter((a) => !cidade || a.cidade === cidade);
  const pontos = d.pontos.filter((p) => !cidade || p.cidade === cidade);

  return (
    <div>
      <div className="mapa-faixa">
        <MapaDinamico abrigos={abrigos} pontos={pontos} bloqueios={d.bloqueios} camadasIniciais={{ pedidos: false }} />
      </div>
      <div className="pagina">
        <Cabecalho icone="casa" cor="green" kicker="Lugares seguros" titulo="Abrigos e pontos de doação">Confirme por telefone antes de ir: vagas e horários mudam rápido.</Cabecalho>
        {d.falhou && d.atualizadoEm && <div className="alerta">Sem atualização desde {dataBR(d.atualizadoEm)}.</div>}
        <label className="campo" htmlFor="cid">Filtrar por cidade</label>
        <select id="cid" className="entrada" value={cidade} onChange={(e) => setCidade(e.target.value)} style={{ marginBottom: 14 }}>
          <option value="">Todas as cidades</option>
          {cidades.map((c) => <option key={c}>{c}</option>)}
        </select>

        <Bloco titulo="Abrigos" icone="casa" lado={`${abrigos.length}`}>
          {abrigos.length === 0 && <div className="vazio">Nenhum abrigo cadastrado {cidade && 'nesta cidade'} ainda.</div>}
          {abrigos.map((a) => {
            const livres = a.capacidade != null ? Math.max(0, a.capacidade - (a.ocupacao ?? 0)) : null;
            return (
              <div key={a.id} className="local">
                <span className="tipo-icone t-abrigo" style={{ width: 42, height: 42 }} aria-hidden="true"><Icone nome="casa" tamanho={21} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3>{a.nome}</h3>
                  <p>{a.endereco} · {a.cidade}</p>
                  {a.capacidade != null && livres != null && (
                    <>
                      <div className={`vagas ${livres === 0 ? 'cheio' : ''}`} aria-hidden="true"><div style={{ width: `${Math.min(100, ((a.ocupacao ?? 0) / Math.max(1, a.capacidade)) * 100)}%` }} /></div>
                      <p><b>{livres}</b> vagas livres de {a.capacidade}</p>
                    </>
                  )}
                  {a.aceita.length > 0 && <div className="tags">{a.aceita.map((x) => <span key={x} className="tag">{x}</span>)}</div>}
                  {a.contato_publico && <p className="com-icone" style={{ marginTop: 6 }}><Icone nome="telefone" tamanho={15} /><a href={`tel:${a.contato_publico.replace(/\D/g, '')}`}>{a.contato_publico}</a></p>}
                  <p className="pequeno">Atualizado em {dataBR(a.atualizado_em)}</p>
                </div>
              </div>
            );
          })}
        </Bloco>

        <Bloco titulo="Pontos de doação" icone="pacote" lado={`${pontos.length}`}>
          {pontos.length === 0 && <div className="vazio">Nenhum ponto de doação cadastrado {cidade && 'nesta cidade'} ainda.</div>}
          {pontos.map((p) => (
            <div key={p.id} className="local">
              <span className="tipo-icone t-doacao" style={{ width: 42, height: 42 }} aria-hidden="true"><Icone nome="pacote" tamanho={21} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3>{p.nome}</h3>
                <p>{p.endereco} · {p.cidade}{p.horario ? ` · ${p.horario}` : ''}</p>
                {(p.precisa_agora.length > 0 || p.aceita.length > 0) && (
                  <div className="tags">
                    {p.precisa_agora.map((x) => <span key={`u-${x}`} className="tag urgente">precisa: {x}</span>)}
                    {p.aceita.filter((x) => !p.precisa_agora.includes(x)).map((x) => <span key={x} className="tag">{x}</span>)}
                  </div>
                )}
                <p className="pequeno">Atualizado em {dataBR(p.atualizado_em)}</p>
              </div>
            </div>
          ))}
        </Bloco>
      </div>
    </div>
  );
}
