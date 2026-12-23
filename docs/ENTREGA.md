# SOS Enchente MS — Entrega

> **O que não dá para fazer de graça (dito logo na primeira linha):**
> 1. **Satélite ao vivo não existe de graça.** A imagem gratuita (Esri) é um mosaico montado ao longo de meses ou anos, e o satélite de tempo quase real (GOES) enxerga nuvem a 2 km por pixel, não rua alagada. No lugar, entreguei o satélite Esri com o aviso fixo "NÃO é ao vivo" e a data aproximada da área, quando o serviço de metadados da Esri responde. Entreguei também as nuvens do GOES-East com a hora de cada imagem.
> 2. **Confirmação de telefone por SMS não é gratuita.** O login por telefone do Supabase exige um provedor de SMS pago, como Twilio. No lugar, um **moderador liga para o voluntário** e marca "verificado". Isso também filtra golpista que se cadastra como voluntário.
> 3. **Realtime para o público inteiro estoura a cota grátis** (200 conexões simultâneas, não confirmado: confira em *Settings → Usage*). Por isso só o painel do voluntário usa Realtime. O público recebe atualização a cada 60 s por uma rota com cache de CDN (rede de servidores que guarda cópias da página perto do usuário).

**Decisões que tomei no seu lugar** (mude se discordar):

| Pergunta | O que escolhi | Por quê |
|---|---|---|
| Hospedagem | **Vercel Hobby, região `gru1` (São Paulo)** | O Supabase também fica em São Paulo (`sa-east-1`). O `sharp`, que limpa o EXIF da foto, não roda no Cloudflare Workers. O Next.js roda nativo na Vercel. |
| Como confirmar o telefone do voluntário | **Moderador liga** | SMS é pago (ver item 2 acima). |
| Prazo para apagar dados (LGPD) | **30 dias** depois do fim do pedido | Tempo para apurar golpe ou denúncia. Depois disso não há motivo para guardar. |

---

## 1. Resumo em 10 linhas

1. É um site gratuito, que funciona como aplicativo no celular (PWA), para **pedir e oferecer ajuda na enchente de MS**.
2. **Vítima**: pede em menos de 1 minuto, sem conta e sem senha. Se a internet cair, o pedido fica salvo no celular e é enviado sozinho depois.
3. **Voluntário**: vê o mapa ao vivo com o alerta que cresce, aceita um pedido (que fica travado para ele), recebe endereço e telefone, traça a rota e confirma a entrega com o código de 4 dígitos da vítima.
4. **Público**: vê o mapa com os pontos **deslocados de 200 a 500 m**, os abrigos, os pontos de doação, os bloqueios e os avisos oficiais. Nunca vê telefone nem endereço.
5. Tecnologia: Next.js 16 (front e back no mesmo projeto), Supabase (Postgres + PostGIS, Auth, RLS, Realtime e Storage), MapLibre + OpenFreeMap.
6. Nome, telefone, endereço, coordenada exata, recado, saúde, código e foto ficam **cifrados campo a campo**. A chave mora fora do banco.
7. Cada leitura de endereço ou telefone **grava quem leu e quando**, na mesma transação. Não existe leitura sem registro.
8. **Custo mensal: R$ 0**, dentro dos limites gratuitos (seção 7).
9. **Maior risco técnico**: perder a chave de criptografia. Sem ela, os dados cifrados se perdem para sempre (seção 3.4).
10. **Maior risco humano**: pedido falso levando voluntário a um lugar perigoso. As defesas são Turnstile, limite por telefone e IP, denúncia em 1 toque, moderação e o aviso de segurança obrigatório antes de sair.

---

## 2. Arquitetura

```
 CELULAR / PC (navegador = território do atacante: só recebe o que pode vazar)
 ┌──────────────────────────────────────────────────────────────────────┐
 │ Páginas Next.js + MapLibre    Fila offline (IndexedDB)  Service Worker │
 │ NEXT_PUBLIC_SUPABASE_URL + ANON KEY (só abre o que a RLS deixa)       │
 │ Cookie de sessão httpOnly (o JavaScript NÃO lê)                       │
 └───────┬───────────────────────────────┬──────────────────────┬──────┘
         │ HTTPS (CSP com nonce, HSTS)   │ wss (só painel)      │ HTTPS
         ▼                               │                      ▼
 ┌───────────────────────────────┐       │        ┌─────────────────────────┐
 │ VERCEL gru1 — Next.js         │       │        │ Mapa: OpenFreeMap (OSM) │
 │ proxy.ts: nonce da CSP,       │       │        │ Satélite: Esri (NÃO ao  │
 │   renova sessão, barra área   │       │        │   vivo) · Nuvens: GIBS  │
 │   logada sem login            │       │        └─────────────────────────┘
 │ app/api/*: origem (CSRF) →    │       │
 │   Zod → Turnstile → limite →  │       │        ┌─────────────────────────┐
 │   login/papel → banco         │──────────────▶ │ Rota: OpenRouteService  │
 │ SEGREDOS (só aqui, no .env):  │  lista fixa    │   → OSRM → app do celular│
 │  SUPABASE_SERVICE_ROLE_KEY    │  (anti-SSRF)   └─────────────────────────┘
 │  CRIPTO_CHAVES  HMAC_SEGREDO  │       │
 │  TURNSTILE_SECRET_KEY ORS_KEY │       │        ┌─────────────────────────┐
 │  CRON_SECRET                  │──────────────▶ │ Cloudflare Turnstile    │
 └───────────────┬───────────────┘       │        └─────────────────────────┘
                 │ TLS  (a chave viaja SÓ durante a chamada; não é gravada)
                 ▼                       ▼
 ┌──────────────────────────────────────────────────────────────────────┐
 │ SUPABASE sa-east-1 (São Paulo)                                       │
 │  Postgres + PostGIS + pgcrypto · RLS em 100% das tabelas             │
 │  pedidos_ajuda (cifrado)  ──gatilho──▶ pedidos_mapa (sem PII) ─▶ Realtime │
 │  vw_pedidos_publicos (borrado) ◀── anon lê só isto                   │
 │  Storage "fotos-pedidos" PRIVADO, bytes cifrados AES-256-GCM         │
 │  pg_cron a cada 5 min: expira, devolve à fila, purga LGPD            │
 │  Disco AES-256 (camada 1) — NÃO guarda chave de criptografia nenhuma │
 └──────────────────────────────────────────────────────────────────────┘
```

