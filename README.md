# SOS Enchente MS

Site gratuito (PWA) para pedir e oferecer ajuda na enchente do Mato Grosso do Sul.
Next.js 16 + Supabase (Postgres/PostGIS, RLS, Realtime, Storage) + MapLibre/OpenFreeMap.

- **Leia primeiro:** [`docs/ENTREGA.md`](docs/ENTREGA.md): arquitetura, SQL, segurança, testes, publicação e limites.
- SQL: `supabase/migrations/` · testes de ataque: `supabase/testes/`

```bash
npm install                      # também copia o worker do mapa
node scripts/gerar-chave.mjs     # gera segredos (faça o backup da chave!)
cp .env.example .env.local       # preencha
npm run dev
npm run verificar                # tipos + build + varredura do pacote público
```
