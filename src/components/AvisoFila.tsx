'use client';
// Mostra em TODAS as telas se existe pedido "AINDA NÃO ENVIADO" e tenta enviar sozinho.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { inicializar, lerFila, ouvirFila, processarFila, type ItemFila } from '@/lib/cliente/fila-offline';
import { Icone } from './Icone';

export function AvisoFila() {
  const [fila, setFila] = useState<ItemFila[]>([]);
  const [online, setOnline] = useState(true);
  const turnstile = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    const atualizar = () => lerFila().then((f) => vivo && setFila(f));
    const tentar = () => processarFila(turnstile.current);
    inicializar().then(() => {
      atualizar();
      tentar();
    });
    const tirar = ouvirFila(atualizar);
    const on = () => {
      setOnline(true);
      tentar();
    };
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const t = setInterval(tentar, 30000);
    return () => {
      vivo = false;
      tirar();
      clearInterval(t);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const pendentes = fila.filter((i) => i.estado === 'pendente' || i.estado === 'enviando');
  const recusados = fila.filter((i) => i.estado === 'recusado');

  return (
    <>
      <div ref={turnstile} className="turnstile-oculto" />
      {pendentes.length > 0 && (
        <div className="aviso-fila pendente" role="status">
          <Icone nome="relogio" tamanho={16} />
          <span>
            <strong>{pendentes.length === 1 ? 'Pedido ainda não enviado' : `${pendentes.length} pedidos ainda não enviados`}.</strong>{' '}
            {online ? 'Tentando de novo…' : 'Sem internet: enviamos sozinhos quando voltar.'}
          </span>
          <a href="tel:193" className="aviso-fila-emerg">Perigo: 193</a>
        </div>
      )}
      {recusados.length > 0 && (
        <div className="aviso-fila recusado" role="status">
          <Icone nome="alerta" tamanho={16} />
          <span>Pedido não aceito: {recusados[0].ultimoErro}</span>
          <Link href="/meu-pedido">Ver</Link>
        </div>
      )}
    </>
  );
}
