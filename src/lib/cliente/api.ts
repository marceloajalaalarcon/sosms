'use client';

export type Resposta<T> = ({ ok: true } & T) | { ok: false; erro: string; status: number; [k: string]: unknown };

/** fetch JSON com tempo limite. Nunca lança: devolve { ok:false, erro } (status 0 = sem internet). */
export async function chamar<T = Record<string, unknown>>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Resposta<T>> {
  const { timeoutMs = 15000, ...resto } = init;
  try {
    const r = await fetch(url, {
      ...resto,
      credentials: 'same-origin',
      headers: resto.body && !(resto.body instanceof FormData) ? { 'Content-Type': 'application/json', ...resto.headers } : resto.headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) return { ...j, ok: false, erro: j.erro ?? 'Algo deu errado. Tente de novo.', status: r.status };
    return { ...j, ok: true };
  } catch {
    return { ok: false, erro: 'Sem conexão', status: 0 };
  }
}

export const postar = <T = Record<string, unknown>>(url: string, corpo: unknown) =>
  chamar<T>(url, { method: 'POST', body: JSON.stringify(corpo) });
