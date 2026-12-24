'use client';
// Mapa MapLibre + OpenFreeMap (gratuito, sem chave). Agrupamento (cluster) no
// celular/navegador e o "alerta que cresce": raio, cor e velocidade do pulso
// saem de lib/shared/prioridade.ts e são recalculados a cada 30 s.
import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { obterLocalizacao, textoPrecisao } from '@/lib/cliente/localizacao';
import { REGIAO, TIPOS_AJUDA, STATUS_PEDIDO } from '@/lib/shared/config';
import { Icone, type NomeIcone } from '../Icone';
import { corMarcador, minutosEsperando, nivelAlerta, raioMarcador, textoEspera, type PedidoMapa } from '@/lib/shared/prioridade';

export type Abrigo = { id: string; nome: string; cidade: string; endereco: string; lat: number; lng: number; capacidade?: number | null; ocupacao?: number | null; aceita: string[]; contato_publico?: string | null; atualizado_em: string };
export type PontoDoacao = { id: string; nome: string; cidade: string; endereco: string; lat: number; lng: number; aceita: string[]; precisa_agora: string[]; horario?: string | null; atualizado_em: string };
export type Bloqueio = { id: string; rodovia: string; trecho: string; tipo: string; cidade: string; lat: number; lng: number; fonte: string; fonte_link: string; atualizado_em: string };

export type Camadas = { pedidos: boolean; abrigos: boolean; pontos: boolean; bloqueios: boolean; satelite: boolean; nuvens: boolean };
export const CAMADAS_PADRAO: Camadas = { pedidos: true, abrigos: true, pontos: true, bloqueios: true, satelite: false, nuvens: false };

export type MapaRef = { voarPara: (lng: number, lat: number, zoom?: number) => void };

type Props = {
  pedidos?: PedidoMapa[];
  abrigos?: Abrigo[];
  pontos?: PontoDoacao[];
  bloqueios?: Bloqueio[];
  camadasIniciais?: Partial<Camadas>;
  selecionado?: string | null;
  onSelecionar?: (id: string) => void;
  rota?: { type: 'LineString'; coordinates: [number, number][] } | null;
  destino?: [number, number] | null;
  marcador?: [number, number] | null;
  /** Raio de incerteza do marcador, em metros (círculo em volta do ponto). */
  precisaoM?: number | null;
  /** `erroM`: quanto um toque pode errar no zoom atual, em metros. */
  onClicarMapa?: (lngLat: [number, number], erroM: number) => void;
  /** Rua mais próxima do marcador (null = nenhuma perto). Lida do mapa já baixado: nada sai do aparelho. */
  onRua?: (rua: string | null) => void;
  mostrarControleCamadas?: boolean;
  className?: string;
};

const ESTILO = 'https://tiles.openfreemap.org/styles/liberty';
const FONTE_TEXTO = ['Noto Sans Bold'];

maplibregl.setWorkerUrl('/vendor/maplibre-gl-worker.mjs');

function horaGoes(): { iso: string; rotulo: string } {
  // GOES gera imagem a cada 10 min; o GIBS publica com atraso (~30–60 min, não confirmado).
  const t = new Date(Date.now() - 50 * 60000);
  t.setUTCMinutes(Math.floor(t.getUTCMinutes() / 10) * 10, 0, 0);
  return { iso: t.toISOString().slice(0, 19) + 'Z', rotulo: t.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) };
}

const dentroDoMS = (lat: number, lng: number) =>
  lat >= REGIAO.limites.latMin && lat <= REGIAO.limites.latMax && lng >= REGIAO.limites.lngMin && lng <= REGIAO.limites.lngMax;

/**
 * Botão "onde estou". O do MapLibre fica desativado PARA SEMPRE depois de uma recusa
 * (ícone riscado, sem clique). Este deixa tentar de novo e diz o motivo do erro.
 * A posição fica só no navegador: não é enviada a lugar nenhum.
 */