### Variáveis de ambiente

| Variável | Pública ou secreta | Para que serve |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **pública** | Endereço do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **pública** | Chave anon/publishable. Sem a RLS, não abre nada |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | **pública** | Mostra o desafio anti-robô |
| `NEXT_PUBLIC_SITE_URL` | **pública** | Origem permitida (CSRF) e links de e-mail |
| `NEXT_PUBLIC_CONTROLADOR_NOME` / `_EMAIL` | **pública** | Responsável pelos dados (LGPD) |
| `SUPABASE_SERVICE_ROLE_KEY` | **SECRETA** | Chave-mestra (ignora a RLS). Só nas rotas de API |
| `CRIPTO_CHAVES` | **SECRETA** | JSON `{"1":"..."}` com as chaves por versão |
| `CRIPTO_VERSAO_ATUAL` | secreta | Versão usada para cifrar dados novos |
| `HMAC_SEGREDO` | **SECRETA** | Hash do telefone e do IP (anti-spam) |
| `TURNSTILE_SECRET_KEY` | **SECRETA** | Confere o anti-robô no servidor |
| `ORS_API_KEY` | **SECRETA** | Cota de rotas (vazia = usa OSRM) |
| `CRON_SECRET` | **SECRETA** | Só a Vercel Cron chama `/api/cron/limpeza` |

**Prova da separação:**
- `next.config.ts` **quebra o build** se uma variável `NEXT_PUBLIC_` contiver `sb_secret_`, um JWT com `role: service_role` ou o valor de qualquer segredo.
- `lib/server/*` importa `server-only`: se um componente de navegador importar esses arquivos, o build falha.
- `scripts/verificar-pacote.mjs` procura chaves, JWT, source map e nomes internos no JavaScript público. O resultado está na seção 5.

---

## 3. SQL completo

Os arquivos ficam prontos para colar no SQL Editor:
- `supabase/migrations/0001_esquema.sql`: tabelas, PostGIS, índices, RLS, policies, visão pública, criptografia, funções, Storage e Realtime.
- `supabase/migrations/0002_agendamentos.sql`: pg_cron a cada 5 min.
- `supabase/migrations/0003_desempenho_rls.sql`: policies que rodam a checagem de papel 1 vez por consulta (não por linha) e permissões explícitas da service_role.
- `supabase/migrations/0004_versao_publica.sql`: "versão" dos dados públicos — o site pergunta a cada 4 s (resposta minúscula) e só baixa as listas quando algo muda.
- `supabase/testes/01_ataques.sql` (22 ataques) e `02_fluxos.sql` (11 fluxos). Os dois apagam o que criam.

### 3.1 Cada tabela, em uma frase

| Tabela | Para que serve |
|---|---|
| `pedidos_ajuda` | O pedido de socorro. A parte em texto claro serve o mapa; a parte com sufixo `_cifrado` só o servidor abre, e só para quem aceitou. |
| `pedidos_mapa` | Cópia **sem nenhum dado pessoal** de cada pedido, mantida por gatilho. É ela que o Realtime transmite. |
| `vw_pedidos_publicos` | A "vitrine" que o público vê: ponto borrado, tipo, cidade e número de pessoas. Nada além disso. |
| `voluntarios` | O crachá de quem ajuda: nome, cidade, papel, se foi verificado e telefone cifrado. |
| `aceites` | O livro de "eu vou": quem aceitou, quando, prazo, e se entregou, desistiu ou sumiu. |
| `abrigos` / `pontos_doacao` | Lugares públicos e oficiais: endereço, vagas, o que aceitam, quando foram atualizados. |
| `bloqueios_via` | Estrada fechada, ponte caída ou trecho alagado, sempre com o link da fonte oficial. Vence sozinho. |
| `noticias` | Aviso oficial curto. Qualquer um lê; só moderador com 2º fator publica. Vence sozinho. |
| `denuncias` | "Isso parece falso" em 1 toque. Vai para a fila da moderação. |
| `log_auditoria` | O livro de ponto: quem viu endereço ou telefone, quem moderou, quando. Só aceita inclusão. |
| `limites_taxa` | O contador de "quantas vezes este IP ou telefone pediu nesta hora". |
| `fotos_para_apagar` | A fila de fotos que o servidor apaga do Storage. |

