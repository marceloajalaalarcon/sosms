// GET /api/voluntario/pedidos/:id/foto — baixa os bytes CIFRADOS do bucket privado,
// decifra no servidor e entrega sem cache. Mais rígido que URL assinada:
// o link não pode ser repassado para outra pessoa abrir.
import { type NextRequest } from 'next/server';
import { uuid } from '@/lib/shared/validacao';
import { exigirVoluntario } from '@/lib/server/guardas';
import { supabaseAdmin } from '@/lib/server/supabase';
import { decifrarFoto } from '@/lib/server/cripto';
import { erro, erroInterno, respostaDoBanco } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!uuid.safeParse(id).success) return erro(400, 'Pedido inválido');
  const r = await exigirVoluntario({ verificado: true });
  if (!r.ok) return r.resposta;

  const sb = supabaseAdmin();
  const { data: fotoId, error } = await sb.rpc('foto_do_pedido', { p_pedido: id, p_voluntario: r.s.usuario.id });
  if (error) return respostaDoBanco('foto', error);
  if (!fotoId) return erro(404, 'Sem foto');

  const { data: arquivo, error: e2 } = await sb.storage.from('fotos-pedidos').download(`${fotoId}.bin`);
  if (e2 || !arquivo) return erroInterno('foto-download', e2);
  try {
    const img = decifrarFoto(Buffer.from(await arquivo.arrayBuffer()));
    return new Response(new Uint8Array(img), {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'inline',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return erroInterno('foto-decifrar', e);
  }
}
