import 'server-only';

// Anti-SSRF: o servidor só busca URLs nestes domínios, fixos no código.
// Nenhuma URL vinda do usuário é buscada.
const PERMITIDOS = new Set(['api.openrouteservice.org', 'router.project-osrm.org', 'challenges.cloudflare.com']);

export async function buscarPermitido(url: string, init: RequestInit & { timeoutMs?: number } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !PERMITIDOS.has(u.hostname)) throw new Error('destino não permitido');
  const { timeoutMs = 8000, ...resto } = init;
  return fetch(u, { ...resto, redirect: 'error', signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
}