function controleOndeEstou(m: maplibregl.Map, avisar: (t: string | null) => void): maplibregl.IControl {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'maplibregl-ctrl-geolocate';
  botao.title = 'Mostrar onde estou';
  botao.setAttribute('aria-label', 'Mostrar onde estou');
  const icone = document.createElement('span');
  icone.className = 'maplibregl-ctrl-icon';
  icone.setAttribute('aria-hidden', 'true');
  botao.appendChild(icone);
  let ponto: maplibregl.Marker | null = null;
  const estado = (c?: string) => {
    botao.classList.remove('maplibregl-ctrl-geolocate-waiting', 'maplibregl-ctrl-geolocate-active', 'maplibregl-ctrl-geolocate-active-error');
    if (c) botao.classList.add(`maplibregl-ctrl-geolocate-${c}`);
  };
  const mostrar = (latitude: number, longitude: number) => {
    if (!ponto) {
      const el = document.createElement('div');
      el.className = 'maplibregl-user-location-dot';
      ponto = new maplibregl.Marker({ element: el }).setLngLat([longitude, latitude]).addTo(m);
      m.flyTo({ center: [longitude, latitude], zoom: Math.max(m.getZoom(), 15) });
    } else ponto.setLngLat([longitude, latitude]);
  };
  let busca: AbortController | null = null;
  botao.addEventListener('click', async () => {
    busca?.abort();
    const esta = (busca = new AbortController());
    ponto?.remove();
    ponto = null;
    estado('waiting');
    const r = await obterLocalizacao({ signal: esta.signal, aoMelhorar: (p) => dentroDoMS(p.lat, p.lng) && mostrar(p.lat, p.lng) });
    if (esta.signal.aborted) return;
    if (r.ok && dentroDoMS(r.posicao.lat, r.posicao.lng)) {
      estado('active');
      m.easeTo({ center: [r.posicao.lng, r.posicao.lat] });
      avisar(r.posicao.precisao > 100 ? `Localização aproximada: pode errar até ${textoPrecisao(r.posicao.precisao)}. Ao ar livre, com o GPS ligado, melhora.` : null);
      return;
    }
    estado('active-error');
    avisar(
      r.ok
        ? 'Sua localização veio de fora do Mato Grosso do Sul. No computador ela costuma ser imprecisa (vem da internet, não do GPS).'
        : r.motivo === 'bloqueada'
          ? 'A localização está bloqueada. Toque no cadeado ao lado do endereço do site e libere “Localização”. No computador, confira também se a localização do Windows/Mac está ligada.'
          : r.motivo === 'sem-suporte'
            ? 'Este navegador não libera a localização nesta página (precisa abrir pelo endereço https).'
            : 'Não consegui achar sua localização agora. Tente de novo em alguns segundos.',
    );
  });
  let caixa: HTMLDivElement | null = null;
  return {
    onAdd: () => {
      caixa = document.createElement('div');
      caixa.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      caixa.appendChild(botao);
      return caixa;
    },
    onRemove: () => {
      busca?.abort();
      ponto?.remove();
      caixa?.remove();
    },
  };
}

/** Círculo de `raioM` metros em volta do ponto. */
function circulo([lng, lat]: [number, number], raioM: number): GeoJSON.Feature {
  const dLat = raioM / 111320;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const anel = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)];
  });
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [anel] }, properties: {} };
}

