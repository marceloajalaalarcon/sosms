'use client';
import { useMemo, useState } from 'react';
import { MapaDinamico } from './mapa/MapaDinamico';
import { useDadosPublicos } from './useDadosPublicos';
import { Icone } from './Icone';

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
        <h1>Abrigos e pontos de doação</h1>
        {d.falhou && d.atualizadoEm && <div className="alerta">Sem atualização desde {dataBR(d.atualizadoEm)}.</div>}
        <label className="campo" htmlFor="cid">Cidade</label>
        <select id="cid" className="entrada" value={cidade} onChange={(e) => setCidade(e.target.value)}>
          <option value="">Todas</option>
          {cidades.map((c) => <option key={c}>{c}</option>)}
        </select>

        <h2 className="com-icone"><span className="tipo-icone t-abrigo" style={{ width: 34, height: 34 }}><Icone nome="casa" tamanho={18} /></span>Abrigos ({abrigos.length})</h2>
        {abrigos.length === 0 && <p>Nenhum abrigo cadastrado {cidade && 'nesta cidade'} ainda.</p>}
        {abrigos.map((a) => (
          <div key={a.id} className="cartao">
            <b>{a.nome}</b> · {a.cidade}
            <p>{a.endereco}</p>
            {a.capacidade != null && <p>Vagas: <b>{Math.max(0, a.capacidade - (a.ocupacao ?? 0))}</b> de {a.capacidade}</p>}
            {a.aceita.length > 0 && <p>Aceita: {a.aceita.join(', ')}</p>}
            {a.contato_publico && <p>Contato oficial: <a href={`tel:${a.contato_publico.replace(/\D/g, '')}`}>{a.contato_publico}</a></p>}
            <p className="pequeno">Atualizado em {dataBR(a.atualizado_em)}. Confirme por telefone antes de ir.</p>
          </div>
        ))}

        <h2 className="com-icone"><span className="tipo-icone t-doacao" style={{ width: 34, height: 34 }}><Icone nome="pacote" tamanho={18} /></span>Pontos de doação ({pontos.length})</h2>
        {pontos.map((p) => (
          <div key={p.id} className="cartao">
            <b>{p.nome}</b> · {p.cidade}
            <p>{p.endereco}{p.horario ? ` · ${p.horario}` : ''}</p>
            {p.precisa_agora.length > 0 && <p><b>Precisa agora:</b> {p.precisa_agora.join(', ')}</p>}
            {p.aceita.length > 0 && <p>Recebe: {p.aceita.join(', ')}</p>}
            <p className="pequeno">Atualizado em {dataBR(p.atualizado_em)}.</p>
          </div>
        ))}
      </div>
    </div>
  );
}
