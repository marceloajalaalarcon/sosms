import { Perfil } from '@/components/Perfil';

export const metadata = { title: 'Meu perfil · SOS Enchente MS', robots: { index: false, follow: false } };

export default function PaginaPerfil() {
  return (
    <div className="pagina">
      <h1>Meu perfil de voluntário</h1>
      <Perfil />
    </div>
  );
}