### 3.2 As três camadas de criptografia

**Camada 1: em trânsito e em repouso.**
- HTTPS em tudo: HSTS de 2 anos e `upgrade-insecure-requests`. Supabase só por HTTPS e WSS.
- O disco do Supabase é cifrado com AES-256, segundo a documentação deles (não confirmado neste projeto). Confira em *Settings → Infrastructure* ou na página de segurança do Supabase.
- **O limite em 1 frase:** a cifra do disco protege se roubarem o disco, mas **não** protege se vazar a credencial do banco, porque quem entra com a credencial lê tudo em texto claro. Por isso existe a camada 2.

**Camada 2: criptografia campo a campo (pgcrypto, AES-256).**
- Campos cifrados: nome, telefone, endereço, coordenada exata, recado, vulneráveis, código, telefone do voluntário e foto (na camada 3).
- A chave **não fica no banco**: ela vem do `.env` do servidor a cada chamada. Prova: o teste E3 procura a chave em funções e configurações do banco e não acha.
- As funções que cifram e decifram só são executáveis pela `service_role`. Prova: os testes A5 e A8.
- `ler_pedido_sensivel` confere se existe aceite ativo, decifra e grava no `log_auditoria` **na mesma transação**. Prova: os testes D2 e D3.
- O telefone também é guardado como **HMAC** (hash com segredo), usado para deduplicar e limitar sem decifrar.
- **Criptografia volta, hash não volta: senha é hash, telefone é criptografia.**
  - Senha do voluntário: bcrypt, pelo Supabase Auth. Ninguém consegue recuperá-la.
  - Telefone: cifrado, porque o voluntário precisa ligar para ele.

**Camada 3: fotos.**
- O servidor confere o tipo **pelos bytes** do arquivo. Depois o `sharp` recodifica a imagem, o que descarta EXIF, GPS e qualquer conteúdo escondido.
- Em seguida a foto é cifrada com **AES-256-GCM** e guardada num bucket **privado**, com nome UUID aleatório.
- OPINIÃO: troquei a "URL assinada" por uma **rota autenticada que decifra na hora**, que é mais rígida. Uma URL assinada pode ser repassada a qualquer pessoa enquanto vale; a rota exige login, aceite ativo e grava no log. Até o dump do Storage fica ilegível sem a chave.

**O que NÃO é cifrado, e por quê:**
- Ficam em texto claro tipo, urgência, status, cidade, número de pessoas, `tem_vulneravel` (só sim ou não) e o ponto borrado.
- Motivo: o mapa, os filtros, o agrupamento e a fila de risco **ordenam e filtram** por esses campos. Cifrar quebraria a busca e obrigaria a decifrar tudo a cada tela.
- RISCO aceito: alguém com o dump sabe que "há 4 pessoas, com criança, precisando de água, a uns 300 m deste ponto". Não sabe quem são, a casa, nem o telefone.

### 3.3 Rotação de chave (troca sem perder dados)
1. Gere a nova chave com `node scripts/gerar-chave.mjs`.
2. **Adicione** a nova versão no `.env`, sem apagar a antiga: `CRIPTO_CHAVES={"1":"antiga","2":"nova"}`, `CRIPTO_VERSAO_ATUAL=2`. Republique o site. Dados novos já saem com a versão 2, e os antigos continuam legíveis, porque cada registro guarda `chave_versao`.
3. No SQL Editor, rode até devolver 0: `select public.recifrar_lote('<antiga>', 1::smallint, '<nova>', 2::smallint, 200);`. Faça isso numa aba anônima e feche a aba depois. A chave aparece no histórico do editor: apague o histórico.
4. Confirme que `select count(*) from pedidos_ajuda where chave_versao = 1 and dados_apagados_em is null;` dá 0. Só então remova a versão 1 do `.env`. Fotos antigas: mantenha a versão 1 até 30 dias depois, quando a purga já terá apagado todas.
5. O teste "8 rotação de chave v1 → v2" em `02_fluxos.sql` prova que funciona.

**Se a chave VAZAR (procedimento de emergência):**
1. **Primeiro troque, depois investigue.** Rotacione na hora (passos 1 a 4).
2. Troque também a `SUPABASE_SERVICE_ROLE_KEY` (*Settings → API → Roll*) e a senha do banco (*Database → Reset password*). Quem tem a chave antiga **e** um dump antigo continua lendo aquele dump: isso não tem volta.
3. Revise o `log_auditoria` e os logs da Vercel do período.
4. LGPD: comunique o incidente à ANPD e aos titulares em prazo razoável. Pela Resolução CD/ANPD nº 15/2024, o prazo é de 3 dias úteis (não confirmado: confira no site da ANPD).
5. Apagar a chave do Git **não desvaza**, porque o histórico guarda. Trate como pública para sempre.

### 3.4 ⚠️ AVISO: PERDEU A CHAVE, PERDEU OS DADOS

> **Se a `CRIPTO_CHAVES` se perder, os dados cifrados se perdem PARA SEMPRE. Nem você, nem o Supabase, nem ninguém recupera.** É o preço da criptografia de verdade.

