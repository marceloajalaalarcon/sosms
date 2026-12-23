// GET /api/cron/limpeza — Vercel Cron (1x/dia no plano Hobby). Apaga do Storage as
// fotos de pedidos cujos dados pessoais já foram apagados. O resto da manutenção
// roda no próprio Postgres (pg_cron a cada 5 min).
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/server/supabase';
import { erro, erroInterno, exigirCron } from '@/lib/server/http';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!exigirCron(req)) return erro(401, 'Não autorizado');
  const sb = supabaseAdmin();
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const { data, error } = await sb.rpc('pegar_fotos_para_apagar', { p_limite: 100 });
    if (error) return erroInterno('cron-fotos', error);
    const ids = (data ?? []) as string[];
    if (!ids.length) break;
    const { error: e2 } = await sb.storage.from('fotos-pedidos').remove(ids.map((id) => `${id}.bin`));
    if (e2) {
      // devolve para a fila e tenta amanhã
      await sb.from('fotos_para_apagar').insert(ids.map((foto_id) => ({ foto_id })));
      return erroInterno('cron-fotos-remove', e2);
    }
    total += ids.length;
  }
  return NextResponse.json({ ok: true, fotosApagadas: total });
}
