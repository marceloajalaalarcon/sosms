// POST /api/pedidos — a vítima pede ajuda (sem conta, sem senha).
// Ordem das barreiras: origem → tamanho → Zod → Turnstile → limite por IP →
// limite por telefone → foto (tipo real, re-codificada sem EXIF, cifrada) → banco.
import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import sharp from 'sharp';
import { esquemaPedido, tipoRealDaImagem, FOTO_MAX_BYTES } from '@/lib/shared/validacao';
import { conferirTurnstile } from '@/lib/server/turnstile';
import { chaveAtual, cifrarFoto, hashToken, hmac } from '@/lib/server/cripto';
import { supabaseAdmin } from '@/lib/server/supabase';
import { dentroDoLimite, erro, erroInterno, ipDoCliente, origemValida, respostaDoBanco, logErro } from '@/lib/server/http';

export const runtime = 'nodejs';
export const maxDuration = 20;

const BUCKET = 'fotos-pedidos';

export async function POST(req: NextRequest) {
  if (!origemValida(req)) return erro(403, 'Origem não permitida');
  const tamanho = Number(req.headers.get('content-length') ?? 0);
  if (tamanho > FOTO_MAX_BYTES + 64 * 1024) return erro(413, 'Envio grande demais');

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return erro(400, 'Envio inválido');
  }

  let bruto: unknown;
  try {
    bruto = JSON.parse(String(form.get('dados') ?? ''));
  } catch {
    return erro(400, 'Envio inválido');
  }
  const v = esquemaPedido.safeParse(bruto);
  if (!v.success) {
    return erro(400, 'Confira os dados', { campos: v.error.issues.map((i) => i.path.join('.')) });
  }
  const d = v.data;
  const ip = ipDoCliente(req);

  if (!(await conferirTurnstile(d.turnstile, ip))) return erro(403, 'Verificação anti-robô falhou. Tente de novo.');

  // Limites: 5 pedidos por IP por hora (abrigo/escola com wi-fi compartilhado tem folga)
  // e 3 por telefone por 24 h.
  if (!(await dentroDoLimite('pedido-ip', 'ip', ip, 5, 3600))) return erro(429, 'Muitos pedidos deste aparelho. Aguarde um pouco ou ligue 193.');
  if (!(await dentroDoLimite('pedido-tel', 'tel', d.telefone, 3, 86400))) return erro(429, 'Este telefone já fez muitos pedidos hoje. Veja "Meu pedido".');

  const sb = supabaseAdmin();
  const telefoneHash = hmac('tel', d.telefone);
  const { data: ativos } = await sb.rpc('pedidos_ativos_do_telefone', { p_telefone_hash: telefoneHash });
  if (typeof ativos === 'number' && ativos >= 2) {
    return erro(409, 'Já existem pedidos abertos com este telefone. Abra "Meu pedido" para renovar ou cancelar.');
  }

  // ---------- Foto opcional ----------
  let fotoId: string | null = null;
  const foto = form.get('foto');
  if (foto instanceof File && foto.size > 0) {
    if (foto.size > FOTO_MAX_BYTES) return erro(413, 'Foto grande demais');
    const bytes = new Uint8Array(await foto.arrayBuffer());
    if (!tipoRealDaImagem(bytes)) return erro(415, 'O arquivo não é uma foto');
    let limpa: Buffer;
    try {
      // Re-codificar do zero descarta EXIF, GPS e qualquer carga escondida no arquivo.
      limpa = await sharp(bytes, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer();
    } catch {
      return erro(415, 'Não consegui ler a foto');
    }
    fotoId = randomUUID(); // nome aleatório: nunca nome/telefone da vítima
    const { error } = await sb.storage.from(BUCKET).upload(`${fotoId}.bin`, cifrarFoto(limpa), {
      contentType: 'application/octet-stream',
      upsert: false,
    });
    if (error) {
      logErro('foto-upload', error);
      fotoId = null; // pedido de socorro vale mais que a foto: segue sem ela
    }
  }

  const { chave, versao } = chaveAtual();
  const { data, error } = await sb.rpc('criar_pedido', {
    p_id_cliente: d.idCliente,
    p_token_hash: hashToken(d.token),
    p_tipo: d.tipo,
    p_urgencia: d.urgente ? 'alta' : 'normal',
    p_pessoas: d.pessoas,
    p_tem_vulneravel: d.vulneraveis.length > 0,
    p_vulneraveis: d.vulneraveis.join(', '),
    p_cidade: d.cidade,
    p_lat: d.lat,
    p_lng: d.lng,
    p_endereco: d.endereco,
    p_nome: d.nome,
    p_telefone: d.telefone,
    p_telefone_hash: telefoneHash,
    p_descricao: d.descricao,
    p_foto_id: fotoId,
    p_chave: chave,
    p_chave_versao: versao,
  });

  if (error) {
    if (fotoId) await sb.storage.from(BUCKET).remove([`${fotoId}.bin`]);
    if (error.code === '23505') return erro(409, 'Pedido duplicado');
    return respostaDoBanco('criar-pedido', error);
  }
  const linha = Array.isArray(data) ? data[0] : data;
  if (!linha?.id) return erroInterno('criar-pedido', 'sem retorno');

  return NextResponse.json(
    { ok: true, id: linha.id, codigo: linha.codigo ?? null, jaExistia: !!linha.ja_existia },
    { status: linha.ja_existia ? 200 : 201 },
  );
}
