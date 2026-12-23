// Varre o JavaScript/CSS que o NAVEGADOR baixa (.next/static) depois do build e falha se achar:
//  - chave/segredo (JWT service_role, sb_secret_, valores das variáveis secretas do .env)
//  - source map
//  - nome de tabela/função interna que só o servidor deveria conhecer
//  - pacote maior que o limite (celular simples em 4G fraco)
// Uso: npm run build && node scripts/verificar-pacote.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RAIZ = '.next/static';
const LIMITE_TOTAL_KB = 2600; // soma de todo JS (o mapa sozinho é ~1 MB e só carrega sob demanda)
const LIMITE_ARQUIVO_KB = 1200;

const SECRETAS = ['SUPABASE_SERVICE_ROLE_KEY', 'TURNSTILE_SECRET_KEY', 'CRIPTO_CHAVES', 'HMAC_SEGREDO', 'ORS_API_KEY', 'CRON_SECRET'];
const valores = SECRETAS.map((n) => process.env[n]).filter((v) => v && v.length >= 12);

const PROIBIDOS = [
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /"role"\s*:\s*"service_role"/,
  /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // qualquer JWT embutido
  /sourceMappingURL=/,
  /\b(pedidos_ajuda|telefone_cifrado|coords_cifradas|ler_pedido_sensivel|criar_pedido|log_auditoria|service_role)\b/,
];

const arquivos = [];
const andar = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? andar(p) : arquivos.push(p); });
andar(RAIZ);

let falhas = 0;
let totalJs = 0;
for (const a of arquivos) {
  if (a.endsWith('.map')) { console.error(`✗ source map publicado: ${a}`); falhas++; continue; }
  if (!/\.(js|css|mjs)$/.test(a)) continue;
  const t = readFileSync(a, 'utf8');
  const kb = Buffer.byteLength(t) / 1024;
  if (a.endsWith('.js')) totalJs += kb;
  if (kb > LIMITE_ARQUIVO_KB) { console.error(`✗ arquivo grande demais (${kb.toFixed(0)} KB): ${a}`); falhas++; }
  for (const r of PROIBIDOS) if (r.test(t)) { console.error(`✗ ${a} contém padrão proibido: ${r}`); falhas++; }
  for (const v of valores) if (t.includes(v)) { console.error(`✗ ${a} contém o VALOR de uma variável secreta!`); falhas++; }
}
console.log(`JS total no navegador: ${totalJs.toFixed(0)} KB (limite ${LIMITE_TOTAL_KB} KB), ${arquivos.length} arquivos verificados`);
if (totalJs > LIMITE_TOTAL_KB) { console.error('✗ pacote total acima do limite'); falhas++; }
if (falhas) { console.error(`\n${falhas} problema(s). NÃO publique.`); process.exit(1); }
console.log('✓ Nenhuma chave, source map ou pista interna no pacote público.');
