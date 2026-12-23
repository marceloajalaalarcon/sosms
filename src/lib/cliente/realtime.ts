'use client';
// Cliente Supabase do navegador APENAS para o Realtime do painel.
// Sem sessão salva: recebe um access token curto do nosso servidor e o mantém só na memória.
// O refresh token fica no cookie httpOnly — JavaScript nenhum (nem de atacante) o lê.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cliente: SupabaseClient | null = null;

export function clienteRealtime(): SupabaseClient {
  if (!cliente) {
    cliente = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 5 } },
    });
  }
  return cliente;
}
