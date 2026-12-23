// GET /api/voluntario/sessao — perfil + token CURTO só para o Realtime do painel.
// O token de renovação (refresh) nunca sai do cookie httpOnly.
import { NextResponse } from 'next/server';
import { exigirVoluntario } from '@/lib/server/guardas';

export const runtime = 'nodejs';

export async function GET() {
  const r = await exigirVoluntario();
  if (!r.ok) return r.resposta;
  const { data } = await r.s.sb.auth.getSession();
  return NextResponse.json({
    ok: true,
    perfil: r.s.perfil,
    aal2: r.s.aal2,
    email: r.s.usuario.email,
    realtime: data.session ? { token: data.session.access_token, expiraEm: data.session.expires_at } : null,
  });
}
