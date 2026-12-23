import type { NextConfig } from 'next';

// ---------------------------------------------------------------------
// Trava anti-vazamento da chave-mestra (lição LiteLLM):
// se qualquer variável NEXT_PUBLIC_ contiver uma chave secreta do Supabase,
// o build QUEBRA. Melhor um deploy falhar do que a service_role ir para o navegador.
// ---------------------------------------------------------------------
function papelDoJwt(valor: string): string | null {
  const partes = valor.split('.');
  if (partes.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}
const SEGREDOS = ['SUPABASE_SERVICE_ROLE_KEY', 'TURNSTILE_SECRET_KEY', 'CRIPTO_CHAVES', 'HMAC_SEGREDO', 'ORS_API_KEY', 'CRON_SECRET'];
for (const [nome, valor] of Object.entries(process.env)) {
  if (!nome.startsWith('NEXT_PUBLIC_') || !valor) continue;
  const vazou =
    valor.startsWith('sb_secret_') ||
    papelDoJwt(valor) === 'service_role' ||
    SEGREDOS.some((s) => process.env[s] && process.env[s] === valor);
  if (vazou) throw new Error(`PERIGO: a variável pública ${nome} contém uma chave SECRETA. Build interrompido.`);
}

// Link de confirmação de e-mail apontando para localhost em produção: barra o deploy com aviso claro.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? '';
if (process.env.VERCEL_ENV === 'production' && /localhost|127\.0\.0\.1/.test(siteUrl)) {
  throw new Error('NEXT_PUBLIC_SITE_URL está como localhost na produção. Troque na Vercel pelo endereço real (https://...).');
}

const nextConfig: NextConfig = {
  poweredByHeader: false, // não anuncia "X-Powered-By: Next.js"
  productionBrowserSourceMaps: false, // sem mapa do código-fonte para o atacante
  reactStrictMode: true,
  async headers() {
    const base = [
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      // GPS e câmera só nesta origem, e mesmo assim o navegador pergunta ao usuário.
      { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=(), payment=(), usb=()' },
    ];
    return [
      { source: '/(.*)', headers: base },
      // Rotas de API nunca vão para cache compartilhado, exceto as /api/publico (que definem o próprio cache).
      { source: '/api/((?!publico).*)', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/' }] },
    ];
  },
};

export default nextConfig;
