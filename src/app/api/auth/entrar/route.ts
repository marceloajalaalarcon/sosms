// POST /api/auth/entrar — login de voluntário pelo SERVIDOR (cookie httpOnly).
// Contra força bruta: Turnstile (repassado ao Supabase Auth) + limite por IP + limites do próprio Auth.
// Contra enumeração: a resposta é a MESMA exista ou não o e-mail.
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { supabaseUsuario } from '@/lib/server/supabase';
import { dentroDoLimite, erro, ipDoCliente, logErro, origemValida } from '@/lib/server/http';

export const runtime = 'nodejs';

const esquema = z.discriminatedUnion('modo', [
  z.object({ modo: z.literal('senha'), email: z.email().max(200), senha: z.string().min(10).max(200), turnstile: z.string().min(10) }),
  z.object({ modo: z.literal('cadastro'), email: z.email().max(200), senha: z.string().min(10).max(200), turnstile: z.string().min(10) }),
]);

// Erros do cadastro que podem ser ditos sem ajudar atacante (nenhum revela dado de terceiros além do que o Auth já revela).
const ERROS_CADASTRO: Record<string, string> = {
  captcha_failed: 'A verificação anti-robô falhou. Recarregue a página e tente de novo.',
  weak_password: 'Senha fraca. Use 10 caracteres ou mais, misturando letras e números.',
  user_already_exists: 'Não foi possível criar conta com este e-mail. Se você já tem conta, use “Entrar”.',
  email_exists: 'Não foi possível criar conta com este e-mail. Se você já tem conta, use “Entrar”.',
  signup_disabled: 'Cadastro de voluntários fechado no momento.',
  over_email_send_rate_limit: 'Muitos cadastros agora. Tente de novo em 1 hora.',
  over_request_rate_limit: 'Muitas tentativas. Espere alguns minutos.',
  email_address_invalid: 'Este e-mail não foi aceito. Confira se está certo.',
};

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const v = esquema.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Confira e-mail e senha (mínimo 10 caracteres)');
  if (!(await dentroDoLimite('login-ip', 'ip', ipDoCliente(req), 10, 900))) return erro(429, 'Muitas tentativas. Espere 15 minutos.');

  const sb = await supabaseUsuario();
  // Endereço de volta do e-mail. Em produção, um NEXT_PUBLIC_SITE_URL de localhost é ignorado
  // (link de confirmação apontando para localhost). O Supabase ainda confere a lista de URLs permitidas.
  const configurado = process.env.NEXT_PUBLIC_SITE_URL;
  const ehLocal = !!configurado && /localhost|127\.0\.0\.1/.test(configurado);
  const site = configurado && !(ehLocal && process.env.NODE_ENV === 'production') ? configurado : new URL(req.url).origin;
  const d = v.data;

  if (d.modo === 'cadastro') {
    const { data, error } = await sb.auth.signUp({
      email: d.email,
      password: d.senha,
      options: { captchaToken: d.turnstile, emailRedirectTo: `${site}/auth/confirmar` },
    });
    if (error) {
      logErro('cadastro', error);
      return erro(error.status === 429 ? 429 : 400, ERROS_CADASTRO[error.code ?? ''] ?? 'Não foi possível criar a conta agora (ref. no log). Tente de novo.');
    }
    // Com "Confirm email" desligado no Supabase, a conta já nasce com sessão (cookie httpOnly gravado acima).
    // Continua sem acesso a dados de vítimas até um moderador verificar o voluntário.
    if (!error && data.session) return NextResponse.json({ ok: true, entrou: true });
    return NextResponse.json({ ok: true, mensagem: 'Se o cadastro for possível, você receberá um e-mail para confirmar.' });
  }

  const { error } = await sb.auth.signInWithPassword({ email: d.email, password: d.senha, options: { captchaToken: d.turnstile } });
  if (error) {
    logErro('login-senha', error);
    return erro(401, 'E-mail ou senha não conferem.'); // nunca diz qual dos dois
  }
  return NextResponse.json({ ok: true });
}
