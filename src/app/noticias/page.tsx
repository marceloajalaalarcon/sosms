import { ListaNoticias } from '@/components/ListaNoticias';

export const metadata = { title: 'Avisos oficiais · SOS Enchente MS' };

export default function Noticias() {
  return (
    <div className="pagina">
      <h1>Avisos oficiais</h1>
      <p className="pequeno">Só fonte oficial: Defesa Civil, prefeituras, governo do estado, Bombeiros, PRF e companhias de água/energia. Sem comentários, sem compartilhamento.</p>
      <ListaNoticias />
    </div>
  );
}
