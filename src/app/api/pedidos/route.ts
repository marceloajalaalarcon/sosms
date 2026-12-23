// POST /api/pedidos — a vítima pede ajuda (sem conta, sem senha).
// Ordem das barreiras: origem → tamanho → Zod → Turnstile → limite por IP →
// limite por telefone → foto (tipo real, re-codificada sem EXIF, cifrada) → banco.
import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { esquemaPedido, tipoRealDaImagem, FOTO_MAX_BYTES } from '@/lib/shared/validacao';
import { conferirTurnstile } from '@/lib/server/turnstile';
import { chaveAtual, cifrarFoto, hashToken, hmac } from '@/lib/server/cripto';
import { supabaseAdmin } from '@/lib/server/supabase';
import { dentroDoLimite, erro, erroInterno, ipDoCliente, origemValida, respostaDoBanco, logErro } from '@/lib/server/http';

export const runtime = 'nodejs';
export const maxDuration = 20;

const BUCKET = 'fotos-pedidos';

/** O site chama ao abrir "Conferir e enviar", só para o servidor já estar acordado no envio. */
export function GET() {
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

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
  const sb = supabaseAdmin();
  const telefoneHash = hmac('tel', d.telefone);

  // Em PARALELO o que não depende um do outro (antes era tudo em fila: cada passo
  // esperava o anterior). Nada aqui grava no banco: limites só contam depois do anti-robô.
  const foto = form.get('foto');
  const [humano, repetido, ativos, fotoPronta] = await Promise.all([
    conferirTurnstile(d.turnstile, ip),
    // Reenvio de pedido que JÁ foi gravado (a resposta se perdeu na rede): não conta nos limites.
    sb.from('pedidos_ajuda').select('id').eq('id_cliente', d.idCliente).eq('token_gestao_hash', hashToken(d.token)).limit(1).then((r) => !!r.data?.length),
    sb.rpc('pedidos_ativos_do_telefone', { p_telefone_hash: telefoneHash }).then((r) => r.data),
    foto instanceof File && foto.size > 0 ? prepararFoto(foto) : Promise.resolve(null),
  ]);
  if (!humano) return erro(403, 'Verificação anti-robô falhou. Tente de novo.');

  if (!repetido && typeof ativos === 'number' && ativos >= 2) {
    return erro(409, 'Já existem pedidos abertos com este telefone. Abra "Meu pedido" para renovar ou cancelar.');
  }
  // Limites: 5 pedidos por IP por hora (abrigo/escola com wi-fi compartilhado tem folga)
  // e 3 por telefone por 24 h.
  const [ipOk, telOk] = repetido ? [true, true] : await Promise.all([
    dentroDoLimite('pedido-ip', 'ip', ip, 5, 3600),
    dentroDoLimite('pedido-tel', 'tel', d.telefone, 3, 86400),
  ]);
  if (!ipOk) return erro(429, 'Muitos pedidos deste aparelho. Aguarde um pouco ou ligue 193.');
  if (!telOk) return erro(429, 'Este telefone já fez muitos pedidos hoje. Veja "Meu pedido".');

  if (fotoPronta && 'erro' in fotoPronta) return fotoPronta.erro;

  // ---------- Foto opcional: sobe ao mesmo tempo em que o pedido é gravado ----------
  const fotoId: string | null = fotoPronta && !repetido ? randomUUID() : null; // nome aleatório: nunca nome/telefone da vítima
  const envioFoto = fotoPronta && fotoId
    ? sb.storage.from(BUCKET).upload(`${fotoId}.bin`, cifrarFoto(fotoPronta.limpa), { contentType: 'application/octet-stream', upsert: false })
    : null;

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

  const subida = envioFoto ? await envioFoto : null;
  if (error) {
    if (fotoId && !subida?.error) await sb.storage.from(BUCKET).remove([`${fotoId}.bin`]);
    if (error.code === '23505') return erro(409, 'Pedido duplicado');
    return respostaDoBanco('criar-pedido', error);
  }
  const linha = Array.isArray(data) ? data[0] : data;
  if (!linha?.id) return erroInterno('criar-pedido', 'sem retorno');

  if (fotoId) {
    if (linha.ja_existia) {
      // Reenvio da fila: o pedido (e a foto dele) já existia; esta cópia sobraria no Storage.
      if (!subida?.error) await sb.storage.from(BUCKET).remove([`${fotoId}.bin`]);
    } else if (subida?.error) {
      // Pedido de socorro vale mais que a foto: segue sem ela.
      logErro('foto-upload', subida.error);
      const { error: e } = await sb.from('pedidos_ajuda').update({ foto_id: null }).eq('id', linha.id);
      if (e) logErro('foto-desvincular', e);
    }
  }

  return NextResponse.json(
    { ok: true, id: linha.id, codigo: linha.codigo ?? null, jaExistia: !!linha.ja_existia },
    { status: linha.ja_existia ? 200 : 201 },
  );
}

/** Confere o tipo REAL e re-codifica do zero (descarta EXIF, GPS e carga escondida). */
async function prepararFoto(foto: File): Promise<{ limpa: Buffer } | { erro: Response }> {
  if (foto.size > FOTO_MAX_BYTES) return { erro: erro(413, 'Foto grande demais') };
  const bytes = new Uint8Array(await foto.arrayBuffer());
  if (!tipoRealDaImagem(bytes)) return { erro: erro(415, 'O arquivo não é uma foto') };
  try {
    // sharp é pesado para carregar: só entra quando há foto (pedido sem foto não paga isso).
    const sharp = (await import('sharp')).default;
    const limpa = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 70 })
      .toBuffer();
    return { limpa };
  } catch {
    return { erro: erro(415, 'Não consegui ler a foto') };
  }
}
