// Gera chaves fortes. Uso: node scripts/gerar-chave.mjs
import { randomBytes } from 'node:crypto';
console.log('CRIPTO_CHAVES={"1":"' + randomBytes(48).toString('base64') + '"}');
console.log('HMAC_SEGREDO=' + randomBytes(32).toString('base64'));
console.log('CRON_SECRET=' + randomBytes(24).toString('base64url'));
console.log('\nGuarde a CRIPTO_CHAVES OFFLINE em 2 lugares (ver docs/ENTREGA.md). Perdeu = dados perdidos para sempre.');
