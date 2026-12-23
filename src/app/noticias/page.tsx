import { ListaNoticias } from '@/components/ListaNoticias';
import { Cabecalho } from '@/components/Cabecalho';

export const metadata = { title: 'Avisos oficiais · SOS Enchente MS' };

export default function Noticias() {
  return (
    <div className="pagina">
      <Cabecalho icone="jornal" kicker="Só fonte oficial" titulo="Avisos oficiais">
        Defesa Civil, prefeituras, governo do estado, Bombeiros, PRF e companhias de água e energia. Sempre com hora e link da fonte.
      </Cabecalho>
      <ListaNoticias />
    </div>
  );
}