/** Quanto um toque de dedo (~15 px) pode errar neste zoom, em metros. */
const erroDoToque = (zoom: number, lat: number) => Math.round((15 * 78271.5 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom);

/** Nome da rua a até 60 m do ponto, procurado nos dados do mapa que já estão no aparelho. */
function ruaPerto(m: maplibregl.Map, lng: number, lat: number): string | null {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  const ky = 111320;
  let melhor: string | null = null;
  let menor = 60;
  for (const f of m.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation_name' })) {
    const nome = f.properties?.name as string | undefined;
    if (!nome || /^(ciclovia|ciclofaixa|trilha)\b/i.test(nome)) continue; // não serve de endereço
    const linhas = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [];
    for (const l of linhas) {
      for (let i = 1; i < l.length; i++) {
        // distância do ponto (na origem) ao trecho a–b, em metros
        const ax = (l[i - 1][0] - lng) * kx, ay = (l[i - 1][1] - lat) * ky;
        const dx = (l[i][0] - lng) * kx - ax, dy = (l[i][1] - lat) * ky - ay;
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        const dist = Math.hypot(ax + t * dx, ay + t * dy);
        if (dist < menor) {
          menor = dist;
          melhor = nome;
        }
      }
    }
  }
  return melhor;
}

/** Margens para o MS não ficar embaixo da faixa de avisos, das camadas ou do painel. */
function paddingMS() {
  const pc = typeof window !== 'undefined' && window.innerWidth > 860;
  return pc ? { top: 70, bottom: 30, left: 30, right: 100 } : { top: 56, bottom: 36, left: 16, right: 76 };
}

function geojsonPedidos(pedidos: PedidoMapa[], agora: number): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: pedidos.map((p) => ({
      type: 'Feature',
      id: undefined,
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: {
        id: p.id,
        nivel: p.status === 'aberto' ? nivelAlerta(p, agora) : 0,
        cor: corMarcador(p, agora),
        raio: raioMarcador(p, agora),
        pulso: p.status === 'aberto' && nivelAlerta(p, agora) >= 2 ? 1 : 0,
      },
    })),
  };
}

function pontosGeo<T extends { id: string; lat: number; lng: number }>(lista: T[]): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: lista.map((x) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lng, x.lat] }, properties: { id: x.id } })) };
}

/** Monta o balão com textContent: texto do banco NUNCA vira HTML (sem XSS). */
function balao(linhas: (string | null | undefined)[], titulo: string): HTMLElement {
  const div = document.createElement('div');
  div.className = 'balao';
  const h = document.createElement('strong');
  h.textContent = titulo;
  div.appendChild(h);
  for (const l of linhas) {
    if (!l) continue;
    const p = document.createElement('p');
    p.textContent = l;
    div.appendChild(p);
  }
  return div;
}

