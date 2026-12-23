import 'server-only';
import { supabaseUsuario } from './supabase';

export type Papel = 'voluntario' | 'moderador' | 'admin';
export type Perfil = { id: string; nome: string; cidade: string; papel: Papel; verificado: boolean };

/**
 * Quem está chamando. getUser() valida o token NO SERVIDOR DO SUPABASE
 * (não confia só no cookie). Cada rota chama isto por conta própria:
 * proxy/middleware sozinho não é segurança.
 */
export async function sessao() {
  const sb = await supabaseUsuario();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) return { sb, usuario: null, perfil: null, aal2: false };
  const { data: perfil } = await sb
    .from('voluntarios')
    .select('id, nome, cidade, papel, verificado')
    .eq('id', data.user.id)
    .single<Perfil>();
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  return { sb, usuario: data.user, perfil: perfil ?? null, aal2: aal?.currentLevel === 'aal2' };
}

/** Moderador/admin precisam de 2º fator (TOTP) ativo nesta sessão. */
export function podeModerar(s: Awaited<ReturnType<typeof sessao>>) {
  return !!s.perfil && (s.perfil.papel === 'moderador' || s.perfil.papel === 'admin') && s.aal2;
}
