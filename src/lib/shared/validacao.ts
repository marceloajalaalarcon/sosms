// Esquemas Zod. O navegador usa para dar aviso rápido; o SERVIDOR usa para decidir.
// Nada que vem do navegador é confiável: tudo passa por aqui de novo no servidor.
import { z } from 'zod';
import { LISTA_TIPOS, REGIAO, VULNERAVEIS, FONTES_OFICIAIS } from './config';

/** Remove tudo que não é dígito e o +55 do começo. */
export function normalizarTelefone(bruto: string): string {
  let d = (bruto || '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Texto livre: sem caracteres de controle, espaços colapsados. Nunca vira HTML. */
const textoLivre = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max));

export const telefoneBR = z
  .string()
  .transform(normalizarTelefone)
  .refine((d) => /^[1-9][0-9](9?[0-9]{8})$/.test(d), 'Telefone com DDD, ex.: 67 99999-9999');

export const esquemaPedido = z.object({
  idCliente: z.uuid(),
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'token inválido'), // 32 bytes base64url
  tipo: z.enum(LISTA_TIPOS as [string, ...string[]]),
  urgente: z.boolean(),
  pessoas: z.number().int().min(1).max(200),
  vulneraveis: z.array(z.enum(VULNERAVEIS)).max(VULNERAVEIS.length),
  lat: z.number().min(REGIAO.limites.latMin).max(REGIAO.limites.latMax),
  lng: z.number().min(REGIAO.limites.lngMin).max(REGIAO.limites.lngMax),
  precisaoGps: z.number().min(0).max(100000).nullable(),
  cidade: textoLivre(80).pipe(z.string().min(2, 'Informe a cidade')),
  endereco: textoLivre(200),
  nome: textoLivre(60),
  telefone: telefoneBR,
  descricao: textoLivre(500),
  consentimento: z.literal(true, 'É preciso aceitar para enviar'),
  turnstile: z.string().min(10).max(4096),
});
export type DadosPedido = z.input<typeof esquemaPedido>;

export const esquemaGestao = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  acao: z.enum(['status', 'renovar', 'recebi', 'cancelar', 'apagar']),
});

export const esquemaDenuncia = z.object({
  motivo: z.enum(['falso', 'duplicado', 'perigoso', 'golpe', 'outro']),
});

export const esquemaEntrega = z.object({
  codigo: z.union([z.string().regex(/^\d{4}$/), z.literal('')]),
});

export const esquemaRota = z.object({
  origem: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});

export const esquemaPerfil = z.object({
  nome: textoLivre(80).pipe(z.string().min(2)),
  cidade: textoLivre(80).pipe(z.string().min(2)),
  telefone: telefoneBR,
});

export const esquemaNoticia = z.object({
  titulo: textoLivre(160).pipe(z.string().min(10)),
  cidade: textoLivre(80).pipe(z.string().min(2)),
  fonte: z.enum(Object.keys(FONTES_OFICIAIS) as [string, ...string[]]),
  fonte_nome: textoLivre(60).pipe(z.string().min(2)),
  fonte_link: z.url({ protocol: /^https$/ }),
  horas_validade: z.number().int().min(1).max(168),
});

export const uuid = z.uuid();

/** Tipos de foto aceitos: conferidos pelos BYTES do arquivo, não pelo nome. */
export function tipoRealDaImagem(b: Uint8Array): 'jpeg' | 'png' | 'webp' | 'heic' | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  const marca = String.fromCharCode(...b.slice(4, 12));
  if (marca.startsWith('ftyp') && /heic|heix|mif1|heif/.test(marca.slice(4))) return 'heic';
  return null;
}
export const FOTO_MAX_BYTES = 5 * 1024 * 1024;
