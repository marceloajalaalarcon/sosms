// GET /api/publico/camadas — abrigos, pontos de doação e bloqueios (dados públicos oficiais).
import { NextResponse } from 'next/server';
import { supabasePublico } from '@/lib/server/supabase';
import { erroInterno } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  const sb = supabasePublico();
  const agora = new Date().toISOString();
  const [abrigos, pontos, bloqueios] = await Promise.all([
    sb.from('abrigos').select('id, nome, cidade, endereco, lat, lng, capacidade, ocupacao, aceita, contato_publico, fonte, atualizado_em').eq('ativo', true).limit(2000),
    sb.from('pontos_doacao').select('id, nome, cidade, endereco, lat, lng, aceita, precisa_agora, horario, fonte, atualizado_em').eq('ativo', true).limit(2000),
    sb.from('bloqueios_via').select('id, rodovia, trecho, tipo, cidade, lat, lng, fonte, fonte_link, atualizado_em, expira_em').gt('expira_em', agora).limit(2000),
  ]);
  const falha = abrigos.error ?? pontos.error ?? bloqueios.error;
  if (falha) return erroInterno('publico-camadas', falha);
  return NextResponse.json(
    { abrigos: abrigos.data, pontos: pontos.data, bloqueios: bloqueios.data, geradoEm: agora },
    { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=120, stale-while-revalidate=600' } },
  );
}
