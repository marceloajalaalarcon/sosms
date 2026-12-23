// Variáveis SECRETAS. "server-only" faz o build falhar se um componente de
// navegador importar este arquivo — a chave-mestra não tem como escapar por engano.
import 'server-only';
import { z } from 'zod';

const esquema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  TURNSTILE_SECRET_KEY: z.string().min(10),
  CRIPTO_CHAVES: z
    .string()
    .transform((s, ctx) => {
      try {
        const obj = JSON.parse(s) as Record<string, string>;
        for (const [v, k] of Object.entries(obj)) {
          if (!/^\d+$/.test(v) || typeof k !== 'string' || k.length < 32) throw new Error();
        }
        return obj;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'CRIPTO_CHAVES deve ser JSON {"1":"chave de 32+ caracteres"}' });
        return z.NEVER;
      }
    }),
  CRIPTO_VERSAO_ATUAL: z.coerce.number().int().min(1),
  HMAC_SEGREDO: z.string().min(32),
  ORS_API_KEY: z.string().optional().default(''),
  CRON_SECRET: z.string().min(16),
});

let cache: z.infer<typeof esquema> | null = null;

export function envServidor() {
  if (cache) return cache;
  const r = esquema.safeParse(process.env);
  if (!r.success) {
    // Mostra SÓ o nome da variável com problema, nunca o valor.
    const nomes = r.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Configuração do servidor incompleta: ${nomes}`);
  }
  if (!r.data.CRIPTO_CHAVES[String(r.data.CRIPTO_VERSAO_ATUAL)]) {
    throw new Error('CRIPTO_VERSAO_ATUAL não existe dentro de CRIPTO_CHAVES');
  }
  cache = r.data;
  return cache;
}
