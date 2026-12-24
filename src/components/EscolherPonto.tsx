'use client';
// Marcar um lugar PÚBLICO (abrigo, doação, bloqueio) tocando no mapa ou buscando pelo nome.
// Ninguém precisa saber latitude e longitude.
import { useEffect, useRef, useState } from 'react';
import { CIDADES_MS } from '@/lib/shared/config';
import { cidadeDoPonto, textoPrecisao } from '@/lib/cliente/localizacao';
import { MapaDinamico } from './mapa/MapaDinamico';
import { Icone } from './Icone';

export type Ponto = { lat: number; lng: number; erroM: number };

export function EscolherPonto({ ponto, onPonto, onCidade, onRua }: {
  ponto: Ponto | null;
  onPonto: (p: Ponto) => void;
  onCidade?: (cidade: string) => void;
  onRua?: (rua: string) => void;
}) {
  const [busca, setBusca] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const avisarCidade = useRef(onCidade);
  avisarCidade.current = onCidade;

  useEffect(() => {
    if (!ponto) return;
    const c = new AbortController();
    const t = setTimeout(async () => {
      const cidade = await cidadeDoPonto(ponto.lat, ponto.lng, CIDADES_MS, c.signal);
      if (cidade && !c.signal.aborted) avisarCidade.current?.(cidade);
    }, 1100);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [ponto]);

  const procurar = async () => {
    const q = busca.trim();
    if (q.length < 3 || buscando) return;
    setBuscando(true);
    setAviso(null);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q + ', Mato Grosso do Sul')}`, { signal: AbortSignal.timeout(8000) });
      const achado = (await r.json())?.[0];
      if (achado) {
        onPonto({ lat: Number(achado.lat), lng: Number(achado.lon), erroM: 200 });
        setAviso('Achei. Confira no mapa e toque no ponto exato.');
      } else setAviso('Não achei esse lugar. Tente com a cidade junto, ou toque no mapa.');
    } catch {
      setAviso('Busca indisponível agora. Toque no mapa.');
    } finally {
      setBuscando(false);
    }
  };

  return (
    <div style={{ marginBottom: 12 }}>
      <label className="campo" htmlFor="busca-ponto">Onde fica? Busque ou toque no mapa</label>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <input
          id="busca-ponto" className="entrada" style={{ flex: 1, minWidth: 0 }} value={busca} placeholder="Rua, escola, bairro, cidade"
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); procurar(); } }}
        />
        <button type="button" className="botao" onClick={procurar} disabled={buscando}><Icone nome="busca" tamanho={18} /> {buscando ? '…' : 'Buscar'}</button>
      </div>
      <div className="mapa-escolha">
        <MapaDinamico
          mostrarControleCamadas={false}
          camadasIniciais={{ pedidos: false, abrigos: false, pontos: false, bloqueios: false }}
          marcador={ponto ? [ponto.lng, ponto.lat] : null}
          onRua={(rua) => rua && ponto && ponto.erroM <= 100 && onRua?.(rua)}
          onClicarMapa={([lng, lat], erroM) => { setAviso(null); onPonto({ lat, lng, erroM }); }}
        />
      </div>
      <p className="pequeno" role="status">
        {aviso ?? (!ponto ? 'Nenhum ponto marcado ainda.' : ponto.erroM > 100 ? `Ponto impreciso (erro de até ${textoPrecisao(ponto.erroM)}). Toque de novo, no lugar exato.` : 'Ponto marcado. Para mudar, toque em outro lugar.')}
      </p>
    </div>
  );
}
