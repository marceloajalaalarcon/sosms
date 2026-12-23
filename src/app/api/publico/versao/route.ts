// GET /api/publico/versao — "algo mudou?" em ~100 bytes. Os celulares perguntam a cada
// poucos segundos; a CDN segura 1 s, então o banco recebe no máximo ~1 consulta por segundo por região,
// não importa quantas pessoas estejam com o site aberto.
import { NextResponse } from 'next/server';
import { supabasePublico } from '@/lib/server/supabase';
import { erroInterno } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { data, error } = await supabasePublico().rpc('versao_publica');
  if (error) return erroInterno('publico-versao', error);
  return NextResponse.json(
    { ...(data as Record<string, string>), geradoEm: new Date().toISOString() },
    { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=1, stale-while-revalidate=1' } },
  );
}
