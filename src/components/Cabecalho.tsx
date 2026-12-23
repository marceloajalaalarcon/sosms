import { Icone, type NomeIcone } from './Icone';
import { EMERGENCIA } from '@/lib/shared/config';

/** Cabeçalho padrão das telas internas: ícone em degradê, rótulo pequeno, título e frase de apoio. */
export function Cabecalho({ icone, cor, kicker, titulo, children }: { icone: NomeIcone; cor?: 'red' | 'navy' | 'green' | 'roxo'; kicker?: string; titulo: string; children?: React.ReactNode }) {
  return (
    <header className="cabecalho">
      <span className={`cabecalho-icone ${cor ? `c-${cor}` : ''}`} aria-hidden="true"><Icone nome={icone} tamanho={27} /></span>
      <div>
        {kicker && <div className="kicker">{kicker}</div>}
        <h1>{titulo}</h1>
        {children && <p>{children}</p>}
      </div>
    </header>
  );
}

/** Bloco com título (substitui "cartão + h2 solto"). */
export function Bloco({ titulo, icone, lado, children, id }: { titulo?: React.ReactNode; icone?: NomeIcone; lado?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section className="bloco" id={id}>
      {titulo && (
        <div className="bloco-topo">
          <h2>{icone && <Icone nome={icone} tamanho={19} />}{titulo}</h2>
          {lado && <span className="pequeno">{lado}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Telefones de emergência sempre à mão. */
export function Emergencia() {
  return (
    <div className="emergencia" aria-label="Telefones de emergência">
      <a href={`tel:${EMERGENCIA.bombeiros}`}><Icone nome="telefone" tamanho={16} /> 193 Bombeiros</a>
      <a href={`tel:${EMERGENCIA.defesaCivil}`}><Icone nome="telefone" tamanho={16} /> 199 Defesa Civil</a>
      <a href={`tel:${EMERGENCIA.samu}`}><Icone nome="telefone" tamanho={16} /> 192 SAMU</a>
    </div>
  );
}
