import type { MetadataRoute } from 'next';

// robots.txt é PÚBLICO: listar rota interna aqui seria entregar o endereço.
// As áreas logadas usam <meta name="robots" content="noindex"> e exigem login.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/' }] };
}
