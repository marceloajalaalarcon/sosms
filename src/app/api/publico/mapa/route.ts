// GET /api/publico/mapa — pontos BORRADOS, sem nome, sem telefone, sem endereço.
// Cache na borda (CDN) por 30 s: mil celulares abrindo = ~2 consultas por minuto no banco.
import { NextResponse } from 'next/server';
import { supabasePublico } from '@/lib/server/supabase';
import { erroInterno } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { data, error } = await supabasePublico()
    .from('vw_pedidos_publicos')
    .select('id, tipo, urgencia, pessoas, tem_vulneravel, cidade, lat, lng, status, aguardando_desde, expira_em, denunciado')
    .limit(5000);
  if (error) return erroInterno('publico-mapa', error);
  return NextResponse.json(
    { pedidos: data, geradoEm: new Date().toISOString() },
    { headers: { 'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=120' } },
  );
}
