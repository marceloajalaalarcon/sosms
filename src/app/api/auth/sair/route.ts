import { NextResponse, type NextRequest } from 'next/server';
import { supabaseUsuario } from '@/lib/server/supabase';
import { erro, origemValida } from '@/lib/server/http';

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const sb = await supabaseUsuario();
  await sb.auth.signOut();
  return NextResponse.json({ ok: true });
}
