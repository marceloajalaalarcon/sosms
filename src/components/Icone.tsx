import Link from 'next/link';

// Ícones de linha próprios (traço simples, sem biblioteca externa). Decorativos: aria-hidden.
const P = {
  ondas: <><path d="M2 12c2.5 0 2.5-2.5 5-2.5S9.5 12 12 12s2.5-2.5 5-2.5 2.5 2.5 5 2.5" /><path d="M2 17c2.5 0 2.5-2.5 5-2.5S9.5 17 12 17s2.5-2.5 5-2.5 2.5 2.5 5 2.5" /><circle cx="12" cy="5.5" r="2.4" fill="currentColor" stroke="none" /></>,
  alerta: <><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></>,
  coracao: <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3.4 1-4.5 2.5C10.9 4 9.3 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />,
  busca: <><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></>,
  olho: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>,
  cadeado: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  telefone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.9Z" />,
  seta: <path d="m6 9 6 6 6-6" />,
  satelite: <><path d="m13 7 4-4 4 4-4 4zM9 11l-6.5 6.5a2.1 2.1 0 0 0 3 3L12 14" /><path d="m8 8 8 8M5 3l3 3M16 13l5 5" /></>,
  nuvem: <><path d="M20 15.6A5 5 0 0 0 18 7h-1.3A7 7 0 1 0 5 15.7" /><path d="M8 19v2M12 18v2M16 19v2" /></>,
  estrada: <path d="M5 21 9 3M19 21 15 3M12 18v-3M12 11V8M12 5V3" />,
  casa: <path d="m3 11 9-8 9 8M5 10v10h14V10" />,
  pino: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  mais: <path d="M12 5v14M5 12h14" />,
  mapa: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14" />,
  sos: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  jornal: <><path d="M4 22h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0V9" /><path d="M18 14h-8M15 18h-5M10 6h8v4h-8z" /></>,
  painel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 20v-6" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />,
} as const;

export type NomeIcone = keyof typeof P;

export function Icone({ nome, tamanho = 20, traco = 2.2 }: { nome: NomeIcone; tamanho?: number; traco?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={traco} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {P[nome]}
    </svg>
  );
}

export function Marca({ comLink = true }: { comLink?: boolean }) {
  const corpo = (
    <>
      <span className="marca-icone"><Icone nome="ondas" tamanho={26} /></span>
      <span>
        <b>SOS Enchente MS</b>
        <small>Mato Grosso do Sul · pedidos e voluntários</small>
      </span>
    </>
  );
  return comLink ? <Link href="/" className="marca">{corpo}</Link> : <div className="marca">{corpo}</div>;
}
