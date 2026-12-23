import { MeusPedidos } from '@/components/MeusPedidos';

export const metadata = { title: 'Meu pedido · SOS Enchente MS' };

export default function MeuPedido() {
  return (
    <div className="pagina">
      <h1>Meu pedido</h1>
      <MeusPedidos />
    </div>
  );
}
