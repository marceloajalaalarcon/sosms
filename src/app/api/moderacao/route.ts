// /api/moderacao — só moderador/admin COM 2º fator. Cada ação fica no log_auditoria
// (pelas funções SQL e pelos gatilhos de auditoria). Não existe "exportar lista de vítimas".
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { esquemaNoticia, uuid } from '@/lib/shared/validacao';
import { exigirModerador } from '@/lib/server/guardas';
import { supabaseAdmin } from '@/lib/server/supabase';
import { todasAsChaves } from '@/lib/server/cripto';
import { erro, erroInterno, origemValida, respostaDoBanco } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET() {
  const r = await exigirModerador();
  if (!r.ok) return r.resposta;
  const sb = r.s.sb; // cliente do usuário: a RLS (com aal2) decide
  const agora = new Date().toISOString();
  const [vols, den, not, bloq, abr, pon] = await Promise.all([
    sb.from('voluntarios').select('id, nome, cidade, papel, verificado, criado_em').order('criado_em', { ascending: false }).limit(200),
    sb.from('denuncias').select('id, pedido_id, motivo, criada_em').is('resolvida_em', null).order('criada_em').limit(200),
    sb.from('noticias').select('id, titulo, cidade, fonte_nome, publicada_em, expira_em').order('publicada_em', { ascending: false }).limit(50),
    sb.from('bloqueios_via').select('id, rodovia, trecho, tipo, cidade, expira_em').gt('expira_em', agora).order('atualizado_em', { ascending: false }).limit(200),
    sb.from('abrigos').select('id, nome, cidade, endereco').eq('ativo', true).order('atualizado_em', { ascending: false }).limit(500),
    sb.from('pontos_doacao').select('id, nome, cidade, endereco').eq('ativo', true).order('atualizado_em', { ascending: false }).limit(500),
  ]);
  const falha = vols.error ?? den.error ?? not.error ?? bloq.error ?? abr.error ?? pon.error;
  if (falha) return erroInterno('moderacao-get', falha);
  return NextResponse.json({ ok: true, papel: r.s.perfil.papel, eu: r.s.usuario.id, voluntarios: vols.data, denuncias: den.data, noticias: not.data, bloqueios: bloq.data, abrigos: abr.data, pontos: pon.data });
}

const CAMPOS: Record<string, string> = {
  titulo: 'título (mínimo 10 letras)', cidade: 'cidade', fonte: 'tipo de fonte', fonte_nome: 'nome da fonte',
  fonte_link: 'link da fonte (precisa começar com https://)', horas_validade: 'validade em horas (1 a 168)',
  rodovia: 'rodovia', trecho: 'trecho', tipo: 'tipo', lat: 'ponto no mapa (dentro do MS)', lng: 'ponto no mapa (dentro do MS)',
  nome: 'nome (mínimo 3 letras)', endereco: 'endereço', capacidade: 'capacidade', aceita: 'o que aceita',
};
function campoInvalido(issue?: { path: PropertyKey[] }) {
  const campo = issue?.path.filter((p) => typeof p === 'string' && p !== 'noticia').pop() as string | undefined;
  return campo && CAMPOS[campo] ? `Confira o campo: ${CAMPOS[campo]}.` : 'Dados inválidos. Confira o formulário.';
}

const coord = { lat: z.number().min(-27).max(-15), lng: z.number().min(-61).max(-48) };
const texto = (min: number, max: number) => z.string().trim().min(min).max(max);