**Backup seguro da chave:**
1. Imprima a chave em papel (ou grave num pendrive cifrado) e guarde em **2 lugares físicos diferentes**, com 2 pessoas de confiança.
2. **Nunca** guarde a chave junto do backup do banco. Backup e chave juntos equivalem a dados em texto claro.
3. Também nunca em e-mail, chat, nuvem pessoal sem cifra ou print no celular.
4. A cada rotação, repita o backup da nova chave. Destrua a antiga só depois do passo 4 da rotação.

---

## 4. Estrutura de pastas e arquivos críticos

```
PROJECT/
├─ next.config.ts            cabeçalhos de segurança, trava anti-vazamento da service_role, sem source map
├─ vercel.json               região gru1 + cron diário
├─ .env.example              só NOMES das variáveis (valor real NUNCA no Git)
├─ .gitleaks.toml  .githooks/pre-commit   barram commit com segredo
├─ .github/                  Dependabot + CI (audit, build, verificação do pacote, gitleaks)
├─ supabase/migrations/      0001_esquema.sql, 0002_agendamentos.sql, 0003_desempenho_rls.sql, 0004_versao_publica.sql
├─ supabase/testes/          01_ataques.sql, 02_fluxos.sql
├─ scripts/                  gerar-chave, gerar-icones, copiar-worker-mapa, limpar-pacote, verificar-pacote
├─ public/                   sw.js (PWA), manifest.webmanifest, icones/, vendor/ (worker do mapa)
└─ src/
   ├─ proxy.ts               CSP com nonce + renova sessão + barra área logada ("middleware" do Next 16)
   ├─ lib/server/            SÓ SERVIDOR ('server-only')
   │   env.ts                valida segredos com Zod; faltou algo = não sobe
   │   supabase.ts           cliente do usuário (cookie httpOnly) x admin (service_role) x público (anon)
   │   cripto.ts             HMAC, hash do token, AES-256-GCM das fotos
   │   auth.ts guardas.ts    sessão validada, papel, 2º fator
   │   http.ts               CSRF, limite de taxa, erro genérico com referência
   │   rede.ts               lista fixa de domínios (anti-SSRF)
   ├─ lib/shared/            usado dos dois lados, sem segredo
   │   validacao.ts          Zod de tudo + checagem de foto pelos bytes
   │   prioridade.ts         regra do alerta que cresce e da fila por risco
   │   config.ts             cidades de MS, tipos, fontes oficiais
   ├─ lib/cliente/           só navegador
   │   fila-offline.ts       fila offline (IndexedDB) + reenvio sem duplicar
   │   turnstile.ts          token novo na hora do envio
   │   realtime.ts           Supabase só para o Realtime, com token curto em memória
   ├─ app/api/               a API (rotas de servidor)
   │   pedidos/              criar · gestao (vítima) · [id]/denuncia
   │   voluntario/           sessao · fila · pedidos/[id] (aceitar/desistir/estender + dados exatos) · foto · entrega · rota · perfil
   │   moderacao/  auth/  publico/  cron/limpeza
   ├─ app/ (telas)           /, /pedir, /meu-pedido, /ajudar, /ajudar/pedido/[id], /abrigos, /noticias, /entrar, /perfil, /moderacao, /privacidade
   └─ components/            Mapa.tsx (cluster + pulso), AssistentePedido, PainelVoluntario, Atendimento, FaixaNoticias…
```

**Onde está cada pedaço pedido:**

| Pedaço | Arquivo |
|---|---|
| Cliente servidor x navegador | `lib/server/supabase.ts`, `lib/cliente/realtime.ts` |
| Proxy de autenticação | `src/proxy.ts`. Cada rota confere de novo, em `lib/server/guardas.ts` |
| Cabeçalhos de segurança | `next.config.ts` e `proxy.ts` (CSP) |
| Validação Zod | `lib/shared/validacao.ts` |
| Criação do pedido | `app/api/pedidos/route.ts` + SQL `criar_pedido` |
| Aceite com trava | SQL `aceitar_pedido` (`FOR UPDATE` + índice único parcial `aceites_um_ativo_por_pedido`) |
| Mapa com cluster e alerta que cresce | `components/mapa/Mapa.tsx` + `lib/shared/prioridade.ts` |
| Fila offline da PWA | `lib/cliente/fila-offline.ts`, `components/AvisoFila.tsx`, `public/sw.js` |

**A regra do alerta (OPINIÃO, com o ajuste justificado em `prioridade.ts`):**
- 🟡 **Amarelo**: menos de 1 h, urgência normal.
- 🟠 **Laranja**: 1 a 3 h, **ou** urgência alta, **ou** vulnerável, **ou** 6 pessoas ou mais.
- 🔴 **Vermelho, pulsando a cada 1 s**: mais de 3 h, **ou** resgate, **ou** vulnerável esperando mais de 1 h.

Criança, idoso ou doente sozinho não deixa vermelho. Numa enchente quase toda casa tem um deles, e se tudo fica vermelho, nada é vermelho. O raio cresce com o nível, as pessoas e o tempo, até 34 px. Quem desiste devolve o pedido com o **tempo de espera original**, então o alerta continua crescendo de onde parou.