const dataBR = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export const Mapa = forwardRef<MapaRef, Props>(function Mapa(props, ref) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const pronto = useRef(false);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [camadas, setCamadas] = useState<Camadas>({ ...CAMADAS_PADRAO, ...props.camadasIniciais });
  const [dataSatelite, setDataSatelite] = useState<string | null>(null);
  const [goes, setGoes] = useState(horaGoes());
  const [carregado, setCarregado] = useState(false);

  useImperativeHandle(ref, () => ({
    voarPara: (lng, lat, zoom = 14) => mapa.current?.flyTo({ center: [lng, lat], zoom, speed: 1.6 }),
  }));

  const [avisoLocal, setAvisoLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!avisoLocal) return;
    const t = setTimeout(() => setAvisoLocal(null), 12000);
    return () => clearTimeout(t);
  }, [avisoLocal]);

  // ---------- criação do mapa (1 vez) ----------
  useEffect(() => {
    if (!caixa.current) return;
    const m = new maplibregl.Map({
      container: caixa.current,
      style: ESTILO,
      bounds: REGIAO.enquadramento,
      fitBoundsOptions: { padding: paddingMS() },
      maxBounds: REGIAO.arrasteMaximo,
      minZoom: 4,
      attributionControl: { compact: true },
      maxPitch: 0,
      dragRotate: false,
      fadeDuration: 0,
    });
    mapa.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl(controleOndeEstou(m, setAvisoLocal), 'top-right');

    m.on('load', () => {
      // Créditos do mapa começam RECOLHIDOS (só o "i"): abertos, cobriam o botão de localização no celular.
      m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      const primeiroRotulo = m.getStyle().layers.find((l) => l.type === 'symbol')?.id;

      // Divisas estaduais em destaque (dados OpenStreetMap do próprio mapa base), para o MS aparecer recortado.
      if (m.getSource('openmaptiles')) {
        m.addLayer({
          id: 'divisas', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary',
          filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
          paint: { 'line-color': '#008f8c', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.5, 8, 3, 12, 4] },
          layout: { 'line-join': 'round' },
        }, primeiroRotulo);
      }

      // Satélite (Esri World Imagery): NÃO é ao vivo.
      m.addSource('satelite', {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagem © Esri, Maxar, Earthstar Geographics — NÃO é ao vivo',
      });
      m.addLayer({ id: 'satelite', type: 'raster', source: 'satelite', layout: { visibility: 'none' } }, primeiroRotulo);

      // Nuvens GOES-East (NASA GIBS, gratuito). Infravermelho = nuvem, não radar de chuva.
      const g = horaGoes();
      m.addSource('nuvens', {
        type: 'raster',
        tiles: [
          `https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=GOES-East_ABI_Band13_Clean_Infrared&STYLES=&FORMAT=image/png&TRANSPARENT=true&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}&TIME=${g.iso}`,
        ],
        tileSize: 256,
        maxzoom: 8,
        attribution: 'Nuvens: NASA GIBS / NOAA GOES',
      });
      m.addLayer({ id: 'nuvens', type: 'raster', source: 'nuvens', paint: { 'raster-opacity': 0.55 }, layout: { visibility: 'none' } }, primeiroRotulo);

      // Abrigos, pontos de doação e bloqueios
      m.addSource('abrigos', { type: 'geojson', data: pontosGeo([]) });
      m.addLayer({ id: 'abrigos', type: 'circle', source: 'abrigos', paint: { 'circle-radius': 9, 'circle-color': '#1f9d63', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
      m.addSource('pontos', { type: 'geojson', data: pontosGeo([]) });
      m.addLayer({ id: 'pontos', type: 'circle', source: 'pontos', paint: { 'circle-radius': 8, 'circle-color': '#7048e8', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
      m.addSource('bloqueios', { type: 'geojson', data: pontosGeo([]) });
      m.addLayer({ id: 'bloqueios', type: 'circle', source: 'bloqueios', paint: { 'circle-radius': 9, 'circle-color': '#0b2233', 'circle-stroke-color': '#f5a300', 'circle-stroke-width': 4 } });

      // Rota
      m.addSource('rota', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'rota', type: 'line', source: 'rota', paint: { 'line-color': '#0089b3', 'line-width': 6, 'line-opacity': 0.85 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });

      // Pedidos com cluster. O círculo do grupo assume a cor do PIOR pedido dentro dele.
      m.addSource('pedidos', {
        type: 'geojson',
        data: geojsonPedidos([], Date.now()),
        cluster: true,
        clusterRadius: 48,
        clusterMaxZoom: 14,
        clusterProperties: { nivelMax: ['max', ['get', 'nivel']] },
      });
      m.addLayer({
        id: 'ped-grupo', type: 'circle', source: 'pedidos', filter: ['has', 'point_count'],
        paint: {
          'circle-color': ['match', ['get', 'nivelMax'], 3, '#e03131', 2, '#f76707', 1, '#f5a300', '#0089b3'],
          'circle-radius': ['step', ['get', 'point_count'], 18, 10, 24, 50, 32],
          'circle-stroke-color': '#fff', 'circle-stroke-width': 3,
        },
      });
      m.addLayer({
        id: 'ped-grupo-num', type: 'symbol', source: 'pedidos', filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONTE_TEXTO, 'text-size': 16, 'text-allow-overlap': true },
        paint: { 'text-color': '#fff', 'text-halo-color': '#072a42', 'text-halo-width': 1 },
      });
      m.addLayer({
        id: 'ped-halo', type: 'circle', source: 'pedidos', filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'pulso'], 1]],
        paint: { 'circle-color': ['get', 'cor'], 'circle-radius': ['get', 'raio'], 'circle-opacity': 0, 'circle-pitch-alignment': 'map' },
      });
      m.addLayer({
        id: 'ped-ponto', type: 'circle', source: 'pedidos', filter: ['!', ['has', 'point_count']],
        paint: { 'circle-color': ['get', 'cor'], 'circle-radius': ['get', 'raio'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 },
      });
      m.addLayer({
        id: 'ped-selecionado', type: 'circle', source: 'pedidos', filter: ['==', ['get', 'id'], ''],
        paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': ['+', ['get', 'raio'], 6], 'circle-stroke-color': '#00a9ce', 'circle-stroke-width': 4 },
      });

      // Ponto escolhido pela vítima / destino do voluntário
      // Pedido selecionado: o local real está em algum lugar DENTRO deste círculo de 500 m.
      m.addSource('area-pedido', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'area-pedido', type: 'fill', source: 'area-pedido', paint: { 'fill-color': '#e03131', 'fill-opacity': 0.12, 'fill-outline-color': '#e03131' } }, 'abrigos');
      m.addSource('precisao', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'precisao', type: 'fill', source: 'precisao', paint: { 'fill-color': '#0089b3', 'fill-opacity': 0.18, 'fill-outline-color': '#0089b3' } });
      m.addSource('marcador', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({ id: 'marcador', type: 'circle', source: 'marcador', paint: { 'circle-radius': 12, 'circle-color': '#e03131', 'circle-stroke-color': '#fff', 'circle-stroke-width': 4 } });

      // ---------- cliques ----------
      m.on('click', 'ped-grupo', async (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const z = await (m.getSource('pedidos') as maplibregl.GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: z + 0.5 });
      });
      m.on('click', 'ped-ponto', (e) => {
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (!id) return;
        const cb = propsRef.current.onSelecionar;
        if (cb) return cb(id);
        const p = propsRef.current.pedidos?.find((x) => x.id === id);
        if (!p) return;
        new maplibregl.Popup({ maxWidth: '280px' })
          .setLngLat([p.lng, p.lat])
          .setDOMContent(balao([
            `${p.pessoas} pessoa(s) · ${p.cidade}`,
            `Esperando há ${textoEspera(minutosEsperando(p))}`,
            STATUS_PEDIDO[p.status],
            'Local aproximado (deslocado 200–500 m para proteger a família).',
          ], TIPOS_AJUDA[p.tipo].rotulo))
          .addTo(m);
      });
      const abrirBalao = (camada: 'abrigos' | 'pontos' | 'bloqueios') =>
        m.on('click', camada, (e) => {
          const id = e.features?.[0]?.properties?.id;
          const pr = propsRef.current;
          let el: HTMLElement | null = null;
          if (camada === 'abrigos') {
            const a = pr.abrigos?.find((x) => x.id === id);
            if (a) el = balao([a.endereco, a.cidade, a.capacidade != null ? `Vagas: ${Math.max(0, (a.capacidade ?? 0) - (a.ocupacao ?? 0))} de ${a.capacidade}` : null, a.aceita.length ? `Aceita: ${a.aceita.join(', ')}` : null, a.contato_publico ? `Contato oficial: ${a.contato_publico}` : null, `Atualizado: ${dataBR(a.atualizado_em)}`], a.nome);
          } else if (camada === 'pontos') {
            const p = pr.pontos?.find((x) => x.id === id);
            if (p) el = balao([p.endereco, p.cidade, p.precisa_agora.length ? `PRECISA AGORA: ${p.precisa_agora.join(', ')}` : null, p.aceita.length ? `Recebe: ${p.aceita.join(', ')}` : null, p.horario, `Atualizado: ${dataBR(p.atualizado_em)}`], p.nome);
          } else {
            const b = pr.bloqueios?.find((x) => x.id === id);
            if (b) el = balao([b.trecho, b.tipo.replace('_', ' '), `Fonte oficial · ${dataBR(b.atualizado_em)}`], `Bloqueio · ${b.rodovia}`);
          }
          if (el) new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(e.lngLat).setDOMContent(el).addTo(m);
        });
      abrirBalao('abrigos');
      abrirBalao('pontos');
      abrirBalao('bloqueios');
      for (const c of ['ped-grupo', 'ped-ponto', 'abrigos', 'pontos', 'bloqueios']) {
        m.on('mouseenter', c, () => (m.getCanvas().style.cursor = 'pointer'));
        m.on('mouseleave', c, () => (m.getCanvas().style.cursor = ''));
      }
      m.on('click', (e) => {
        const cb = propsRef.current.onClicarMapa;
        if (cb) cb([e.lngLat.lng, e.lngLat.lat], erroDoToque(m.getZoom(), e.lngLat.lat));
      });

      pronto.current = true;
      setCarregado(true);
    });

    return () => {
      pronto.current = false;
      m.remove();
      mapa.current = null;
    };
  }, []);

  // ---------- dados ----------
  const { pedidos, abrigos, pontos, bloqueios, rota, destino, marcador, selecionado, precisaoM } = props;

  useEffect(() => {
    if (!carregado) return;
    const m = mapa.current!;
    const desenhar = () => (m.getSource('pedidos') as maplibregl.GeoJSONSource)?.setData(geojsonPedidos(pedidos ?? [], Date.now()));
    desenhar();
    // O tempo passa mesmo sem dado novo: o alerta cresce sozinho.
    const t = setInterval(desenhar, 30000);
    return () => clearInterval(t);
  }, [carregado, pedidos]);

  useEffect(() => {
    if (!carregado) return;
    const m = mapa.current!;
    (m.getSource('abrigos') as maplibregl.GeoJSONSource).setData(pontosGeo(abrigos ?? []));
    (m.getSource('pontos') as maplibregl.GeoJSONSource).setData(pontosGeo(pontos ?? []));
    (m.getSource('bloqueios') as maplibregl.GeoJSONSource).setData(pontosGeo(bloqueios ?? []));
  }, [carregado, abrigos, pontos, bloqueios]);

  useEffect(() => {
    if (!carregado) return;
    const m = mapa.current!;
    (m.getSource('rota') as maplibregl.GeoJSONSource).setData(rota ? { type: 'Feature', geometry: rota, properties: {} } : { type: 'FeatureCollection', features: [] });
    if (rota && rota.coordinates.length > 1) {
      const b = rota.coordinates.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(rota.coordinates[0], rota.coordinates[0]));
      m.fitBounds(b, { padding: 60, maxZoom: 15 });
    }
  }, [carregado, rota]);

  // Números (e não o array) nas dependências: quem usa o mapa recria o array a cada segundo.
  const [pLng, pLat] = marcador ?? destino ?? [null, null];
  useEffect(() => {
    if (!carregado) return;
    const m = mapa.current!;
    const fonte = (id: string) => m.getSource(id) as maplibregl.GeoJSONSource;
    const nada: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
    if (pLng == null || pLat == null) {
      fonte('marcador').setData(nada);
      fonte('precisao').setData(nada);
      return;
    }
    fonte('marcador').setData({ type: 'Feature', geometry: { type: 'Point', coordinates: [pLng, pLat] }, properties: {} });
    fonte('precisao').setData(precisaoM ? circulo([pLng, pLat], precisaoM) : nada);
  }, [carregado, pLng, pLat, precisaoM]);

  // Leva o mapa até o ponto: com o estado inteiro na tela não dá para conferir nem marcar direito.
  useEffect(() => {
    if (!carregado || pLng == null || pLat == null) return;
    const m = mapa.current!;
    if (m.getZoom() < 15 || !m.getBounds().contains([pLng, pLat])) m.easeTo({ center: [pLng, pLat], zoom: Math.max(m.getZoom(), 16), duration: 700 });
    if (!propsRef.current.onRua || !m.getSource('openmaptiles')) return;
    // "idle" = mapa parado e com as ruas desta área já baixadas.
    const achar = () => propsRef.current.onRua?.(ruaPerto(m, pLng, pLat));
    m.once('idle', achar);
    m.triggerRepaint();
    return () => {
      m.off('idle', achar);
    };
  }, [carregado, pLng, pLat]);

  useEffect(() => {
    if (!carregado) return;
    mapa.current!.setFilter('ped-selecionado', ['==', ['get', 'id'], selecionado ?? '']);
  }, [carregado, selecionado]);

  const alvo = selecionado ? pedidos?.find((p) => p.id === selecionado) : undefined;
  useEffect(() => {
    if (!carregado) return;
    (mapa.current!.getSource('area-pedido') as maplibregl.GeoJSONSource).setData(
      alvo ? circulo([alvo.lng, alvo.lat], 500) : { type: 'FeatureCollection', features: [] },
    );
  }, [carregado, alvo?.lng, alvo?.lat]);

  // ---------- camadas ligáveis ----------
  useEffect(() => {
    if (!carregado) return;
    const m = mapa.current!;
    const vis = (id: string, on: boolean) => m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    ['ped-grupo', 'ped-grupo-num', 'ped-halo', 'ped-ponto', 'ped-selecionado'].forEach((id) => vis(id, camadas.pedidos));
    vis('abrigos', camadas.abrigos);
    vis('pontos', camadas.pontos);
    vis('bloqueios', camadas.bloqueios);
    vis('satelite', camadas.satelite);
    vis('nuvens', camadas.nuvens);
    if (camadas.nuvens) setGoes(horaGoes());
  }, [carregado, camadas]);

  // Data aproximada da imagem de satélite (serviço de metadados da Esri; se falhar, dizemos que não sabemos).
  useEffect(() => {
    if (!carregado || !camadas.satelite) return;
    const m = mapa.current!;
    let cancelado = false;
    const consultar = async () => {
      const c = m.getCenter();
      const d = 0.01;
      const url = `https://metadata.maptiles.arcgis.com/arcgis/rest/services/World_Imagery_Metadata/MapServer/identify?f=json&geometry=${c.lng},${c.lat}&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=0&mapExtent=${c.lng - d},${c.lat - d},${c.lng + d},${c.lat + d}&imageDisplay=100,100,96&returnGeometry=false`;
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
        const j = await r.json();
        const at = j?.results?.find((x: { attributes?: Record<string, unknown> }) => x.attributes?.SRC_DATE2 || x.attributes?.SRC_DATE)?.attributes;
        const bruto = String(at?.SRC_DATE2 ?? at?.SRC_DATE ?? '');
        let texto: string | null = null;
        if (/^\d{8}$/.test(bruto)) texto = `${bruto.slice(6, 8)}/${bruto.slice(4, 6)}/${bruto.slice(0, 4)}`;
        else if (/^\d{10,13}$/.test(bruto)) texto = new Date(Number(bruto)).toLocaleDateString('pt-BR');
        if (!cancelado) setDataSatelite(texto);
      } catch {
        if (!cancelado) setDataSatelite(null);
      }
    };
    consultar();
    m.on('moveend', consultar);
    return () => {
      cancelado = true;
      m.off('moveend', consultar);
    };
  }, [carregado, camadas.satelite]);

  // ---------- pulso ----------
  // Vermelho pulsa a cada 1 s, laranja a cada 2 s, amarelo não pulsa.
  // Pausa com a aba em segundo plano (bateria) e fica parado com "reduzir movimento".
  useEffect(() => {
    if (!carregado) return;
    const m = mapa.current!;
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduzir) {
      m.setPaintProperty('ped-halo', 'circle-radius', ['*', ['get', 'raio'], 1.8]);
      m.setPaintProperty('ped-halo', 'circle-opacity', ['match', ['get', 'nivel'], 3, 0.35, 2, 0.2, 0]);
      return;
    }
    let quadro = 0;
    let ultimo = 0;
    const passo = (t: number) => {
      quadro = requestAnimationFrame(passo);
      if (document.hidden || t - ultimo < 66) return; // ~15 quadros/s bastam
      ultimo = t;
      const f3 = (t % 1000) / 1000;
      const f2 = (t % 2000) / 2000;
      m.setPaintProperty('ped-halo', 'circle-radius', ['*', ['get', 'raio'], ['match', ['get', 'nivel'], 3, 1 + f3 * 1.4, 2, 1 + f2 * 1.0, 1]]);
      m.setPaintProperty('ped-halo', 'circle-opacity', ['match', ['get', 'nivel'], 3, 0.6 * (1 - f3), 2, 0.45 * (1 - f2), 0]);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [carregado]);

  const alternar = (k: keyof Camadas) =>
    setCamadas((c) => (k === 'abrigos' ? { ...c, abrigos: !c.abrigos, pontos: !c.abrigos } : { ...c, [k]: !c[k] }));
  const verMS = () => mapa.current?.fitBounds(REGIAO.enquadramento, { padding: paddingMS(), duration: 900 });
  const BOTOES: { k: keyof Camadas; rotulo: string; icone: NomeIcone }[] = [
    { k: 'pedidos', rotulo: 'Pedidos', icone: 'pino' },
    { k: 'abrigos', rotulo: 'Abrigos', icone: 'casa' },
    { k: 'bloqueios', rotulo: 'Estradas', icone: 'estrada' },
    { k: 'satelite', rotulo: 'Satélite', icone: 'satelite' },
    { k: 'nuvens', rotulo: 'Nuvens', icone: 'nuvem' },
  ];

  return (
    <div className={`mapa-caixa ${props.className ?? ''}`}>
      <div ref={caixa} className="mapa" role="region" aria-label="Mapa" />
      {props.mostrarControleCamadas !== false && (
        <div className="camadas" role="group" aria-label="Camadas do mapa">
          {BOTOES.map((b) => (
            <button key={b.k} type="button" className="camada" aria-pressed={camadas[b.k]} onClick={() => alternar(b.k)}>
              <Icone nome={b.icone} tamanho={20} traco={2.1} />
              {b.rotulo}
            </button>
          ))}
          <button type="button" className="camada" onClick={verMS} title="Voltar a ver o Mato Grosso do Sul inteiro">
            <Icone nome="mapa" tamanho={20} traco={2.1} />
            Ver MS
          </button>
        </div>
      )}
      {avisoLocal && (
        <div className="aviso-mapa aviso-local" role="status">
          <span>{avisoLocal}</span>
          <button type="button" className="aviso-fechar" aria-label="Fechar aviso" onClick={() => setAvisoLocal(null)}>
            <Icone nome="x" tamanho={16} />
          </button>
        </div>
      )}
      {camadas.satelite && (
        <div className="aviso-mapa" role="status">
          <strong>Imagem de satélite NÃO é ao vivo.</strong>{' '}
          {dataSatelite ? `Data aproximada desta área: ${dataSatelite} (Esri, não confirmada).` : 'Data desta área não confirmada — costuma ter meses ou anos.'} Não mostra a enchente de hoje.
        </div>
      )}
      {camadas.nuvens && (
        <div className="aviso-mapa aviso-mapa-2" role="status">
          Nuvens GOES-East (infravermelho) de ~{goes.rotulo}. Mostra nuvem, não chuva medida.
        </div>
      )}
    </div>
  );
});
