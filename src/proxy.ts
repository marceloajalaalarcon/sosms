// Proxy (antigo "middleware" no Next 16). Faz 2 coisas:
// 1) CSP com nonce novo a cada página: script injetado por atacante não roda.
// 2) Renova a sessão (cookie httpOnly) e manda para /entrar quem abre área logada sem login.
// NÃO é a segurança principal: cada rota de API confere login/papel de novo.
import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const AREAS_LOGADAS = ['/ajudar', '/moderacao', '/perfil'];

function montarCSP(nonce: string) {
  const supa = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const supaWs = supa.replace(/^https:/, 'wss:');
  const dev = process.env.NODE_ENV !== 'production';
  const tiles = 'https://tiles.openfreemap.org https://server.arcgisonline.com https://gibs.earthdata.nasa.gov';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ''}`,
    // Estilo inline é exigido pelo MapLibre e por atributos style do React. Script inline continua PROIBIDO.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: ${tiles}`,
    `font-src 'self' data:`,
    `connect-src 'self' ${supa} ${supaWs} ${tiles} https://metadata.maptiles.arcgis.com https://nominatim.openstreetmap.org https://challenges.cloudflare.com`,
    `frame-src https://challenges.cloudflare.com`,
    `worker-src 'self' blob:`,
    `child-src blob:`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    dev ? '' : 'upgrade-insecure-requests',
  ]
    .filter(Boolean)
    .join('; ');
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const csp = montarCSP(nonce);

  const cabecalhos = new Headers(request.headers);
  cabecalhos.set('x-nonce', nonce);
  cabecalhos.set('content-security-policy', csp);

  let resposta = NextResponse.next({ request: { headers: cabecalhos } });

  const caminho = request.nextUrl.pathname;
  const protegida = AREAS_LOGADAS.some((a) => caminho === a || caminho.startsWith(a + '/'));

  if (protegida) {
    const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 8 * 60 * 60 },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (lista, extras) => {
          lista.forEach(({ name, value }) => request.cookies.set(name, value));
          resposta = NextResponse.next({ request: { headers: cabecalhos } });
          lista.forEach(({ name, value, options }) => resposta.cookies.set(name, value, { ...options, httpOnly: true }));
          Object.entries(extras ?? {}).forEach(([k, v]) => resposta.headers.set(k, v));
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      const destino = new URL('/entrar', request.url);
      return NextResponse.redirect(destino);
    }
  }

  resposta.headers.set('Content-Security-Policy', csp);
  return resposta;
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|icones|sw.js|manifest.webmanifest|favicon.ico|robots.txt).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
