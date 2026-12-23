// Gera os PNGs da PWA a partir do SVG. Uso: node scripts/gerar-icones.mjs
import sharp from 'sharp';
const svg = 'public/icones/icone.svg';
for (const t of [180, 192, 512]) await sharp(svg).resize(t, t).png().toFile(`public/icones/icone-${t}.png`);
await sharp(svg).resize(410, 410).extend({ top: 51, bottom: 51, left: 51, right: 51, background: '#c40000' }).png().toFile('public/icones/icone-maskable-512.png');
console.log('ícones gerados');
