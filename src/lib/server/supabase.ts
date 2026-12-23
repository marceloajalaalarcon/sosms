import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient, type CookieOptionsWithName } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { envServidor } from './env';

// Cookie de sessão: httpOnly (JavaScript da página NÃO lê), Secure, SameSite=Lax,
// vida curta (8 h). O token nunca vai para localStorage.
export const OPCOES_COOKIE: CookieOptionsWithName = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: 8 * 60 * 60,
};

/** Cliente "como o usuário logado": anon key + cookie. Continua preso à RLS. */
export async function supabaseUsuario() {
  const loja = await cookies();
  const e = envServidor();
  return createServerClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: OPCOES_COOKIE,
    cookies: {
      getAll: () => loja.getAll(),
      setAll: (lista) => {
        try {
          lista.forEach(({ name, value, options }) => loja.set(name, value, { ...options, ...OPCOES_COOKIE }));
        } catch {
          // Server Component não grava cookie; o proxy renova a sessão.
        }
      },
    },
  });
}

let admin: SupabaseClient | null = null;

/**
 * SERVICE_ROLE = chave-mestra (ignora RLS). Só rotas de API, sempre depois de
 * conferir quem pede. 'server-only' quebra o build se o navegador importar.
 */
export function supabaseAdmin(): SupabaseClient {
  if (!admin) {
    const e = envServidor();
    admin = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return admin;
}

let publico: SupabaseClient | null = null;

/** Cliente com a anon key SEM sessão: para ler só o que é público (menor privilégio). */
export function supabasePublico(): SupabaseClient {
  if (!publico) {
    const e = envServidor();
    publico = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return publico;
}
