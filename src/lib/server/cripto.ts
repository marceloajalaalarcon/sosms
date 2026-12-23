// Criptografia do lado do servidor. Nada aqui roda no navegador.
import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { envServidor } from './env';

/** Chave atual (para cifrar) — vai para o pgcrypto só durante a chamada. */
export function chaveAtual(): { chave: string; versao: number } {
  const e = envServidor();
  return { chave: e.CRIPTO_CHAVES[String(e.CRIPTO_VERSAO_ATUAL)], versao: e.CRIPTO_VERSAO_ATUAL };
}

/** Todas as versões (para decifrar registros antigos durante uma rotação). */
export function todasAsChaves(): Record<string, string> {
  return envServidor().CRIPTO_CHAVES;
}

/**
 * HMAC-SHA256 com segredo. Serve para comparar ("esse telefone já pediu?")
 * sem guardar o telefone. Diferente de criptografia: hash NÃO volta ao original.
 */
export function hmac(tipo: 'tel' | 'ip' | 'vol', valor: string): string {
  return createHmac('sha256', envServidor().HMAC_SEGREDO).update(`${tipo}:${valor}`).digest('hex');
}

/** O token da vítima tem 256 bits aleatórios; sha256 simples basta (não é senha humana). */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function iguaisEmTempoConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// ---------- Fotos: AES-256-GCM, chave derivada (HKDF) da chave da versão ----------
function chaveFoto(versao: number): Buffer {
  const base = envServidor().CRIPTO_CHAVES[String(versao)];
  if (!base) throw new Error('versão de chave inexistente');
  return Buffer.from(hkdfSync('sha256', base, 'sos-enchente-ms', 'foto-v1', 32));
}

/** Formato: [1 byte versão][12 bytes IV][16 bytes tag][dados cifrados] */
export function cifrarFoto(dados: Buffer): Buffer {
  const { versao } = chaveAtual();
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chaveFoto(versao), iv);
  const corpo = Buffer.concat([c.update(dados), c.final()]);
  return Buffer.concat([Buffer.from([versao]), iv, c.getAuthTag(), corpo]);
}

export function decifrarFoto(pacote: Buffer): Buffer {
  const versao = pacote[0];
  const iv = pacote.subarray(1, 13);
  const tag = pacote.subarray(13, 29);
  const d = createDecipheriv('aes-256-gcm', chaveFoto(versao), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(pacote.subarray(29)), d.final()]);
}
