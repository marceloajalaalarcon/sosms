// GET /api/publico/noticias — avisos oficiais que ainda não venceram.
import { NextResponse } from 'next/server';
import { supabasePublico } from '@/lib/server/supabase';
import { erroInterno } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { data, error } = await supabasePublico()
    .from('noticias')
    .select('id, titulo, cidade, fonte, fonte_nome, fonte_link, publicada_em, expira_em')
    .gt('expira_em', new Date().toISOString())
    .order('publicada_em', { ascending: false })
    .limit(30);
  if (error) return erroInterno('publico-noticias', error);
  return NextResponse.json(
    { noticias: data, geradoEm: new Date().toISOString() },
    { headers: { 'Cache-Control': 'public, max-age=20, s-maxage=30, stale-while-revalidate=300' } },
  );
}
