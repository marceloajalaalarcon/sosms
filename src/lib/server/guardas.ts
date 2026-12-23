import 'server-only';
import { sessao, type Perfil } from './auth';
import { erro } from './http';

type Ok = { ok: true; s: Awaited<ReturnType<typeof sessao>> & { perfil: Perfil; usuario: NonNullable<Awaited<ReturnType<typeof sessao>>['usuario']> } };
type Falha = { ok: false; resposta: Response };

/** Logado e com perfil. `verificado: true` exige telefone conferido por moderador. */
export async function exigirVoluntario(opcoes: { verificado?: boolean } = {}): Promise<Ok | Falha> {
  const s = await sessao();
  if (!s.usuario || !s.perfil) return { ok: false, resposta: erro(401, 'Faça login') };
  if (opcoes.verificado && !s.perfil.verificado) {
    return { ok: false, resposta: erro(403, 'Seu cadastro ainda não foi verificado por um moderador') };
  }
  return { ok: true, s: s as Ok['s'] };
}

/** Moderador/admin COM 2º fator nesta sessão. */
export async function exigirModerador(apenasAdmin = false): Promise<Ok | Falha> {
  const r = await exigirVoluntario();
  if (!r.ok) return r;
  const p = r.s.perfil.papel;
  const papelOk = apenasAdmin ? p === 'admin' : p === 'moderador' || p === 'admin';
  if (!papelOk) return { ok: false, resposta: erro(403, 'Sem permissão') };
  if (!r.s.aal2) return { ok: false, resposta: erro(403, 'Ative e confirme o 2º fator (app autenticador)', { precisa2fa: true }) };
  return r;
}
