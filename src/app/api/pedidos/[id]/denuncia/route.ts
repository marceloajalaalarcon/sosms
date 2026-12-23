// POST /api/pedidos/:id/denuncia — "parece falso" em 1 toque. Não remove: vai para a moderação.
import { NextResponse, type NextRequest } from 'next/server';
import { esquemaDenuncia, uuid } from '@/lib/shared/validacao';
import { hmac } from '@/lib/server/cripto';
import { supabaseAdmin } from '@/lib/server/supabase';
import { sessao } from '@/lib/server/auth';
import { dentroDoLimite, erro, ipDoCliente, origemValida, respostaDoBanco } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return erro(400, 'Pedido inválido');
  const v = esquemaDenuncia.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Motivo inválido');

  const ip = ipDoCliente(req);
  if (!(await dentroDoLimite('denuncia-ip', 'ip', ip, 10, 3600))) return erro(429, 'Aguarde um pouco');

  // Voluntário logado conta como origem própria; anônimo conta pelo IP.
  const s = await sessao();
  const origem = s.usuario ? hmac('vol', s.usuario.id) : hmac('ip', ip);

  const { data, error } = await supabaseAdmin().rpc('registrar_denuncia', {
    p_pedido: id,
    p_motivo: v.data.motivo,
    p_origem_hash: origem,
  });
  if (error) return respostaDoBanco('denuncia', error);
  return NextResponse.json({ ok: true, registrada: data === true });
}
