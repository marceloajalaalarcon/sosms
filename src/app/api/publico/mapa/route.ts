// GET /api/publico/mapa — pontos BORRADOS, sem nome, sem telefone, sem endereço.
// Cache na borda (CDN) por versão: o site só pede de novo quando /api/publico/versao muda.
import { NextResponse, type NextRequest } from 'next/server';
import { supabasePublico } from '@/lib/server/supabase';
import { cachePublico, erroInterno } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { data, error } = await supabasePublico()
    .from('vw_pedidos_publicos')
    .select('id, tipo, urgencia, pessoas, tem_vulneravel, cidade, lat, lng, status, aguardando_desde, expira_em, denunciado')
    .limit(5000);
  if (error) return erroInterno('publico-mapa', error);
  return NextResponse.json(
    { pedidos: data, geradoEm: new Date().toISOString() },
    { headers: cachePublico(req) },
  );
}
