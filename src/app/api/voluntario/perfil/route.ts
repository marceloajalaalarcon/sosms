// POST /api/voluntario/perfil — nome, cidade e telefone (telefone vai CIFRADO).
// Trocar o telefone tira a verificação: o moderador precisa ligar de novo.
import { NextResponse, type NextRequest } from 'next/server';
import { esquemaPerfil } from '@/lib/shared/validacao';
import { exigirVoluntario } from '@/lib/server/guardas';
import { supabaseAdmin } from '@/lib/server/supabase';
import { chaveAtual, hmac } from '@/lib/server/cripto';
import { dentroDoLimite, erro, origemValida, respostaDoBanco } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const v = esquemaPerfil.safeParse(await req.json().catch(() => null));
  if (!v.success) return erro(400, 'Confira nome, cidade e telefone');
  const r = await exigirVoluntario();
  if (!r.ok) return r.resposta;
  if (!(await dentroDoLimite('perfil-vol', 'vol', r.s.usuario.id, 10, 3600))) return erro(429, 'Aguarde um pouco');

  // nome/cidade: cliente do usuário (RLS + permissão só nessas 2 colunas)
  const { error: e1 } = await r.s.sb.from('voluntarios').update({ nome: v.data.nome, cidade: v.data.cidade }).eq('id', r.s.usuario.id);
  if (e1) return respostaDoBanco('perfil', e1);

  const { chave, versao } = chaveAtual();
  const { error: e2 } = await supabaseAdmin().rpc('definir_telefone_voluntario', {
    p_voluntario: r.s.usuario.id,
    p_telefone: v.data.telefone,
    p_hash: hmac('tel', v.data.telefone),
    p_chave: chave,
    p_chave_versao: versao,
  });
  if (e2) return respostaDoBanco('perfil-tel', e2);
  return NextResponse.json({ ok: true });
}
