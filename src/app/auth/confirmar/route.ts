// GET /auth/confirmar — volta do link mágico / confirmação de e-mail.
import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { supabaseUsuario } from '@/lib/server/supabase';
import { logErro } from '@/lib/server/http';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const tipo = url.searchParams.get('type') as EmailOtpType | null;
  const sb = await supabaseUsuario();

  let ok = false;
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    ok = !error;
    if (error) logErro('confirmar-code', error);
  } else if (tokenHash && tipo) {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: tipo });
    ok = !error;
    if (error) logErro('confirmar-otp', error);
  }
  // Destino fixo: nada de "?next=" vindo da URL (evita redirecionamento aberto).
  return NextResponse.redirect(new URL(ok ? '/ajudar' : '/entrar?erro=link', url.origin));
}
