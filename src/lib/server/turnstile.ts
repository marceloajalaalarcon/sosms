import 'server-only';
import { envServidor } from './env';

/** Confere o token do Cloudflare Turnstile no servidor. Sem isso, robô passa. */
export async function conferirTurnstile(token: string, ip: string | null): Promise<boolean> {
  const corpo = new URLSearchParams({ secret: envServidor().TURNSTILE_SECRET_KEY, response: token });
  if (ip) corpo.set('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: corpo,
      signal: AbortSignal.timeout(6000),
    });
    const j = (await r.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    return false; // na dúvida, não deixa passar
  }
}
