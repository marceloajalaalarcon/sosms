// GET  /api/voluntario/pedidos/:id  — dados EXATOS (decifrados + auditados). Só quem aceitou.
// POST /api/voluntario/pedidos/:id  — { acao: aceitar | desistir | estender }
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { uuid } from '@/lib/shared/validacao';
import { exigirVoluntario } from '@/lib/server/guardas';
import { supabaseAdmin } from '@/lib/server/supabase';
import { todasAsChaves } from '@/lib/server/cripto';
import { dentroDoLimite, erro, origemValida, respostaDoBanco } from '@/lib/server/http';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return erro(400, 'Pedido inválido');
  const r = await exigirVoluntario({ verificado: true });
  if (!r.ok) return r.resposta;
  if (!(await dentroDoLimite('detalhe-vol', 'vol', r.s.usuario.id, 60, 3600))) return erro(429, 'Aguarde um pouco');

  // O SQL confere de novo que ESTE voluntário tem aceite ativo NESTE pedido,
  // decifra e grava log_auditoria na mesma transação.
  const { data, error } = await supabaseAdmin().rpc('ler_pedido_sensivel', {
    p_pedido: id,
    p_voluntario: r.s.usuario.id,
    p_chaves: todasAsChaves(),
  });
  if (error) return respostaDoBanco('detalhe', error);
  return NextResponse.json({ ok: true, pedido: data }, { headers: { 'Cache-Control': 'private, no-store' } });
}

const esquemaAcao = z.object({ acao: z.enum(['aceitar', 'desistir', 'estender']) });
const FUNCAO = { aceitar: 'aceitar_pedido', desistir: 'desistir_pedido', estender: 'estender_aceite' } as const;

export async function POST(req: NextRequest, ctx: Ctx) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return erro(400, 'Pedido inválido');
  const v = esquemaAcao.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Ação inválida');

  const r = await exigirVoluntario({ verificado: v.data.acao === 'aceitar' });
  if (!r.ok) return r.resposta;
  if (!(await dentroDoLimite('acao-vol', 'vol', r.s.usuario.id, 30, 600))) return erro(429, 'Aguarde um pouco');

  // Cliente do USUÁRIO: a função SQL usa auth.uid() — ninguém aceita em nome de outro.
  const { data, error } = await r.s.sb.rpc(FUNCAO[v.data.acao], { p_pedido: id });
  if (error) return respostaDoBanco('acao-' + v.data.acao, error);
  return NextResponse.json({ ok: true, prazo: data ?? null });
}
