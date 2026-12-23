// POST /api/voluntario/rota — rota de carro (OpenRouteService; se a cota acabar, OSRM;
// se os dois falharem, o app mostra só os botões para abrir no app de mapas do celular).
// Também devolve os bloqueios oficiais a até 300 m do caminho.
//
// ATENÇÃO (exibido ao voluntário): nenhuma das duas rotas sabe onde está alagado.
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { exigirVoluntario } from '@/lib/server/guardas';
import { envServidor } from '@/lib/server/env';
import { buscarPermitido } from '@/lib/server/rede';
import { supabaseAdmin } from '@/lib/server/supabase';
import { dentroDoLimite, erro, logErro, origemValida } from '@/lib/server/http';

export const runtime = 'nodejs';

const ponto = z.tuple([z.number().min(-61).max(-48), z.number().min(-27).max(-15)]); // [lng, lat]
const esquema = z.object({ origem: ponto, destino: ponto });

type Linha = { type: 'LineString'; coordinates: [number, number][] };
type Rota = { geometria: Linha; distanciaM: number; duracaoS: number; fonte: 'openrouteservice' | 'osrm' };

async function viaORS(o: [number, number], d: [number, number], chave: string): Promise<Rota | null> {
  const r = await buscarPermitido('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
    method: 'POST',
    headers: { Authorization: chave, 'Content-Type': 'application/json' },
    // -1 = procura a rua mais próxima sem limite (padrão é 350 m: chácara e beira de rio ficavam sem rota)
    body: JSON.stringify({ coordinates: [o, d], radiuses: [-1, -1] }),
    timeoutMs: 7000,
  });
  if (!r.ok) {
    if (r.status === 429 || r.status === 403) logErro('ors', `cota/permissão ${r.status}`);
    return null;
  }
  const j = await r.json();
  const f = j?.features?.[0];
  if (!f) return null;
  return { geometria: f.geometry, distanciaM: f.properties.summary.distance, duracaoS: f.properties.summary.duration, fonte: 'openrouteservice' };
}

async function viaOSRM(o: [number, number], d: [number, number]): Promise<Rota | null> {
  const url = `https://router.project-osrm.org/route/v1/driving/${o[0]},${o[1]};${d[0]},${d[1]}?overview=full&geometries=geojson`;
  const r = await buscarPermitido(url, { timeoutMs: 7000 });
  if (!r.ok) return null;
  const j = await r.json();
  const rt = j?.routes?.[0];
  if (!rt) return null;
  return { geometria: rt.geometry, distanciaM: rt.distance, duracaoS: rt.duration, fonte: 'osrm' };
}

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const v = esquema.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Pontos inválidos');
  const r = await exigirVoluntario({ verificado: true });
  if (!r.ok) return r.resposta;
  // Protege a cota gratuita: 30 rotas por voluntário por hora.
  if (!(await dentroDoLimite('rota-vol', 'vol', r.s.usuario.id, 30, 3600))) return erro(429, 'Muitas rotas. Use o app de mapas.');

  const { origem, destino } = v.data;
  let rota: Rota | null = null;
  const chave = envServidor().ORS_API_KEY;
  try {
    if (chave) rota = await viaORS(origem, destino, chave);
  } catch (e) {
    logErro('ors', e);
  }
  if (!rota) {
    try {
      rota = await viaOSRM(origem, destino);
    } catch (e) {
      logErro('osrm', e);
    }
  }
  if (!rota) return NextResponse.json({ ok: true, rota: null, bloqueios: [], aviso: 'Rota indisponível agora. Use o app de mapas do celular.' });

  const { data: bloqueios, error } = await supabaseAdmin().rpc('bloqueios_na_rota', { p_rota_geojson: JSON.stringify(rota.geometria) });
  if (error) logErro('bloqueios-rota', error);
  return NextResponse.json({ ok: true, rota, bloqueios: bloqueios ?? [] });
}