**Backend junto do front: os limites honestos.**
- Função serverless tem tempo máximo (`maxDuration` de 20 a 60 s aqui). Por isso a manutenção roda no `pg_cron`, dentro do banco, e não numa requisição.
- O tempo real vem do Supabase Realtime, não de um servidor ligado 24 h.
- Um aplicativo nativo no futuro pode usar as mesmas rotas `/api`.

---

## 5. Testes de segurança

### 5.1 O que rodei aqui e o resultado

**Testes de banco:** rodei os SQL num Postgres 17 embutido (PGlite, com pgcrypto e PostGIS) com uma imitação mínima do Supabase (papéis `anon`, `authenticated` e `service_role`, mais `auth.uid()`). **Ainda não rodei no seu Supabase real: rode lá (seção 6, passo 5).**

| # | Ataque | Esperado | Obtido |
|---|---|---|---|
| A1 | anon lê `pedidos_ajuda` | negado | ✅ permissão negada |
| A2 | anon lê `pedidos_mapa` | negado | ✅ |
| A3 | visão pública tem coluna sensível | 0 | ✅ 0 |
| A4 | distância entre o ponto público e o real | 200–500 m | ✅ 444 m |
| A5 | anon chama a função de decifrar | negado | ✅ |
| A6 | anon publica notícia falsa | negado | ✅ |
| A7 | anon lê o log | negado | ✅ |
| A8 | anon cria pedido direto no banco, pulando o Turnstile | negado | ✅ |
| B1 | voluntário lê a tabela com telefone | negado | ✅ |
| B2 | voluntário se promove a admin | negado | ✅ |
| B3 | voluntário lista os outros voluntários | só ele | ✅ 1 |
| B4 | voluntário comum modera | negado | ✅ |
| C1 | moderador **sem 2º fator** publica | negado | ✅ negado pela RLS |
| D1 | segundo voluntário aceita o mesmo pedido | recusado | ✅ |
| D2 | ver telefone sem ter aceitado | negado | ✅ |
| D3 | quem aceitou lê, e fica no log | sim + 1 log | ✅ (e o código **não** vai para ele) |
| D4 | adivinhar o código de 4 dígitos | bloqueia em 5 tentativas | ✅ |
| E1 | **dump do banco**: nome, telefone, endereço e coordenada | ilegível | ✅ só bytes embaralhados |
| E2 | dump: decifrar com a chave errada | erro | ✅ "Wrong key" |
| E3 | chave guardada dentro do banco | ausente | ✅ |
| F1 | tabelas sem RLS | 0 | ✅ 0 |
| F2 | apagar rastro no log | negado | ✅ |

Os fluxos (`02_fluxos.sql`) passaram 11 de 11: resgate vira urgente, reenvio offline não duplica, desistir e sumir devolvem à fila, código certo fecha, expira em 24 h e renova, rotação de chave, apagar meus dados, purga de 30 dias e limite de taxa.

**Testes de aplicação** (servidor de produção local, com chaves falsas, via `curl`):

| Ataque | Resultado |
|---|---|
| Abrir `/ajudar`, `/moderacao` ou `/perfil` sem login | ✅ 307 para `/entrar` |
| API do painel, dados exatos, aceitar, moderação sem login | ✅ 401 |
| POST vindo de outro site (CSRF) ou sem `Origin` | ✅ 403 |
| `<script>` e `<img onerror>` nos campos | ✅ Zod barra o que é inválido; texto livre nunca vira HTML (React escapa; balões do mapa usam `textContent`) |
| Script com extensão `.jpg` | ✅ 415 "O arquivo não é uma foto" |
| Foto de 6 MB | ✅ 413 |
| Id com injeção (`1'; drop table…`) | ✅ 400 (só UUID passa) |
| Cron sem segredo ou com segredo errado | ✅ 401 (comparação em tempo constante) |
| Cabeçalhos | ✅ CSP com nonce em **13 de 13** scripts, HSTS, nosniff, DENY, Permissions-Policy, **sem** `X-Powered-By` |
| Pacote público (`verificar-pacote.mjs`) | ✅ nenhuma chave, JWT, source map ou nome de tabela; 2.060 KB de JS no total, com o mapa (~1 MB) só sob demanda |
| `npm audit` | ✅ 0 vulnerabilidades |

**O que eu NÃO consegui testar aqui (faça antes de divulgar):**
- Supabase real: Auth, 2º fator, Realtime, Storage e pg_cron.
- O mapa renderizando no navegador (a extensão do Chrome não estava conectada).
- Lighthouse num celular simples.
- Turnstile e OpenRouteService com chaves reais.
- 100 pedidos seguidos contra o banco real, porque o limite de taxa mora no Postgres.

### 5.2 Roteiro para você atacar o seu site

