import 'server-only';
import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from './supabase';
import { hmac, iguaisEmTempoConstante } from './cripto';
import { envServidor } from './env';

/** IP do cliente. Na Vercel, estes cabeçalhos são escritos pela plataforma. */
export function ipDoCliente(req: NextRequest): string {
  const xff = req.headers.get('x-vercel-forwarded-for') ?? req.headers.get('x-forwarded-for');
  return xff?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'desconhecido';
}

/** Código curto para o usuário informar ao suporte; o detalhe fica só no log. */
function referencia() {
  return randomBytes(4).toString('hex').toUpperCase();
}

/** Log no servidor SEM dado pessoal e SEM segredo. */
export function logErro(onde: string, e: unknown): string {
  const ref = referencia();
  const o = (e ?? {}) as { message?: unknown; code?: unknown };
  const msg = String(o.message ?? e)
    .replace(/(eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_(secret|publishable)_\w+)/g, '[segredo]')
    .replace(/\d{8,}/g, '[numero]')
    .slice(0, 200);
  console.error(`[${ref}] ${onde} ${String(o.code ?? '')} ${msg}`);
  return ref;
}

/** Resposta de erro genérica: nada de stack, SQL, nome de tabela ou segredo. */
export function erro(status: number, mensagem: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, erro: mensagem, ...extra }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function erroInterno(onde: string, e: unknown) {
  const ref = logErro(onde, e);
  return erro(500, `Algo deu errado. Tente de novo. (ref. ${ref})`);
}

/**
 * CSRF: toda rota que muda algo só aceita pedido vindo do próprio site.
 * O navegador sempre manda Origin em POST; site de terceiro não consegue forjar.
 */
export function origemValida(req: NextRequest): boolean {
  const origem = req.headers.get('origin');
  if (!origem) return false;
  const permitidas = new Set([new URL(req.url).origin]);
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (site) permitidas.add(new URL(site).origin);
  return permitidas.has(origem);
}

/** Limite de requisições guardado no Postgres (sem Redis pago). */
export async function dentroDoLimite(rotulo: string, tipo: 'ip' | 'tel' | 'vol', valor: string, limite: number, janelaSeg: number) {
  const { data, error } = await supabaseAdmin().rpc('rl_consumir', {
    p_chave: `${rotulo}:${hmac(tipo, valor)}`,
    p_limite: limite,
    p_janela_seg: janelaSeg,
  });
  if (error) {
    logErro('limite', error);
    // Banco fora do ar: o resto da rota também vai falhar; não bloqueia vítima por erro nosso.
    return true;
  }
  return data === true;
}

/** Só as mensagens que NÓS escrevemos no SQL (P0001/P0002) chegam ao usuário. */
export function respostaDoBanco(onde: string, e: { code?: string; message?: string }) {
  if (e.code === 'P0001') return erro(409, e.message ?? 'Não foi possível');
  // 23503 = chave estrangeira: o pedido/voluntário citado não existe (ex.: denúncia de pedido apagado).
  if (e.code === 'P0002' || e.code === '23503') return erro(404, 'Não encontrado');
  if (e.code === '42501') {
    logErro(onde, e); // aparece no log da Vercel com o motivo escrito no SQL
    return erro(403, 'Sem permissão para isso');
  }
  // 28000 = chave de criptografia ausente/errada: é configuração NOSSA, não falta de permissão do usuário.
  if (e.code === '22023') return erro(400, 'Dados inválidos');
  return erroInterno(onde, e);
}

export function exigirCron(req: NextRequest): boolean {
  const h = req.headers.get('authorization') ?? '';
  return iguaisEmTempoConstante(h, `Bearer ${envServidor().CRON_SECRET}`);
}

/**
 * Cache das rotas /api/publico. Com ?v=<versão> o conteúdo é daquela versão: a CDN pode
 * guardar à vontade (a próxima mudança gera outra URL). Sem ?v, no máximo poucos segundos.
 * O navegador nunca reaproveita sozinho (max-age=0): quem decide quando buscar é o site.
 */
export function cachePublico(req: NextRequest): Record<string, string> {
  const versionada = req.nextUrl.searchParams.has('v');
  return {
    'Cache-Control': versionada
      ? 'public, max-age=0, s-maxage=600, stale-while-revalidate=60'
      : 'public, max-age=0, s-maxage=3, stale-while-revalidate=3',
  };
}
