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
  boia: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6" /></>,
  gota: <path d="M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11Z" />,
  talheres: <><path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4" /><path d="M17 21V3c-2 1-3 3.5-3 7v4h3" /></>,
  pilula: <><path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" /><path d="m8.5 8.5 7 7" /></>,
  barco: <><path d="M2 20c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0" /><path d="M4 16 3 12h18l-2.5 4" /><path d="M12 12V4l6 6" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  checkCirculo: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  relogio: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.5" /></>,
  lixeira: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  bussola: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" /></>,
  mensagem: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />,
  escudo: <><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></>,
  pacote: <><path d="m3 7 9-4 9 4-9 4-9-4Z" /><path d="M3 7v10l9 4 9-4V7M12 11v10" /></>,
  proibido: <><circle cx="12" cy="12" r="9" /><path d="M7 12h10" /></>,
  usuario: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  bandeira: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  sair: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
  externo: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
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

/** Ícone do tipo de ajuda num quadradinho com a cor do tipo (igual em cartão, detalhe e assistente). */
export function IconeTipo({ tipo, tamanho = 40 }: { tipo: string; tamanho?: number }) {
  const MAPA: Record<string, NomeIcone> = { resgate: 'boia', agua: 'gota', comida: 'talheres', abrigo: 'casa', remedio: 'pilula', barco: 'barco', outro: 'mais' };
  return (
    <span className={`tipo-icone t-${tipo}`} style={{ width: tamanho, height: tamanho }} aria-hidden="true">
      <Icone nome={MAPA[tipo] ?? 'mais'} tamanho={Math.round(tamanho * 0.52)} traco={2.2} />
    </span>
  );
}

/** Título com ícone à esquerda (substitui emoji em títulos e avisos). */
export function ComIcone({ nome, children, tamanho = 20 }: { nome: NomeIcone; children: React.ReactNode; tamanho?: number }) {
  return <span className="com-icone"><Icone nome={nome} tamanho={tamanho} />{children}</span>;
}
