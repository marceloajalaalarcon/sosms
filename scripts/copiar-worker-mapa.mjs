// Copia o worker do MapLibre para public/vendor (servido pelo próprio site: CSP worker-src 'self').
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('public/vendor', { recursive: true });
copyFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'public/vendor/maplibre-gl-worker.mjs');
console.log('worker do mapa copiado');
