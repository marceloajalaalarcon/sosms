import { Entrar } from '@/components/Entrar';

export const metadata = { title: 'Entrar · SOS Enchente MS', robots: { index: false, follow: false } };

export default function PaginaEntrar() {
  return (
    <div className="pagina">
      <h1>Entrar para ajudar</h1>
      <p>Cada voluntário tem a <b>própria conta</b>. Não compartilhe login: é ele que registra quem viu o endereço de cada família.</p>
      <Entrar />
    </div>
  );
}
