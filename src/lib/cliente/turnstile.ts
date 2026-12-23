'use client';
// Turnstile carregado sob demanda. O <script> é criado por código nosso (que já tem nonce),
// então a CSP com 'strict-dynamic' permite — sem precisar liberar script inline.

type API = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: API;
  }
}

let carregando: Promise<API> | null = null;

export function carregarTurnstile(): Promise<API> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (carregando) return carregando;
  carregando = new Promise<API>((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => (window.turnstile ? ok(window.turnstile) : falha(new Error('turnstile')));
    s.onerror = () => {
      carregando = null;
      falha(new Error('turnstile'));
    };
    document.head.appendChild(s);
  });
  return carregando;
}

/**
 * Pega um token NOVO na hora do envio. Importante para a fila offline: o token
 * vale ~5 min, então não dá para gerar na hora de preencher e mandar 2 horas depois.
 */
let caixaFixa: HTMLDivElement | null = null;

/**
 * Caixa do widget presa ao <body>, fora do React. Se o widget for desenhado numa
 * <div> que o React desmonta logo depois (ex.: troca de tela ao enviar), o iframe
 * nunca responde e o envio fica parado até o tempo limite.
 */
function caixaPersistente(): HTMLDivElement {
  if (!caixaFixa || !caixaFixa.isConnected) {
    caixaFixa = document.createElement('div');
    caixaFixa.className = 'turnstile-oculto';
    document.body.appendChild(caixaFixa);
  }
  return caixaFixa;
}

const SEM_TOQUE_MS = 12000; // verificação invisível: normalmente 1 a 3 s
const COM_TOQUE_MS = 60000; // apareceu a caixinha: dá tempo de a pessoa tocar

async function gerarToken(): Promise<string> {
  const api = await carregarTurnstile();
  return new Promise<string>((ok, falha) => {
    let id = '';
    const acabar = (f: () => void) => {
      clearTimeout(fim);
      setTimeout(() => { try { api.remove(id); } catch {} }, 0);
      f();
    };
    let fim = setTimeout(() => acabar(() => falha(new Error('tempo'))), SEM_TOQUE_MS);
    id = api.render(caixaPersistente(), {
      sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY!,
      language: 'pt-br',
      appearance: 'interaction-only', // só aparece se precisar que a pessoa toque
      'before-interactive-callback': () => {
        clearTimeout(fim);
        fim = setTimeout(() => acabar(() => falha(new Error('tempo'))), COM_TOQUE_MS);
      },
      callback: (t: string) => acabar(() => ok(t)),
      'error-callback': () => acabar(() => falha(new Error('turnstile'))),
    });
  });
}

const VALE_MS = 240000; // o token vale 5 min; folga de 1
let pronto: { token: Promise<string>; em: number } | null = null;

/** Adianta a verificação (tela "Conferir e enviar"): no toque em Enviar o token já existe. */
export function prepararTokenTurnstile() {
  if (pronto && Date.now() - pronto.em < VALE_MS) return;
  const este = { token: gerarToken(), em: Date.now() };
  pronto = este;
  este.token.catch(() => {
    if (pronto === este) pronto = null;
  });
}

/** Token de uso ÚNICO: usa o adiantado, se ainda vale; senão gera na hora (com 1 nova tentativa). */
export async function obterTokenTurnstile(): Promise<string> {
  const adiantado = pronto && Date.now() - pronto.em < VALE_MS ? pronto.token : null;
  pronto = null;
  try {
    return await (adiantado ?? gerarToken());
  } catch {
    return gerarToken();
  }
}
