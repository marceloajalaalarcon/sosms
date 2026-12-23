// Pós-build: o MapLibre monta a URL do worker com um padrão dinâmico e o bundler
// publica TODOS os .mjs da pasta dele (inclusive as versões -dev, com comentário de
// source map). O site usa só a cópia em /vendor (setWorkerUrl), então removemos esses
// arquivos e qualquer comentário sourceMappingURL que sobrar no pacote público.
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PASTAS = ['.next/static', 'public/vendor'];
let removidos = 0, limpos = 0;
const andar = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { andar(p); continue; }
    if (p.includes(`static${'\\'}media`) || p.includes('static/media')) {
      if (/^maplibre-gl.*\.mjs$/.test(f)) { rmSync(p); removidos++; continue; }
    }
    if (p.endsWith('.map')) { rmSync(p); removidos++; continue; }
    if (/\.(m?js|css)$/.test(f)) {
      const t = readFileSync(p, 'utf8');
      const n = t.replace(/\n?\/[/*][#@] sourceMappingURL=[^\n]*?(\*\/)?(?=\n|$)/g, '');
      if (n !== t) { writeFileSync(p, n); limpos++; }
    }
  }
};
for (const d of PASTAS) { try { andar(d); } catch {} }
console.log(`limpeza do pacote: ${removidos} arquivo(s) removido(s), ${limpos} limpo(s)`);