| Ataque | Como fazer | Resultado esperado |
|---|---|---|
| Ler pedido alheio com a anon key | No console do navegador: `fetch(URL+'/rest/v1/pedidos_ajuda?select=*',{headers:{apikey:ANON}}).then(r=>r.text())` | `permission denied` (401/403), nunca linhas |
| Ver telefone sem aceitar | Logado como voluntário B, abra `/api/voluntario/pedidos/<id de pedido de A>` | 403 |
| 100 pedidos falsos | Script com 100 POSTs em `/api/pedidos` | Turnstile barra quem não tem token; com token, o 6º do mesmo IP na hora volta 429, e o 4º do mesmo telefone no dia também |
| Arquivo que não é foto | Renomeie um `.exe` para `.jpg` e envie | 415 |
| Painel sem login | Aba anônima em `/ajudar` e `GET /api/voluntario/fila` | Redireciona; 401 |
| Dump sem a chave | *Database → Backups* (ou `pg_dump`) e procure "9999" ou nomes | Só bytes; nenhum telefone, nome ou endereço legível |
| Chave no JavaScript | `npm run verificar` e, no DevTools → Sources, busque `service_role`, `sb_secret`, `eyJ`, `pedidos_ajuda` | Nada encontrado; sem `.map` |
| Pistas no DevTools | Network → cabeçalhos da resposta; forçar erro numa rota | Sem `X-Powered-By`; erro diz só "Algo deu errado (ref. XXXX)" |
| Commit com chave falsa | `git config core.hooksPath .githooks`, coloque `HMAC_SEGREDO=<40 letras>` num arquivo e faça `git commit` | gitleaks barra o commit |
| Voluntário comum abrindo a moderação | Logado sem papel, `GET /api/moderacao` | 403 |
| Moderador sem 2º fator | Moderador sem TOTP confirmado | 403 "Ative e confirme o 2º fator" |

---

## 6. Publicação gratuita, passo a passo

1. **Supabase**
   1. Crie a conta em supabase.com, depois *New project*, região **South America (São Paulo)**.
   2. Use uma senha de banco forte e guarde num gerenciador de senhas.
2. **Cole o SQL**
   1. Abra *SQL Editor*, cole `0001_esquema.sql` inteiro e rode.
   2. Em *Database → Extensions*, ligue `pg_cron`.
   3. Rode `0002_agendamentos.sql`.
   4. Rode `0003_desempenho_rls.sql` (também em banco que já estava no ar).
   5. Rode `0004_versao_publica.sql` (também em banco que já estava no ar). Sem ele o site funciona, mas volta a atualizar só a cada 20 s.
