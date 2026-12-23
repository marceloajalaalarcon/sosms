// POST /api/voluntario/pedidos/:id/entrega — "Entreguei" (+ código de 4 dígitos da vítima).
import { NextResponse, type NextRequest } from 'next/server';
import { esquemaEntrega, uuid } from '@/lib/shared/validacao';
import { exigirVoluntario } from '@/lib/server/guardas';
import { supabaseAdmin } from '@/lib/server/supabase';
import { todasAsChaves } from '@/lib/server/cripto';
import { dentroDoLimite, erro, origemValida, respostaDoBanco } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return erro(400, 'Pedido inválido');
  const v = esquemaEntrega.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Código deve ter 4 números');
  const r = await exigirVoluntario({ verificado: true });
  if (!r.ok) return r.resposta;
  // 10 tentativas/hora por voluntário + 5 por pedido no SQL: adivinhar 1 em 10.000 não compensa.
  if (!(await dentroDoLimite('entrega-vol', 'vol', r.s.usuario.id, 10, 3600))) return erro(429, 'Aguarde um pouco');

  const { data, error } = await supabaseAdmin().rpc('marcar_entregue', {
    p_pedido: id,
    p_voluntario: r.s.usuario.id,
    p_codigo: v.data.codigo || null,
    p_chaves: todasAsChaves(),
  });
  if (error) return respostaDoBanco('entrega', error);
  return NextResponse.json({ ok: true, resultado: data });
}
