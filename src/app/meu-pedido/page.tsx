import { MeusPedidos } from '@/components/MeusPedidos';
import { Cabecalho } from '@/components/Cabecalho';

export const metadata = { title: 'Meu pedido · SOS Enchente MS' };

export default function MeuPedido() {
  return (
    <div className="pagina pagina-estreita">
      <Cabecalho icone="pino" cor="red" kicker="Acompanhar" titulo="Meu pedido">Fica guardado só neste celular. Sem conta, sem senha.</Cabecalho>
      <MeusPedidos />
    </div>
  );
}
