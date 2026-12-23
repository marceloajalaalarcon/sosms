// GET /api/voluntario/fila — pedidos ativos (dado BORRADO) + meus atendimentos.
import { NextResponse } from 'next/server';
import { exigirVoluntario } from '@/lib/server/guardas';
import { erroInterno } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET() {
  const r = await exigirVoluntario();
  if (!r.ok) return r.resposta;
  const sb = r.s.sb; // cliente do USUÁRIO: a RLS decide o que volta
  const [pedidos, meus] = await Promise.all([
    sb.from('pedidos_mapa')
      .select('id, tipo, urgencia, pessoas, tem_vulneravel, cidade, lat, lng, status, aguardando_desde, expira_em, denunciado')
      .in('status', ['aberto', 'em_atendimento', 'aguardando_confirmacao'])
      .limit(5000),
    sb.from('aceites').select('pedido_id, aceito_em, prazo_ate').eq('voluntario_id', r.s.usuario.id).is('encerrado_em', null),
  ]);
  if (pedidos.error || meus.error) return erroInterno('fila', pedidos.error ?? meus.error);
  return NextResponse.json({ ok: true, pedidos: pedidos.data, meus: meus.data, geradoEm: new Date().toISOString() });
}
