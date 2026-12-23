'use client';
// O MapLibre (~1 MB) só é baixado quando a tela realmente mostra o mapa.
import dynamic from 'next/dynamic';

export const MapaDinamico = dynamic(() => import('./Mapa').then((m) => m.Mapa), {
  ssr: false,
  loading: () => <div className="mapa-carregando">Carregando mapa…</div>,
});
