import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import './globals.css';
import { Navegacao } from '@/components/Navegacao';
import { FaixaNoticias } from '@/components/FaixaNoticias';
import { AvisoFila } from '@/components/AvisoFila';
import { RegistrarSW } from '@/components/RegistrarSW';

export const metadata: Metadata = {
  title: 'SOS Enchente MS',
  description: 'Peça ou ofereça ajuda na enchente do Mato Grosso do Sul. Gratuito.',
  manifest: '/manifest.webmanifest',
  applicationName: 'SOS Enchente MS',
  appleWebApp: { capable: true, title: 'SOS Enchente', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icones/icone.svg', apple: '/icones/icone-180.png' },
  formatDetection: { telephone: false },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#b00000',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Ler o cabeçalho torna a página dinâmica: é o que permite o nonce da CSP em cada resposta.
  await headers();
  return (
    <html lang="pt-BR">
      <body>
        <a href="#conteudo" className="pular">Pular para o conteúdo</a>
        <FaixaNoticias />
        <AvisoFila />
        <main id="conteudo">{children}</main>
        <Navegacao />
        <RegistrarSW />
      </body>
    </html>
  );
}