const esquema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('verificar'), voluntario: uuid, verificado: z.boolean() }),
  z.object({ acao: z.literal('papel'), voluntario: uuid, papel: z.enum(['voluntario', 'moderador', 'admin']) }),
  z.object({ acao: z.literal('telefone'), voluntario: uuid }),
  z.object({ acao: z.literal('moderar'), pedido: uuid, decisao: z.enum(['mantido', 'removido']) }),
  z.object({ acao: z.literal('noticia'), noticia: esquemaNoticia }),
  z.object({ acao: z.literal('remover_noticia'), id: uuid }),
  z.object({ acao: z.literal('remover_bloqueio'), id: uuid }),
  z.object({ acao: z.literal('remover_local'), id: uuid, tabela: z.enum(['abrigos', 'pontos_doacao']) }),
  z.object({
    acao: z.literal('bloqueio'),
    rodovia: texto(2, 30), trecho: texto(2, 160), cidade: texto(0, 80),
    tipo: z.enum(['bloqueio_total', 'meia_pista', 'alagamento', 'ponte_caida', 'desvio']),
    fonte: esquemaNoticia.shape.fonte, fonte_link: esquemaNoticia.shape.fonte_link,
    horas_validade: z.number().int().min(1).max(168), ...coord,
  }),
  z.object({
    acao: z.literal('abrigo'), tabela: z.enum(['abrigos', 'pontos_doacao']),
    nome: texto(3, 120), cidade: texto(2, 80), endereco: texto(3, 200), fonte: texto(0, 120),
    capacidade: z.number().int().min(0).max(100000).nullable().optional(),
    aceita: z.array(texto(1, 40)).max(20).default([]), ...coord,
  }),
]);

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const v = esquema.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, campoInvalido(v.error.issues[0]));
  const d = v.data;
  const r = await exigirModerador(d.acao === 'papel');
  if (!r.ok) return r.resposta;
  const sb = r.s.sb;
  const uid = r.s.usuario.id;
  // Regra do banco (ninguém verifica nem promove a si mesmo), dita com clareza antes de chegar lá.
  if ((d.acao === 'verificar' || d.acao === 'papel') && d.voluntario === uid) {
    return erro(409, d.acao === 'papel' ? 'Ninguém muda o próprio papel. Peça a outro admin.' : 'Ninguém verifica a si mesmo. Peça a outro moderador.');
  }

  switch (d.acao) {
    case 'verificar': {
      const { error } = await sb.rpc('verificar_voluntario', { p_voluntario: d.voluntario, p_verificado: d.verificado });
      return error ? respostaDoBanco('verificar', error) : NextResponse.json({ ok: true });
    }
    case 'papel': {
      const { error } = await sb.rpc('definir_papel', { p_voluntario: d.voluntario, p_papel: d.papel });
      return error ? respostaDoBanco('papel', error) : NextResponse.json({ ok: true });
    }
    case 'telefone': {
      // Para LIGAR e verificar o voluntário. Decifrado no SQL, com registro em log.
      const { data, error } = await supabaseAdmin().rpc('ler_telefone_voluntario', { p_moderador: uid, p_voluntario: d.voluntario, p_chaves: todasAsChaves() });
      return error ? respostaDoBanco('tel-vol', error) : NextResponse.json({ ok: true, telefone: data }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    case 'moderar': {
      const { error } = await sb.rpc('moderar_pedido', { p_pedido: d.pedido, p_decisao: d.decisao });
      return error ? respostaDoBanco('moderar', error) : NextResponse.json({ ok: true });
    }
    case 'noticia': {
      const n = d.noticia;
      const agora = new Date();
      const { error } = await sb.from('noticias').insert({
        titulo: n.titulo, cidade: n.cidade, fonte: n.fonte, fonte_nome: n.fonte_nome, fonte_link: n.fonte_link,
        publicada_em: agora.toISOString(), expira_em: new Date(agora.getTime() + n.horas_validade * 3600_000).toISOString(),
        publicada_por: uid,
      });
      return error ? respostaDoBanco('noticia', error) : NextResponse.json({ ok: true });
    }
    case 'remover_noticia': {
      const { error } = await sb.from('noticias').delete().eq('id', d.id);
      return error ? respostaDoBanco('noticia-del', error) : NextResponse.json({ ok: true });
    }
    case 'remover_bloqueio': {
      const { error, count } = await sb.from('bloqueios_via').delete({ count: 'exact' }).eq('id', d.id);
      if (error) return respostaDoBanco('bloqueio-del', error);
      return count ? NextResponse.json({ ok: true }) : erro(404, 'Esse bloqueio já não existe');
    }
    case 'remover_local': {
      // Tira do ar sem apagar a linha: um abrigo removido por engano pode ser recuperado no banco.
      const { error, count } = await sb.from(d.tabela).update({ ativo: false }, { count: 'exact' }).eq('id', d.id);
      if (error) return respostaDoBanco('local-del', error);
      return count ? NextResponse.json({ ok: true }) : erro(404, 'Esse local já não existe');
    }
    case 'bloqueio': {
      const { horas_validade, acao: _a, ...resto } = d;
      const { error } = await sb.from('bloqueios_via').insert({
        ...resto, publicado_por: uid, expira_em: new Date(Date.now() + horas_validade * 3600_000).toISOString(),
      });
      return error ? respostaDoBanco('bloqueio', error) : NextResponse.json({ ok: true });
    }
    case 'abrigo': {
      const { tabela, acao: _a, capacidade, ...resto } = d;
      const linha = tabela === 'abrigos' ? { ...resto, capacidade: capacidade ?? null } : resto;
      const { error } = await sb.from(tabela).insert(linha);
      return error ? respostaDoBanco('abrigo', error) : NextResponse.json({ ok: true });
    }
  }
}
