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

export async function obterTokenTurnstile(containerPedido?: HTMLElement | null, timeoutMs = 30000): Promise<string> {
  const api = await carregarTurnstile();
  // Recebe a caixa só se ela ainda está na página no momento de desenhar.
  const container = containerPedido?.isConnected ? containerPedido : caixaPersistente();
  const chave = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY!;
  return new Promise<string>((ok, falha) => {
    let id = '';
    const fim = setTimeout(() => {
      try { api.remove(id); } catch {}
      falha(new Error('tempo'));
    }, timeoutMs);
    id = api.render(container, {
      sitekey: chave,
      language: 'pt-br',
      appearance: 'interaction-only', // só aparece se precisar que a pessoa toque
      callback: (t: string) => {
        clearTimeout(fim);
        setTimeout(() => { try { api.remove(id); } catch {} }, 0);
        ok(t);
      },
      'error-callback': () => {
        clearTimeout(fim);
        try { api.remove(id); } catch {}
        falha(new Error('turnstile'));
      },
    });
  });
}