3. **Configurar o Auth** (*Authentication*)
   1. *Sign In / Providers → Email*: ligado, com "Confirm email" ligado.
   2. *Attack Protection → Captcha*: Turnstile, colando a **secret** do Turnstile.
   3. *Multi-Factor → TOTP*: ligado.
   4. *URL Configuration*: Site URL `https://seu-site.vercel.app`, Redirect `https://seu-site.vercel.app/auth/confirmar`.
   5. *Sessions*: tempo de vida curto, se o seu plano permitir (não confirmado no grátis).
   6. *Rate Limits*: mantenha os padrões ou baixe.
   7. **SMTP próprio (obrigatório para ter voluntários):** o e-mail padrão do Supabase só envia para membros da equipe do projeto e tem limite baixo por hora ([doc oficial](https://supabase.com/docs/guides/auth/auth-smtp)). Em *Authentication → Emails → SMTP Settings*, configure um provedor de e-mail (com domínio próprio verificado). Desligue o "rastreamento de cliques" no provedor, porque ele estraga o link de confirmação.
   8. Se o link de confirmação abrir em `localhost`: corrija o item 4 (Site URL) e o `NEXT_PUBLIC_SITE_URL` na Vercel, faça redeploy e peça o link de novo. A mesma conta continua valendo.
4. **Turnstile**
   1. Em dash.cloudflare.com → Turnstile → *Add widget*, informe o domínio `seu-site.vercel.app`.
   2. Copie a site key (pública) e a secret (secreta).
5. **Teste o banco**
   1. No SQL Editor, rode `supabase/testes/01_ataques.sql` e depois `02_fluxos.sql`.
   2. **Todas as linhas precisam dizer PASSOU.** Se aparecer um FALHOU, pare.
6. **Gere os segredos**
   1. No seu computador: `cd PROJECT && npm install && node scripts/gerar-chave.mjs`.
   2. **Faça agora o backup da chave (seção 3.4).**
7. **OpenRouteService** (opcional): crie a conta em openrouteservice.org, sem cartão, e copie a API key.
8. **GitHub**
   1. Crie um repositório **privado**.
   2. `git init`, depois `git config core.hooksPath .githooks` (instale o gitleaks antes).
   3. Faça o primeiro commit **sem** `.env`: o `.gitignore` já bloqueia.
   4. Ligue *Settings → Code security → Secret scanning*, *Push protection* e *Dependabot*.
9. **Vercel**
   1. Em vercel.com, *Add New → Project*, importe o repositório.
   2. Em *Environment Variables*, cadastre todas as variáveis da tabela da seção 2. Marque as secretas como *Sensitive*.
   3. Clique em *Deploy*. A região `gru1` e o cron já vêm do `vercel.json`.
10. **Primeiro admin** (não existe conta padrão)
    1. Entre no site, cadastre-se e complete o perfil.
    2. No SQL Editor, rode `update public.voluntarios set papel='admin', verificado=true where id=(select id from auth.users where email='SEU-EMAIL');`.
    3. Volte ao site e ative o 2º fator em `/perfil`.
11. **Teste no celular**
    1. Abra o site no Chrome (Android) ou Safari (iPhone) e use "Adicionar à tela inicial".
    2. Faça um pedido de teste, ligue o modo avião no meio e confira o aviso "AINDA NÃO ENVIADO".
    3. Desligue o modo avião e confira que mudou para "Enviado".
    4. Com outra conta de voluntário verificada, aceite, veja a rota, digite o código e confirme o fechamento.
    5. Apague o pedido de teste em "Meu pedido".
12. **Meça**
    1. DevTools → Lighthouse → *Mobile*, com rede *Slow 4G*.
    2. Guarde o relatório junto desta entrega. Meta: abrir em menos de 2 s. Ainda não medi.

---

## 7. Limites e próximo degrau

### 7.1 Tabela de custos (total: R$ 0)

Os limites mudam. Os marcados como "não confirmado" eu não consegui conferir na fonte hoje: confira no painel de cada serviço.

| Serviço | Plano grátis | Limite | Ao passar | Primeiro degrau pago |
|---|---|---|---|---|
| Supabase | Free | 500 MB de banco, 1 GB de arquivos, 5 GB de tráfego, 50 mil usuários/mês, **200 conexões Realtime simultâneas**, 2 milhões de mensagens/mês; **pausa depois de 7 dias sem uso; sem backup automático** (não confirmado) | Recursos são limitados ou o projeto é restrito | Pro, ~US$ 25/mês (não confirmado) |
| Vercel | Hobby | ~100 GB de tráfego, ~1 milhão de chamadas de função/mês, cron 1x/dia; **só uso não comercial** (não confirmado) | Funções param até o mês virar | Pro, ~US$ 20/mês por pessoa (não confirmado) |
| Cloudflare Turnstile | Grátis | Sem limite prático declarado (não confirmado) | — | — |
| OpenRouteService | Standard | ~2.000 rotas/dia, ~40/min (não confirmado) | O site cai sozinho para o OSRM | Plano pago sob consulta |
| OSRM público | Demo | Sem garantia; política de uso justo | O site mostra só os botões Google Maps, Waze e "outro app" | — |
| OpenFreeMap | Grátis | Sem limite declarado, sem SLA | Mapa sem fundo; tiles já vistos ficam no cache do celular | — |
| Esri World Imagery | — | Termos de uso não confirmados para este caso; exige atribuição | Desligue a camada de satélite | Conta ArcGIS |
| NASA GIBS (nuvens GOES) | Grátis | — | Camada some | — |
| Nominatim (busca de bairro e cidade do ponto, arredondado a ~1 km) | Grátis | **1 consulta por segundo** | Busca falha com aviso | — |

**Quando a cota acaba, o site degrada com aviso, nunca quebra calado:**
- Realtime caiu: o painel mostra "◐ Modo econômico (atualiza a cada 30 s)".
- Notícias sem atualizar: a faixa mostra "sem atualização desde HH:MM".
- Rota indisponível: aparece "Use o app de mapas".
- Banco fora do ar: a fila offline segura os pedidos no celular.

**Alertas de cota** (você precisa ligar):
- Supabase: *Organization → Usage* (o e-mail de alerta vem por padrão; não confirmado).
- Vercel: *Settings → Usage → Spend/Usage notifications*.

### 7.2 O que quebra primeiro numa enchente grande

| Gargalo | Quando quebra | O que fazer no dia |
|---|---|---|
| **Realtime: 200 conexões simultâneas** | Mais de ~200 voluntários com o painel aberto ao mesmo tempo | O painel já cai para o modo econômico sozinho. Se precisar de todos ao vivo, suba para o Supabase Pro (500 conexões, não confirmado). |
| **Projeto do Supabase pausado** | 7 dias sem acesso entre uma enchente e outra | Acesse 1x por semana, ou aponte um monitor gratuito (UptimeRobot) para `/api/publico/noticias`. |
| **Sem backup no plano grátis** | Qualquer acidente no banco | Faça `pg_dump` diário (`supabase db dump`) para um lugar separado. **Nunca junto da chave.** |
| **Tráfego da Vercel (~100 GB)** | Site viralizando: ~100 mil visitas ao mapa (estimativa) | O mapa público já usa cache de 30–120 s na CDN. Se encostar no limite, Vercel Pro. |
| **Cota do ORS** | ~2.000 rotas/dia | Cai para o OSRM e depois para o app do celular, sozinho. |
| **Moderação humana** | Muitos voluntários novos sem verificação | Nomeie mais moderadores (cada um com 2FA). Não afrouxe a verificação. |

---

## Anexo A: lições de falhas reais

| Falha real | O que ensina | Regra neste site | Teste que prova |
|---|---|---|---|
| **LiteLLM**: chave comum lia a chave-mestra | Quem tem a chave menor nunca enxerga a maior | `service_role` e `CRIPTO_CHAVES` só no servidor (`server-only` + trava no `next.config`); anon presa à RLS; cada voluntário com a própria conta | A1–A8, B1–B3, `verificar-pacote.mjs` |
| **HPE Networking Central (COP)**: senha fixa embutida | Senha padrão é porta aberta | Nenhuma conta, senha ou token padrão. O primeiro admin é criado por você (passo 10), com 2FA. Segredos gerados por `gerar-chave.mjs` | `grep -ri "senha\|password" src supabase` (só rótulos de formulário) e `select * from voluntarios where papel='admin'` logo depois de criar o banco: 0 linhas |
| **OpenSSH no Alpine** (entrava sem senha) | Autenticação é o alvo nº 1 | Login só pelo Supabase Auth; cookie httpOnly de 8 h; Turnstile + limite de 10 tentativas por 15 min por IP; 2FA obrigatório para moderador e admin, **conferido no SQL** (`sessao_aal2`) | C1; senha errada repetida retorna 429; sessão vencida leva a `/entrar` |
| **Painéis de gerenciamento** (padrão recorrente nos alertas) | O painel que gerencia tudo é a chave de tudo | `/moderacao` fora do menu público e com `noindex`; papel mínimo; tudo no `log_auditoria`; confirmação extra para remover; **não existe exportação de lista de vítimas** | B4, C1, F2 |
| **CISA KEV** (ex.: React2Shell, CVE-2025-55182, explorada em 2025) | Atualizar tarde transforma falha em invasão | Rotina do Anexo B; versões fixas; Dependabot; `npm audit` no CI | CI `seguranca.yml` |
| **Mapa ou lista pública expondo vítima** | O dado mais perigoso é o da vítima | Ponto borrado 200–500 m calculado **1 vez** (sem média de leituras); criptografia por campo; foto sem EXIF | A3, A4, E1–E3 |
| **Erro que entrega pista** | O atacante monta o ataque com as pistas do site | Erro genérico com referência; sem `X-Powered-By`; sem source map; robots.txt não lista rota interna | Testes de aplicação na seção 5.1 |

**HONESTIDADE OBRIGATÓRIA:** minificar, tirar comentários e esconder versão **só aumenta o custo do atacante. Não é segurança.** A segurança de verdade é o servidor conferindo tudo, mais a RLS, mais a criptografia por campo. Os testes da seção 5 provam essas três.

## Anexo B: rotina de falhas conhecidas (CVE)

- **Quem faz:** o admin do projeto, toda **segunda-feira** e **antes de cada publicação**.
- **Como conferir, sempre na fonte oficial e nunca só em notícia:**
  1. `npm audit --omit=dev` e os PRs do Dependabot.
  2. Avisos de segurança do Next.js em github.com/vercel/next.js/security e no blog nextjs.org/blog.
  3. React em react.dev/blog; Supabase em github.com/supabase/*/security; MapLibre em github.com/maplibre/maplibre-gl-js/security; sharp/libvips em github.com/lovell/sharp/security.
  4. **CISA KEV** (cisa.gov/known-exploited-vulnerabilities-catalog): busque `Next.js`, `React`, `Vercel`, `Supabase`, `PostgreSQL`, `libvips`.
  5. **NIST NVD** (nvd.nist.gov): confira a nota CVSS e as versões afetadas.
- **Prazos de correção:**
  - Crítica e explorada (na KEV): **24 h**.
  - Alta: **7 dias**.
  - Resto: **30 dias**.
  - Se não der para corrigir no prazo, **desligue o recurso ou tire o site do ar** (*Vercel → Deployments → Pause*, ou desligue a rota).
- **Situação hoje (23/12/2026):**
  - O projeto usa **Next.js 16.5.3**, que é mais novo que todas as correções de 2026 que encontrei (a mais recente, de 03/11/2026, corrige até a 16.4.5).
  - Usa React 19.3.1, posterior à correção do React2Shell.
  - `npm audit` dá 0. Não encontrei falha aberta.
  - Ponto de atenção: o alerta de out/2026 (RCE via librsvg, biblioteca que lê SVG) envolve leitura de imagem. Aqui o upload **só aceita JPEG, PNG, WEBP e HEIC, conferidos pelos bytes antes do `sharp`**, então SVG nunca chega à biblioteca. Mantenha o `sharp` atualizado mesmo assim.

## Anexo C: desvios do pedido, em aberto

- OPINIÃO: a chave chega ao pgcrypto como parâmetro a cada chamada, em vez de morar no Vault.
  - Motivo: o Vault guarda a chave **dentro** do banco, e quem tem a credencial do banco a lê.
  - RISCO: a chave trafega (com TLS) em cada chamada. Se alguém ligar `log_statement = 'all'` no Postgres, ela pode cair no log. **Nunca ligue esse log.**
- OPINIÃO: notícias do público por consulta leve a cada 60 s com cache, em vez de Realtime (cota). O painel usa Realtime.
- RISCO: o token de gestão da vítima fica no IndexedDB do celular dela. Sem isso, ela não acompanha o pedido sem conta.
  - Não é token de sessão de conta.
  - Um XSS no aparelho poderia lê-lo, e a CSP com nonce é a defesa.
- RISCO: o painel recebe um **access token curto** (~1 h) em memória para o Realtime. O refresh token fica no cookie httpOnly.
- `style-src 'unsafe-inline'`: exigido pelo MapLibre e pelos atributos `style`. Script inline continua proibido.
- O ponto borrado pode cair num rio ou noutro bairro: é de propósito. A rota usa a coordenada exata.
- Links "Abrir no Google Maps/Waze" mandam a coordenada exata para esse app. Só o voluntário que aceitou vê esses botões.
