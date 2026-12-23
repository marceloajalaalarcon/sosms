// POST /api/pedidos/gestao — a vítima vê status/código, renova, confirma, cancela ou apaga.
// Quem prova que é dona do pedido é o token de 256 bits guardado só no celular dela.
import { NextResponse, type NextRequest } from 'next/server';
import { esquemaGestao } from '@/lib/shared/validacao';
import { hashToken, todasAsChaves } from '@/lib/server/cripto';
import { supabaseAdmin } from '@/lib/server/supabase';
import { dentroDoLimite, erro, ipDoCliente, origemValida, respostaDoBanco, logErro } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const v = esquemaGestao.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Dados inválidos');
  if (!(await dentroDoLimite('gestao-ip', 'ip', ipDoCliente(req), 400, 600))) return erro(429, 'Aguarde um pouco');

  const sb = supabaseAdmin();
  const { data, error } = await sb.rpc('gestao_pedido', {
    p_token_hash: hashToken(v.data.token),
    p_acao: v.data.acao,
    p_chaves: todasAsChaves(),
  });
  if (error) return respostaDoBanco('gestao', error);

  if (v.data.acao === 'apagar' && data?.foto_id) {
    const { error: e } = await sb.storage.from('fotos-pedidos').remove([`${data.foto_id}.bin`]);
    if (e) logErro('apagar-foto', e); // fica na fila fotos_para_apagar; o cron tenta de novo
    delete data.foto_id;
  }
  return NextResponse.json({ ok: true, pedido: data });
}
