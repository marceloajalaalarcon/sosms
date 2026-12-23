// POST /api/auth/mfa — 2º fator (TOTP, app autenticador). Obrigatório para moderador/admin.
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { supabaseUsuario } from '@/lib/server/supabase';
import { dentroDoLimite, erro, logErro, origemValida } from '@/lib/server/http';

export const runtime = 'nodejs';

const esquema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('estado') }),
  z.object({ acao: z.literal('inscrever') }),
  z.object({ acao: z.literal('verificar'), factorId: z.string().min(10).max(80), codigo: z.string().regex(/^\d{6}$/) }),
]);

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const v = esquema.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Dados inválidos');
  const sb = await supabaseUsuario();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return erro(401, 'Faça login');
  if (!(await dentroDoLimite('mfa', 'vol', u.user.id, 10, 900))) return erro(429, 'Muitas tentativas. Espere 15 minutos.');

  if (v.data.acao === 'estado') {
    const { data } = await sb.auth.mfa.listFactors();
    const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    const fator = data?.totp?.find((f) => f.status === 'verified');
    return NextResponse.json({ ok: true, aal: aal?.currentLevel, factorId: fator?.id ?? null });
  }

  if (v.data.acao === 'inscrever') {
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `sos-${Date.now()}` });
    if (error || !data) {
      logErro('mfa-enroll', error);
      return erro(400, 'Não foi possível iniciar o 2º fator');
    }
    return NextResponse.json({ ok: true, factorId: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
  }

  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: v.data.factorId, code: v.data.codigo });
  if (error) return erro(401, 'Código não confere');
  return NextResponse.json({ ok: true });
}
