-- =====================================================================
-- SOS Enchente MS — esquema completo do Supabase
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em "Run".
-- Depois rode 0002_agendamentos.sql (tarefas automáticas com pg_cron).
--
-- Regras que este arquivo garante (e que os testes em supabase/testes provam):
--   * RLS ligada em 100% das tabelas.
--   * anon (navegador sem login) NÃO tem permissão nenhuma nas tabelas de
--     pedidos; só lê a visão pública borrada.
--   * Dados que identificam a vítima ficam cifrados com pgcrypto (AES-256).
--     A chave NÃO mora no banco: o servidor Next.js manda a chave a cada
--     chamada, e as funções que cifram/decifram só podem ser chamadas pela
--     service_role (que só existe no servidor).
--   * Toda leitura de dado sensível grava log_auditoria na MESMA transação.
-- =====================================================================

set search_path = public, extensions;

create extension if not exists postgis  with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 0. Tipos
-- ---------------------------------------------------------------------
create type public.tipo_ajuda     as enum ('resgate','agua','comida','abrigo','remedio','barco','outro');
create type public.urgencia       as enum ('normal','alta');
create type public.status_pedido  as enum ('aberto','em_atendimento','aguardando_confirmacao',
                                           'concluido','expirado','cancelado','removido');
create type public.papel          as enum ('voluntario','moderador','admin');
create type public.fonte_oficial  as enum ('defesa_civil','prefeitura','governo_estado',
                                           'bombeiros','prf_rodovias','agua_energia');
create type public.motivo_denuncia as enum ('falso','duplicado','perigoso','golpe','outro');
create type public.tipo_bloqueio  as enum ('bloqueio_total','meia_pista','alagamento','ponte_caida','desvio');

-- ---------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------

-- voluntarios: o "crachá" de quem ajuda. Uma linha por conta do Supabase Auth.
create table public.voluntarios (
  id               uuid primary key references auth.users(id) on delete cascade,
  nome             text not null default '' check (char_length(nome) <= 80),
  cidade           text not null default '' check (char_length(cidade) <= 80),
  papel            public.papel not null default 'voluntario',
  verificado       boolean not null default false,     -- moderador ligou/conferiu o telefone
  verificado_por   uuid references auth.users(id),
  verificado_em    timestamptz,
  telefone_cifrado bytea,                              -- pgp_sym_encrypt (AES-256)
  telefone_hash    text,                               -- HMAC-SHA256 (feito no servidor)
  chave_versao     smallint,
  criado_em        timestamptz not null default now()
);

-- pedidos_ajuda: o pedido de socorro. A parte clara serve o mapa; a parte
-- cifrada (sufixo _cifrado) só o servidor abre, e só para quem aceitou.
create table public.pedidos_ajuda (
  id                     uuid primary key default gen_random_uuid(),
  id_cliente             uuid not null unique,         -- gerado no celular: reenvio offline não duplica
  token_gestao_hash      text not null unique,         -- sha256 do token que só a vítima tem
  -- ===== EM TEXTO CLARO (mapa, filtros, fila precisam disso) =====
  tipo                   public.tipo_ajuda not null,
  urgencia               public.urgencia not null default 'normal',
  pessoas                smallint not null check (pessoas between 1 and 200),
  tem_vulneravel         boolean not null default false, -- só "sim/não"; o detalhe é cifrado
  cidade                 text not null check (char_length(cidade) between 2 and 80),
  local_borrado          extensions.geography(Point, 4326) not null, -- deslocado 200–500 m, 1 vez só
  status                 public.status_pedido not null default 'aberto',
  criado_em              timestamptz not null default now(),
  aguardando_desde       timestamptz not null default now(),
  expira_em              timestamptz not null default now() + interval '24 hours',
  renovado_em            timestamptz,
  concluido_em           timestamptz,
  atualizado_em          timestamptz not null default now(),
  denuncias_pendentes    smallint not null default 0,
  tentativas_codigo      smallint not null default 0,
  foto_id                uuid,                          -- nome aleatório do arquivo (bytes cifrados no Storage)
  -- ===== CIFRADO (pgcrypto, AES-256) =====
  nome_cifrado           bytea,
  telefone_cifrado       bytea,
  endereco_cifrado       bytea,
  coords_cifradas        bytea,                         -- "lat,lng" exatos
  descricao_cifrada      bytea,
  vulneraveis_cifrado    bytea,                         -- "criança, idoso, remédio de pressão…"
  codigo_cifrado         bytea,                         -- código de 4 dígitos da vítima
  chave_versao           smallint not null,
  telefone_hash          text not null,                 -- HMAC: deduplicar e limitar spam sem decifrar
  dados_apagados_em      timestamptz,
  constraint pii_presente_ou_apagada check (
    dados_apagados_em is not null
    or (telefone_cifrado is not null and coords_cifradas is not null and codigo_cifrado is not null)
  )
);

-- pedidos_mapa: cópia SEM dado pessoal de cada pedido, mantida por gatilho.
-- Existe para o Realtime (o painel ao vivo) nunca tocar a tabela com dados cifrados.
create table public.pedidos_mapa (
  id               uuid primary key references public.pedidos_ajuda(id) on delete cascade,
  tipo             public.tipo_ajuda not null,
  urgencia         public.urgencia not null,
  pessoas          smallint not null,
  tem_vulneravel   boolean not null,
  cidade           text not null,
  lat              double precision not null,   -- BORRADA
  lng              double precision not null,   -- BORRADA
  status           public.status_pedido not null,
  aguardando_desde timestamptz not null,
  expira_em        timestamptz not null,
  denunciado       boolean not null default false,
  atualizado_em    timestamptz not null default now()
);

-- aceites: quem disse "vou ajudar", quando, e como terminou.
create table public.aceites (
  id            uuid primary key default gen_random_uuid(),
  pedido_id     uuid not null references public.pedidos_ajuda(id) on delete cascade,
  voluntario_id uuid not null references public.voluntarios(id) on delete cascade,
  aceito_em     timestamptz not null default now(),
  prazo_ate     timestamptz not null,
  encerrado_em  timestamptz,
  motivo        text check (motivo in ('desistiu','expirou','entregue','aguardando_vitima',
                                       'pedido_cancelado','moderacao'))
);
-- A TRAVA: no máximo 1 aceite aberto por pedido. Nem duas abas, nem dois
-- voluntários clicando no mesmo milissegundo passam por aqui.
create unique index aceites_um_ativo_por_pedido on public.aceites(pedido_id) where encerrado_em is null;
create index aceites_voluntario_idx on public.aceites(voluntario_id, aceito_em desc);

-- abrigos e pontos_doacao: lugares PÚBLICOS (endereço de abrigo não é segredo).
create table public.abrigos (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (char_length(nome) between 3 and 120),
  cidade         text not null,
  endereco       text not null check (char_length(endereco) <= 200),
  lat            double precision not null check (lat between -90 and 90),
  lng            double precision not null check (lng between -180 and 180),
  capacidade     integer check (capacidade >= 0),
  ocupacao       integer check (ocupacao >= 0),
  aceita         text[] not null default '{}',   -- 'pets','criancas','acamados'…
  contato_publico text check (char_length(contato_publico) <= 60), -- telefone OFICIAL do abrigo
  fonte          text not null default '',
  ativo          boolean not null default true,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid() references auth.users(id)
);

create table public.pontos_doacao (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (char_length(nome) between 3 and 120),
  cidade         text not null,
  endereco       text not null check (char_length(endereco) <= 200),
  lat            double precision not null check (lat between -90 and 90),
  lng            double precision not null check (lng between -180 and 180),
  aceita         text[] not null default '{}',   -- o que recebe
  precisa_agora  text[] not null default '{}',   -- o que está faltando HOJE
  horario        text check (char_length(horario) <= 80),
  fonte          text not null default '',
  ativo          boolean not null default true,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid() references auth.users(id)
);

-- bloqueios_via: estrada fechada, ponte caída, trecho alagado — só de fonte oficial.
create table public.bloqueios_via (
  id             uuid primary key default gen_random_uuid(),
  rodovia        text not null check (char_length(rodovia) <= 30),   -- "BR-163"
  trecho         text not null check (char_length(trecho) <= 160),   -- "km 255 a 262"
  tipo           public.tipo_bloqueio not null,
  cidade         text not null default '',
  lat            double precision not null,
  lng            double precision not null,
  fonte          public.fonte_oficial not null,
  fonte_link     text not null check (fonte_link ~ '^https://'),
  atualizado_em  timestamptz not null default now(),
  expira_em      timestamptz not null default now() + interval '24 hours',
  publicado_por  uuid not null default auth.uid() references auth.users(id)
);

-- noticias: aviso oficial curto. Leitura pública, escrita só moderador/admin.
create table public.noticias (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (char_length(titulo) between 10 and 160),
  cidade        text not null default 'MS',
  fonte         public.fonte_oficial not null,
  fonte_nome    text not null check (char_length(fonte_nome) between 2 and 60), -- "Defesa Civil de Dourados"
  fonte_link    text not null check (fonte_link ~ '^https://'),
  publicada_em  timestamptz not null default now(),
  expira_em     timestamptz not null default now() + interval '12 hours',
  publicada_por uuid not null default auth.uid() references auth.users(id),
  constraint validade_maxima check (expira_em > publicada_em and expira_em <= publicada_em + interval '7 days')
);

-- denuncias: "esse pedido parece falso" em 1 toque; vai para a fila de moderação.
create table public.denuncias (
  id            uuid primary key default gen_random_uuid(),
  pedido_id     uuid not null references public.pedidos_ajuda(id) on delete cascade,
  motivo        public.motivo_denuncia not null,
  origem_hash   text not null,                     -- HMAC do IP ou id do voluntário
  criada_em     timestamptz not null default now(),
  resolvida_em  timestamptz,
  resolvida_por uuid references auth.users(id),
  decisao       text check (decisao in ('mantido','removido')),
  unique (pedido_id, origem_hash)                  -- a mesma origem não denuncia 2x
);

-- log_auditoria: o "livro de ponto" — quem viu endereço/telefone, quem moderou, quando.
-- Só cresce: ninguém edita, ninguém apaga (só a limpeza automática de 180 dias).
create table public.log_auditoria (
  id          bigint generated always as identity primary key,
  ator        uuid,
  ator_papel  text,
  acao        text not null,
  alvo_tabela text,
  alvo_id     uuid,
  detalhe     jsonb not null default '{}',
  criado_em   timestamptz not null default now()
);

-- limites_taxa: contador de "quantas vezes este IP/telefone pediu nesta janela".
create table public.limites_taxa (
  chave        text not null,
  janela       timestamptz not null,
  contador     integer not null default 0,
  primary key (chave, janela)
);

-- fotos_para_apagar: fila que o servidor esvazia apagando o arquivo do Storage.
create table public.fotos_para_apagar (
  foto_id   uuid primary key,
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Índices
-- ---------------------------------------------------------------------
create index pedidos_status_idx        on public.pedidos_ajuda(status, expira_em);
create index pedidos_telefone_hash_idx on public.pedidos_ajuda(telefone_hash, criado_em desc);
create index pedidos_local_idx         on public.pedidos_ajuda using gist(local_borrado);
create index pedidos_purga_idx         on public.pedidos_ajuda(atualizado_em) where dados_apagados_em is null;
create index mapa_status_idx           on public.pedidos_mapa(status, cidade);
create index noticias_validade_idx     on public.noticias(expira_em desc, publicada_em desc);
create index bloqueios_validade_idx    on public.bloqueios_via(expira_em);
create index denuncias_abertas_idx     on public.denuncias(criada_em) where resolvida_em is null;
create index log_alvo_idx              on public.log_auditoria(alvo_id, criado_em desc);
create index log_ator_idx              on public.log_auditoria(ator, criado_em desc);

-- ---------------------------------------------------------------------
-- 3. Funções auxiliares (internas, prefixo _ ; ninguém de fora executa)
-- ---------------------------------------------------------------------

-- Papel de quem está logado. Usada nas policies.
create function public.papel_atual() returns public.papel
language sql stable security definer set search_path = '' as $$
  select v.papel from public.voluntarios v where v.id = auth.uid()
$$;

-- Sessão com 2º fator (TOTP) confirmado. Moderador/admin SEM 2FA = só voluntário.
create function public.sessao_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
$$;

create function public.e_moderador() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_atual() in ('moderador','admin'), false) and public.sessao_aal2()
$$;

create function public.e_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.papel_atual() = 'admin', false) and public.sessao_aal2()
$$;

create function public.e_voluntario() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.voluntarios v where v.id = auth.uid())
$$;

-- Escolhe a chave certa da versão do registro. A chave chega do servidor
-- num jsonb {"1":"...","2":"..."} e morre no fim da transação.
create function public._chave(p_chaves jsonb, p_versao smallint) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := p_chaves ->> p_versao::text;
begin
  if v is null or char_length(v) < 32 then
    raise exception 'chave de criptografia ausente para a versão %', p_versao using errcode = '28000';
  end if;
  return v;
end $$;

create function public._cifrar(p_texto text, p_chave text) returns bytea
language sql volatile set search_path = '' as $$
  select case when p_texto is null or btrim(p_texto) = '' then null
              else extensions.pgp_sym_encrypt(p_texto, p_chave, 'cipher-algo=aes256, compress-algo=0')
         end
$$;

create function public._decifrar(p_dado bytea, p_chave text) returns text
language sql immutable set search_path = '' as $$
  select case when p_dado is null then null else extensions.pgp_sym_decrypt(p_dado, p_chave) end
$$;

-- Desloca o ponto 200–500 m numa direção aleatória (aleatoriedade criptográfica).
-- É calculado UMA vez, na criação. Se fosse recalculado a cada leitura, um
-- atacante tiraria a média de várias leituras e acharia a casa.
create function public._borrar_ponto(p_lat double precision, p_lng double precision)
returns extensions.geography
language plpgsql volatile set search_path = '' as $$
declare
  r bytea := extensions.gen_random_bytes(4);
  dist double precision := 200 + ((get_byte(r,0) * 256 + get_byte(r,1))::double precision / 65535.0) * 300;
  azim double precision := ((get_byte(r,2) * 256 + get_byte(r,3))::double precision / 65535.0) * 2 * pi();
begin
  return extensions.st_project(
    extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
    dist, azim);
end $$;

create function public._codigo_4_digitos() returns text
language sql volatile set search_path = '' as $$
  select lpad((((get_byte(b,0) * 256 + get_byte(b,1)) % 10000))::text, 4, '0')
  from (select extensions.gen_random_bytes(2) as b) x
$$;

create function public._auditar(p_ator uuid, p_acao text, p_tabela text, p_alvo uuid, p_detalhe jsonb default '{}')
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.log_auditoria(ator, ator_papel, acao, alvo_tabela, alvo_id, detalhe)
  values (p_ator, (select papel::text from public.voluntarios where id = p_ator), p_acao, p_tabela, p_alvo, coalesce(p_detalhe,'{}'));
$$;

-- Apaga os dados pessoais de um pedido (LGPD). Mantém só o que é estatística.
create function public._apagar_pii(p_pedido uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_foto uuid;
begin
  select foto_id into v_foto from public.pedidos_ajuda where id = p_pedido;
  if v_foto is not null then
    insert into public.fotos_para_apagar(foto_id) values (v_foto) on conflict do nothing;
  end if;
  update public.pedidos_ajuda set
    nome_cifrado = null, telefone_cifrado = null, endereco_cifrado = null,
    coords_cifradas = null, descricao_cifrada = null, vulneraveis_cifrado = null,
    codigo_cifrado = null, foto_id = null,
    telefone_hash = 'apagado', token_gestao_hash = 'apagado:' || id::text,
    dados_apagados_em = now()
  where id = p_pedido and dados_apagados_em is null;
end $$;

-- ---------------------------------------------------------------------
-- 4. Gatilhos
-- ---------------------------------------------------------------------

-- Cria o "crachá" assim que alguém se cadastra no Auth. Sempre como voluntário
-- NÃO verificado: ninguém nasce moderador.
create function public._novo_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.voluntarios(id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public._novo_usuario();

-- Proteção contra "promoção por acidente": só funções do servidor (que rodam
-- como postgres) mudam papel/verificação/telefone. Um UPDATE vindo do navegador
-- nesses campos é recusado, mesmo que alguém esqueça a restrição de coluna.
create function public._proteger_voluntario() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') and (
       new.papel is distinct from old.papel
    or new.verificado is distinct from old.verificado
    or new.verificado_por is distinct from old.verificado_por
    or new.telefone_cifrado is distinct from old.telefone_cifrado
    or new.telefone_hash is distinct from old.telefone_hash
    or new.id is distinct from old.id) then
    raise exception 'campo protegido' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger proteger_voluntario before update on public.voluntarios
  for each row execute function public._proteger_voluntario();

create function public._tocar_atualizado() returns trigger
language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end $$;
create trigger tocar_pedido before update on public.pedidos_ajuda
  for each row execute function public._tocar_atualizado();
create trigger tocar_abrigo before update on public.abrigos
  for each row execute function public._tocar_atualizado();
create trigger tocar_ponto before update on public.pontos_doacao
  for each row execute function public._tocar_atualizado();

-- Mantém pedidos_mapa (sem dado pessoal) em dia.
create function public._sincronizar_mapa() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Pedido encerrado que não mudou de status (ex.: purga LGPD) não volta ao mapa.
  if tg_op = 'UPDATE' and new.status = old.status
     and new.status in ('concluido','expirado','cancelado','removido') then
    return null;
  end if;
  insert into public.pedidos_mapa as m
    (id, tipo, urgencia, pessoas, tem_vulneravel, cidade, lat, lng, status,
     aguardando_desde, expira_em, denunciado, atualizado_em)
  values
    (new.id, new.tipo, new.urgencia, new.pessoas, new.tem_vulneravel, new.cidade,
     extensions.st_y(new.local_borrado::extensions.geometry),
     extensions.st_x(new.local_borrado::extensions.geometry),
     new.status, new.aguardando_desde, new.expira_em, new.denuncias_pendentes > 0, now())
  on conflict (id) do update set
     status = excluded.status, expira_em = excluded.expira_em,
     denunciado = excluded.denunciado, urgencia = excluded.urgencia,
     pessoas = excluded.pessoas, atualizado_em = now();
  return null;
end $$;
create trigger sincronizar_mapa after insert or update on public.pedidos_ajuda
  for each row execute function public._sincronizar_mapa();

-- Auditoria automática de quem mexe em notícias, abrigos, pontos e bloqueios.
create function public._auditar_alteracao() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  v_id := case when tg_op = 'DELETE' then old.id else new.id end;
  perform public._auditar(auth.uid(), lower(tg_op) || '_' || tg_table_name, tg_table_name, v_id,
    case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return null;
end $$;
create trigger auditar_noticias  after insert or update or delete on public.noticias
  for each row execute function public._auditar_alteracao();
create trigger auditar_abrigos   after insert or update or delete on public.abrigos
  for each row execute function public._auditar_alteracao();
create trigger auditar_pontos    after insert or update or delete on public.pontos_doacao
  for each row execute function public._auditar_alteracao();
create trigger auditar_bloqueios after insert or update or delete on public.bloqueios_via
  for each row execute function public._auditar_alteracao();

-- O log só cresce. UPDATE nunca; DELETE só pela limpeza automática.
create function public._log_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('app.purga_log', true), '') = 'sim' then
    return old;
  end if;
  raise exception 'log_auditoria é somente-inclusão' using errcode = '42501';
end $$;
create trigger log_imutavel before update or delete on public.log_auditoria
  for each row execute function public._log_imutavel();

-- ---------------------------------------------------------------------
-- 5. Funções de negócio
--    (A) só service_role (servidor Next.js): recebem a chave de criptografia
--    (B) authenticated: usam auth.uid(), nunca recebem chave
-- ---------------------------------------------------------------------

-- (A) Limite de requisições. Devolve true se ainda cabe.
create function public.rl_consumir(p_chave text, p_limite integer, p_janela_seg integer)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_janela timestamptz := to_timestamp(floor(extract(epoch from now()) / p_janela_seg) * p_janela_seg);
  v_cont integer;
begin
  insert into public.limites_taxa(chave, janela, contador) values (p_chave, v_janela, 1)
  on conflict (chave, janela) do update set contador = public.limites_taxa.contador + 1
  returning contador into v_cont;
  return v_cont <= p_limite;
end $$;

-- (A) Cria o pedido. Cifra tudo que identifica a vítima e borra o ponto.
create function public.criar_pedido(
  p_id_cliente uuid, p_token_hash text,
  p_tipo public.tipo_ajuda, p_urgencia public.urgencia, p_pessoas integer,
  p_tem_vulneravel boolean, p_vulneraveis text, p_cidade text,
  p_lat double precision, p_lng double precision,
  p_endereco text, p_nome text, p_telefone text, p_telefone_hash text,
  p_descricao text, p_foto_id uuid,
  p_chave text, p_chave_versao smallint)
returns table (id uuid, codigo text, ja_existia boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_exist public.pedidos_ajuda;
  v_codigo text;
  v_id uuid;
begin
  -- Reenvio da fila offline: devolve o mesmo pedido, não cria outro.
  select * into v_exist from public.pedidos_ajuda pa where pa.id_cliente = p_id_cliente;
  if found then
    if v_exist.token_gestao_hash <> p_token_hash then
      raise exception 'conflito de identificador' using errcode = '23505';
    end if;
    return query select v_exist.id,
      case when v_exist.chave_versao = p_chave_versao then public._decifrar(v_exist.codigo_cifrado, p_chave) end,
      true;
    return;
  end if;

  -- Defesa em profundidade (o servidor já validou com Zod).
  if p_lat not between -26 and -16 or p_lng not between -60 and -49 then
    raise exception 'localização fora da área atendida' using errcode = '22023';
  end if;
  if char_length(coalesce(p_telefone,'')) not between 10 and 13 then
    raise exception 'telefone inválido' using errcode = '22023';
  end if;
  if char_length(p_chave) < 32 then
    raise exception 'chave fraca' using errcode = '28000';
  end if;

  v_codigo := public._codigo_4_digitos();

  insert into public.pedidos_ajuda (
    id_cliente, token_gestao_hash, tipo, urgencia, pessoas, tem_vulneravel, cidade,
    local_borrado, foto_id,
    nome_cifrado, telefone_cifrado, endereco_cifrado, coords_cifradas,
    descricao_cifrada, vulneraveis_cifrado, codigo_cifrado,
    chave_versao, telefone_hash)
  values (
    p_id_cliente, p_token_hash, p_tipo,
    case when p_tipo = 'resgate' then 'alta'::public.urgencia else p_urgencia end,
    p_pessoas, p_tem_vulneravel, btrim(p_cidade),
    public._borrar_ponto(p_lat, p_lng), p_foto_id,
    public._cifrar(p_nome, p_chave),
    public._cifrar(p_telefone, p_chave),
    public._cifrar(p_endereco, p_chave),
    public._cifrar(p_lat::text || ',' || p_lng::text, p_chave),
    public._cifrar(p_descricao, p_chave),
    public._cifrar(p_vulneraveis, p_chave),
    public._cifrar(v_codigo, p_chave),
    p_chave_versao, p_telefone_hash)
  returning pedidos_ajuda.id into v_id;

  perform public._auditar(null, 'pedido_criado', 'pedidos_ajuda', v_id,
    jsonb_build_object('tipo', p_tipo, 'cidade', p_cidade));
  return query select v_id, v_codigo, false;
end $$;

-- (A) Quantos pedidos ativos este telefone já tem (anti-spam, sem decifrar).
create function public.pedidos_ativos_do_telefone(p_telefone_hash text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.pedidos_ajuda
  where telefone_hash = p_telefone_hash
    and status in ('aberto','em_atendimento','aguardando_confirmacao')
$$;

-- (B) "Vou ajudar": trava o pedido para este voluntário.
create function public.aceitar_pedido(p_pedido uuid)
returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_vol   public.voluntarios;
  v_ped   public.pedidos_ajuda;
  v_n     integer;
  v_prazo timestamptz := now() + interval '2 hours';
begin
  if v_uid is null then raise exception 'faça login' using errcode = '28000'; end if;

  select * into v_vol from public.voluntarios where id = v_uid;
  if not found or not v_vol.verificado then
    raise exception 'seu cadastro ainda não foi verificado por um moderador' using errcode = '42501';
  end if;

  select count(*) into v_n from public.aceites where voluntario_id = v_uid and encerrado_em is null;
  if v_n >= 2 then
    raise exception 'termine seus 2 atendimentos abertos antes de aceitar outro' using errcode = 'P0001';
  end if;

  -- Contra "colecionar endereços": no máximo 8 aceites por 24 h.
  select count(*) into v_n from public.aceites where voluntario_id = v_uid and aceito_em > now() - interval '24 hours';
  if v_n >= 8 then
    raise exception 'limite de aceites por dia atingido; fale com a moderação' using errcode = 'P0001';
  end if;

  -- FOR UPDATE: quem chegar segundo espera o primeiro terminar e então vê status <> aberto.
  select * into v_ped from public.pedidos_ajuda where id = p_pedido for update;
  if not found then raise exception 'pedido não encontrado' using errcode = 'P0002'; end if;
  if v_ped.status <> 'aberto' then
    raise exception 'outra pessoa já está atendendo este pedido' using errcode = 'P0001';
  end if;
  if v_ped.expira_em < now() then
    raise exception 'pedido expirado' using errcode = 'P0001';
  end if;

  insert into public.aceites(pedido_id, voluntario_id, prazo_ate) values (p_pedido, v_uid, v_prazo);
  update public.pedidos_ajuda set status = 'em_atendimento' where id = p_pedido;
  perform public._auditar(v_uid, 'aceitou_pedido', 'pedidos_ajuda', p_pedido);
  return v_prazo;
end $$;

-- (B) Desistir: o pedido volta para a fila mantendo o tempo de espera original
-- (por isso o alerta volta a crescer de onde parou).
create function public.desistir_pedido(p_pedido uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_aceite uuid;
begin
  select id into v_aceite from public.aceites
   where pedido_id = p_pedido and voluntario_id = v_uid and encerrado_em is null for update;
  if not found then raise exception 'você não está atendendo este pedido' using errcode = '42501'; end if;
  update public.aceites set encerrado_em = now(), motivo = 'desistiu' where id = v_aceite;
  update public.pedidos_ajuda
     set status = 'aberto', expira_em = greatest(expira_em, now() + interval '6 hours')
   where id = p_pedido and status = 'em_atendimento';
  perform public._auditar(v_uid, 'desistiu_pedido', 'pedidos_ajuda', p_pedido);
end $$;

-- (B) "Ainda estou indo": +1 h, até 6 h no total desde o aceite.
create function public.estender_aceite(p_pedido uuid) returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_novo timestamptz;
begin
  update public.aceites
     set prazo_ate = least(prazo_ate + interval '1 hour', aceito_em + interval '6 hours')
   where pedido_id = p_pedido and voluntario_id = v_uid and encerrado_em is null
  returning prazo_ate into v_novo;
  if v_novo is null then raise exception 'você não está atendendo este pedido' using errcode = '42501'; end if;
  perform public._auditar(v_uid, 'estendeu_prazo', 'pedidos_ajuda', p_pedido);
  return v_novo;
end $$;

-- (A) Abre os dados sensíveis para o voluntário que aceitou. Decifra e audita
-- na MESMA transação: não existe leitura sem registro.
create function public.ler_pedido_sensivel(p_pedido uuid, p_voluntario uuid, p_chaves jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_ped public.pedidos_ajuda; v_ac public.aceites; v_ch text; v_ok boolean;
begin
  select verificado into v_ok from public.voluntarios where id = p_voluntario;
  if not coalesce(v_ok, false) then raise exception 'voluntário não verificado' using errcode = '42501'; end if;

  select * into v_ac from public.aceites
   where pedido_id = p_pedido and voluntario_id = p_voluntario and encerrado_em is null;
  if not found then raise exception 'sem aceite ativo' using errcode = '42501'; end if;

  select * into v_ped from public.pedidos_ajuda where id = p_pedido;
  if v_ped.dados_apagados_em is not null then raise exception 'dados apagados' using errcode = 'P0002'; end if;

  v_ch := public._chave(p_chaves, v_ped.chave_versao);
  perform public._auditar(p_voluntario, 'leu_dados_sensiveis', 'pedidos_ajuda', p_pedido);

  return jsonb_build_object(
    'id', v_ped.id, 'tipo', v_ped.tipo, 'urgencia', v_ped.urgencia, 'pessoas', v_ped.pessoas,
    'cidade', v_ped.cidade, 'status', v_ped.status,
    'tem_vulneravel', v_ped.tem_vulneravel,
    'aguardando_desde', v_ped.aguardando_desde,
    'aceito_em', v_ac.aceito_em, 'prazo_ate', v_ac.prazo_ate,
    'tem_foto', v_ped.foto_id is not null,
    'nome',        public._decifrar(v_ped.nome_cifrado, v_ch),
    'telefone',    public._decifrar(v_ped.telefone_cifrado, v_ch),
    'endereco',    public._decifrar(v_ped.endereco_cifrado, v_ch),
    'coords',      public._decifrar(v_ped.coords_cifradas, v_ch),
    'descricao',   public._decifrar(v_ped.descricao_cifrada, v_ch),
    'vulneraveis', public._decifrar(v_ped.vulneraveis_cifrado, v_ch)
    -- o código de confirmação NUNCA vai para o voluntário: é a prova da vítima.
  );
end $$;

-- (A) Id da foto para o servidor baixar e decifrar (também auditado).
create function public.foto_do_pedido(p_pedido uuid, p_voluntario uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v_foto uuid;
begin
  if not exists (select 1 from public.aceites a join public.voluntarios v on v.id = a.voluntario_id
                  where a.pedido_id = p_pedido and a.voluntario_id = p_voluntario
                    and a.encerrado_em is null and v.verificado) then
    raise exception 'sem aceite ativo' using errcode = '42501';
  end if;
  select foto_id into v_foto from public.pedidos_ajuda where id = p_pedido and dados_apagados_em is null;
  perform public._auditar(p_voluntario, 'viu_foto', 'pedidos_ajuda', p_pedido);
  return v_foto;
end $$;

-- (A) "Entreguei". Com o código certo, fecha. Sem código, espera a vítima.
create function public.marcar_entregue(p_pedido uuid, p_voluntario uuid, p_codigo text, p_chaves jsonb)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_ped public.pedidos_ajuda; v_ac uuid;
begin
  select id into v_ac from public.aceites
   where pedido_id = p_pedido and voluntario_id = p_voluntario and encerrado_em is null for update;
  if not found then raise exception 'sem aceite ativo' using errcode = '42501'; end if;
  select * into v_ped from public.pedidos_ajuda where id = p_pedido for update;

  if p_codigo is not null and p_codigo <> '' then
    if v_ped.tentativas_codigo >= 5 then
      perform public._auditar(p_voluntario, 'codigo_bloqueado', 'pedidos_ajuda', p_pedido);
      return 'bloqueado';
    end if;
    if public._decifrar(v_ped.codigo_cifrado, public._chave(p_chaves, v_ped.chave_versao)) = p_codigo then
      update public.aceites set encerrado_em = now(), motivo = 'entregue' where id = v_ac;
      update public.pedidos_ajuda set status = 'concluido', concluido_em = now() where id = p_pedido;
      perform public._auditar(p_voluntario, 'entrega_confirmada_codigo', 'pedidos_ajuda', p_pedido);
      return 'concluido';
    end if;
    update public.pedidos_ajuda set tentativas_codigo = tentativas_codigo + 1 where id = p_pedido;
    perform public._auditar(p_voluntario, 'codigo_errado', 'pedidos_ajuda', p_pedido);
    return 'codigo_errado';
  end if;

  update public.aceites set encerrado_em = now(), motivo = 'aguardando_vitima' where id = v_ac;
  update public.pedidos_ajuda set status = 'aguardando_confirmacao' where id = p_pedido;
  perform public._auditar(p_voluntario, 'marcou_entregue_sem_codigo', 'pedidos_ajuda', p_pedido);
  return 'aguardando_confirmacao';
end $$;

-- (A) Ações da vítima com o token que só ela tem (sem conta, sem senha).
create function public.gestao_pedido(p_token_hash text, p_acao text, p_chaves jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_ped public.pedidos_ajuda; v_foto uuid;
begin
  select * into v_ped from public.pedidos_ajuda where token_gestao_hash = p_token_hash for update;
  if not found then raise exception 'pedido não encontrado' using errcode = 'P0002'; end if;

  if p_acao = 'renovar' then
    if v_ped.status not in ('aberto','expirado') or v_ped.dados_apagados_em is not null
       or v_ped.criado_em < now() - interval '7 days' then
      raise exception 'não dá para renovar este pedido' using errcode = 'P0001';
    end if;
    update public.pedidos_ajuda set status = 'aberto', expira_em = now() + interval '24 hours',
           renovado_em = now() where id = v_ped.id;

  elsif p_acao = 'recebi' then
    if v_ped.status not in ('em_atendimento','aguardando_confirmacao') then
      raise exception 'ninguém marcou atendimento neste pedido' using errcode = 'P0001';
    end if;
    update public.aceites set encerrado_em = now(), motivo = 'entregue'
     where pedido_id = v_ped.id and encerrado_em is null;
    update public.pedidos_ajuda set status = 'concluido', concluido_em = now() where id = v_ped.id;

  elsif p_acao = 'cancelar' then
    update public.aceites set encerrado_em = now(), motivo = 'pedido_cancelado'
     where pedido_id = v_ped.id and encerrado_em is null;
    update public.pedidos_ajuda set status = 'cancelado', concluido_em = now()
     where id = v_ped.id and status not in ('concluido','removido');

  elsif p_acao = 'apagar' then
    update public.aceites set encerrado_em = now(), motivo = 'pedido_cancelado'
     where pedido_id = v_ped.id and encerrado_em is null;
    update public.pedidos_ajuda set status = 'cancelado', concluido_em = coalesce(concluido_em, now())
     where id = v_ped.id and status not in ('concluido','removido','cancelado','expirado');
    v_foto := v_ped.foto_id;
    perform public._apagar_pii(v_ped.id);
    perform public._auditar(null, 'vitima_apagou_dados', 'pedidos_ajuda', v_ped.id);
    return jsonb_build_object('status', 'apagado', 'foto_id', v_foto);

  elsif p_acao <> 'status' then
    raise exception 'ação inválida' using errcode = '22023';
  end if;

  if p_acao <> 'status' then
    perform public._auditar(null, 'vitima_' || p_acao, 'pedidos_ajuda', v_ped.id);
  end if;

  select * into v_ped from public.pedidos_ajuda where id = v_ped.id;
  return jsonb_build_object(
    'id', v_ped.id, 'status', v_ped.status, 'tipo', v_ped.tipo, 'cidade', v_ped.cidade,
    'expira_em', v_ped.expira_em, 'criado_em', v_ped.criado_em,
    'codigo', case when v_ped.dados_apagados_em is null
                   then public._decifrar(v_ped.codigo_cifrado, public._chave(p_chaves, v_ped.chave_versao)) end);
end $$;

-- (A) Denúncia de pedido falso.
create function public.registrar_denuncia(p_pedido uuid, p_motivo public.motivo_denuncia, p_origem_hash text)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.denuncias(pedido_id, motivo, origem_hash) values (p_pedido, p_motivo, p_origem_hash)
  on conflict (pedido_id, origem_hash) do nothing;
  if not found then return false; end if;
  update public.pedidos_ajuda set denuncias_pendentes = denuncias_pendentes + 1 where id = p_pedido;
  return true;
end $$;
-- OPINIÃO: denúncia NÃO tira o pedido do mapa sozinha. Se tirasse, um golpista
-- com 3 celulares apagaria um pedido verdadeiro. Ela marca "denunciado" e quem
-- decide é o moderador.

-- (B) Moderação de pedido.
create function public.moderar_pedido(p_pedido uuid, p_decisao text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if not public.e_moderador() then raise exception 'só moderador' using errcode = '42501'; end if;
  if p_decisao not in ('mantido','removido') then raise exception 'decisão inválida' using errcode = '22023'; end if;
  update public.denuncias set resolvida_em = now(), resolvida_por = v_uid, decisao = p_decisao
   where pedido_id = p_pedido and resolvida_em is null;
  if p_decisao = 'removido' then
    update public.aceites set encerrado_em = now(), motivo = 'moderacao'
     where pedido_id = p_pedido and encerrado_em is null;
    update public.pedidos_ajuda set status = 'removido', denuncias_pendentes = 0, concluido_em = now()
     where id = p_pedido;
  else
    update public.pedidos_ajuda set denuncias_pendentes = 0 where id = p_pedido;
  end if;
  perform public._auditar(v_uid, 'moderou_pedido_' || p_decisao, 'pedidos_ajuda', p_pedido);
end $$;

-- (B) Moderador confirma que ligou para o voluntário e o telefone é dele.
create function public.verificar_voluntario(p_voluntario uuid, p_verificado boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if not public.e_moderador() then raise exception 'só moderador' using errcode = '42501'; end if;
  if p_voluntario = v_uid then raise exception 'ninguém verifica a si mesmo' using errcode = '42501'; end if;
  if p_verificado and not exists (select 1 from public.voluntarios where id = p_voluntario and telefone_cifrado is not null) then
    raise exception 'voluntário sem telefone cadastrado' using errcode = 'P0001';
  end if;
  update public.voluntarios set verificado = p_verificado,
         verificado_por = case when p_verificado then v_uid end,
         verificado_em  = case when p_verificado then now() end
   where id = p_voluntario;
  perform public._auditar(v_uid, case when p_verificado then 'verificou_voluntario' else 'revogou_voluntario' end,
                          'voluntarios', p_voluntario);
end $$;

-- (B) Só admin muda papel. Nunca o próprio.
create function public.definir_papel(p_voluntario uuid, p_papel public.papel) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if not public.e_admin() then raise exception 'só admin' using errcode = '42501'; end if;
  if p_voluntario = v_uid then raise exception 'ninguém muda o próprio papel' using errcode = '42501'; end if;
  update public.voluntarios set papel = p_papel where id = p_voluntario;
  perform public._auditar(v_uid, 'definiu_papel', 'voluntarios', p_voluntario, jsonb_build_object('papel', p_papel));
end $$;

-- (A) Voluntário cadastra/troca o telefone (cifrado). Trocar telefone tira a verificação.
create function public.definir_telefone_voluntario(p_voluntario uuid, p_telefone text, p_hash text,
                                                   p_chave text, p_chave_versao smallint) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.voluntarios set
    telefone_cifrado = public._cifrar(p_telefone, p_chave), telefone_hash = p_hash,
    chave_versao = p_chave_versao,
    verificado = case when telefone_hash is distinct from p_hash then false else verificado end
  where id = p_voluntario;
  perform public._auditar(p_voluntario, 'definiu_telefone', 'voluntarios', p_voluntario);
end $$;

-- (A) Moderador vê o telefone do voluntário para ligar e verificar (auditado).
create function public.ler_telefone_voluntario(p_moderador uuid, p_voluntario uuid, p_chaves jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v public.voluntarios;
begin
  if not exists (select 1 from public.voluntarios where id = p_moderador and papel in ('moderador','admin')) then
    raise exception 'só moderador' using errcode = '42501';
  end if;
  select * into v from public.voluntarios where id = p_voluntario;
  if v.telefone_cifrado is null then return null; end if;
  perform public._auditar(p_moderador, 'leu_telefone_voluntario', 'voluntarios', p_voluntario);
  return public._decifrar(v.telefone_cifrado, public._chave(p_chaves, v.chave_versao));
end $$;

-- Bloqueios a até 300 m de uma rota (GeoJSON LineString). Dado público.
create function public.bloqueios_na_rota(p_rota_geojson text)
returns setof public.bloqueios_via
language sql stable security definer set search_path = '' as $$
  select b.* from public.bloqueios_via b
  where b.expira_em > now()
    and extensions.st_dwithin(
          extensions.st_setsrid(extensions.st_makepoint(b.lng, b.lat), 4326)::extensions.geography,
          extensions.st_setsrid(extensions.st_geomfromgeojson(p_rota_geojson), 4326)::extensions.geography,
          300)
$$;

-- (A) Rotação de chave: recifra um lote de registros da versão antiga para a nova.
-- Rode em lotes até devolver 0. Ver docs/ENTREGA.md, seção "Rotação de chave".
create function public.recifrar_lote(p_chave_antiga text, p_versao_antiga smallint,
                                     p_chave_nova text, p_versao_nova smallint, p_limite integer default 200)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  with lote as (
    select id from public.pedidos_ajuda
     where chave_versao = p_versao_antiga and dados_apagados_em is null
     limit p_limite for update skip locked)
  update public.pedidos_ajuda p set
    nome_cifrado        = public._cifrar(public._decifrar(nome_cifrado, p_chave_antiga), p_chave_nova),
    telefone_cifrado    = public._cifrar(public._decifrar(telefone_cifrado, p_chave_antiga), p_chave_nova),
    endereco_cifrado    = public._cifrar(public._decifrar(endereco_cifrado, p_chave_antiga), p_chave_nova),
    coords_cifradas     = public._cifrar(public._decifrar(coords_cifradas, p_chave_antiga), p_chave_nova),
    descricao_cifrada   = public._cifrar(public._decifrar(descricao_cifrada, p_chave_antiga), p_chave_nova),
    vulneraveis_cifrado = public._cifrar(public._decifrar(vulneraveis_cifrado, p_chave_antiga), p_chave_nova),
    codigo_cifrado      = public._cifrar(public._decifrar(codigo_cifrado, p_chave_antiga), p_chave_nova),
    chave_versao        = p_versao_nova
  from lote where p.id = lote.id;
  get diagnostics n = row_count;

  with lote as (
    select id from public.voluntarios
     where chave_versao = p_versao_antiga and telefone_cifrado is not null
     limit p_limite for update skip locked)
  update public.voluntarios v set
    telefone_cifrado = public._cifrar(public._decifrar(telefone_cifrado, p_chave_antiga), p_chave_nova),
    chave_versao = p_versao_nova
  from lote where v.id = lote.id;

  perform public._auditar(null, 'rotacao_chave_lote', 'pedidos_ajuda', null,
    jsonb_build_object('de', p_versao_antiga, 'para', p_versao_nova, 'pedidos', n));
  return n;
end $$;

-- (A) Fila de fotos a apagar do Storage (o servidor esvazia).
create function public.pegar_fotos_para_apagar(p_limite integer default 100) returns setof uuid
language sql volatile security definer set search_path = '' as $$
  delete from public.fotos_para_apagar
   where foto_id in (select foto_id from public.fotos_para_apagar order by criado_em limit p_limite)
  returning foto_id
$$;

-- Manutenção automática (pg_cron chama a cada 5 min).
create function public.manutencao_periodica() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r record; n_aceites int := 0; n_exp int := 0; n_purga int := 0;
begin
  -- 1) Voluntário "sumiu": prazo do aceite venceu -> pedido volta para a fila.
  for r in
    update public.aceites set encerrado_em = now(), motivo = 'expirou'
     where encerrado_em is null and prazo_ate < now()
    returning pedido_id, voluntario_id
  loop
    update public.pedidos_ajuda set status = 'aberto', expira_em = greatest(expira_em, now() + interval '6 hours')
     where id = r.pedido_id and status = 'em_atendimento';
    perform public._auditar(r.voluntario_id, 'aceite_expirou', 'pedidos_ajuda', r.pedido_id);
    n_aceites := n_aceites + 1;
  end loop;

  -- 2) Pedido aberto há 24 h sem renovação -> expira (a vítima renova com 1 toque).
  update public.pedidos_ajuda set status = 'expirado'
   where status = 'aberto' and expira_em < now();
  get diagnostics n_exp = row_count;

  -- 3) Entregue sem confirmação da vítima por 72 h -> expirado (NÃO conta como concluído).
  update public.pedidos_ajuda set status = 'expirado'
   where status = 'aguardando_confirmacao' and atualizado_em < now() - interval '72 hours';

  -- 4) LGPD: 30 dias depois do fim, apaga os dados pessoais.
  for r in
    select id from public.pedidos_ajuda
     where dados_apagados_em is null
       and status in ('concluido','expirado','cancelado','removido')
       and coalesce(concluido_em, atualizado_em) < now() - interval '30 days'
     limit 500
  loop
    perform public._apagar_pii(r.id);
    n_purga := n_purga + 1;
  end loop;

  -- 5) Faxina.
  delete from public.pedidos_mapa
   where status in ('concluido','expirado','cancelado','removido') and atualizado_em < now() - interval '1 day';
  delete from public.limites_taxa where janela < now() - interval '2 days';
  perform set_config('app.purga_log', 'sim', true);
  delete from public.log_auditoria where criado_em < now() - interval '180 days';
  perform set_config('app.purga_log', 'nao', true);

  return jsonb_build_object('aceites_expirados', n_aceites, 'pedidos_expirados', n_exp, 'purgados', n_purga);
end $$;

-- ---------------------------------------------------------------------
-- 6. Visão pública: só dado borrado, sem telefone, sem nome, sem endereço.
--    security_invoker = false de propósito: a visão roda como dona e expõe
--    SOMENTE estas colunas; anon não tem acesso nenhum à tabela de baixo.
-- ---------------------------------------------------------------------
create view public.vw_pedidos_publicos with (security_invoker = false) as
  select id, tipo, urgencia, pessoas, tem_vulneravel, cidade,
         round(lat::numeric, 4)::double precision as lat,
         round(lng::numeric, 4)::double precision as lng,
         status, aguardando_desde, expira_em, denunciado
    from public.pedidos_mapa
   where status in ('aberto','em_atendimento','aguardando_confirmacao');

-- ---------------------------------------------------------------------
-- 7. RLS — ligada em TODAS as tabelas
-- ---------------------------------------------------------------------
alter table public.voluntarios        enable row level security;
alter table public.pedidos_ajuda      enable row level security;
alter table public.pedidos_mapa       enable row level security;
alter table public.aceites            enable row level security;
alter table public.abrigos            enable row level security;
alter table public.pontos_doacao      enable row level security;
alter table public.bloqueios_via      enable row level security;
alter table public.noticias           enable row level security;
alter table public.denuncias          enable row level security;
alter table public.log_auditoria      enable row level security;
alter table public.limites_taxa       enable row level security;
alter table public.fotos_para_apagar  enable row level security;

-- pedidos_ajuda, limites_taxa, fotos_para_apagar: NENHUMA policy.
-- Sem policy + RLS ligada = ninguém (fora a service_role do servidor) lê ou escreve.

-- voluntarios
create policy vol_le_o_proprio on public.voluntarios for select to authenticated
  using (id = (select auth.uid()) or public.e_moderador());
create policy vol_edita_o_proprio on public.voluntarios for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- pedidos_mapa (sem dado pessoal): voluntário logado lê; é o que alimenta o Realtime.
create policy mapa_voluntario_le on public.pedidos_mapa for select to authenticated
  using (public.e_voluntario());

-- aceites: cada um vê os seus; moderador vê todos.
create policy aceites_le_os_seus on public.aceites for select to authenticated
  using (voluntario_id = (select auth.uid()) or public.e_moderador());

-- abrigos / pontos: todo mundo lê os ativos; moderador escreve.
create policy abrigos_le on public.abrigos for select to anon, authenticated using (ativo or public.e_moderador());
create policy abrigos_mod_ins on public.abrigos for insert to authenticated with check (public.e_moderador());
create policy abrigos_mod_upd on public.abrigos for update to authenticated using (public.e_moderador()) with check (public.e_moderador());
create policy abrigos_mod_del on public.abrigos for delete to authenticated using (public.e_admin());

create policy pontos_le on public.pontos_doacao for select to anon, authenticated using (ativo or public.e_moderador());
create policy pontos_mod_ins on public.pontos_doacao for insert to authenticated with check (public.e_moderador());
create policy pontos_mod_upd on public.pontos_doacao for update to authenticated using (public.e_moderador()) with check (public.e_moderador());
create policy pontos_mod_del on public.pontos_doacao for delete to authenticated using (public.e_admin());

-- bloqueios / notícias: todo mundo lê o que não venceu; moderador publica como ele mesmo.
create policy bloq_le on public.bloqueios_via for select to anon, authenticated
  using (expira_em > now() or public.e_moderador());
create policy bloq_mod_ins on public.bloqueios_via for insert to authenticated
  with check (public.e_moderador() and publicado_por = (select auth.uid()));
create policy bloq_mod_upd on public.bloqueios_via for update to authenticated
  using (public.e_moderador()) with check (public.e_moderador());
create policy bloq_mod_del on public.bloqueios_via for delete to authenticated using (public.e_moderador());

create policy noticias_le on public.noticias for select to anon, authenticated
  using (expira_em > now() or public.e_moderador());
create policy noticias_mod_ins on public.noticias for insert to authenticated
  with check (public.e_moderador() and publicada_por = (select auth.uid()));
create policy noticias_mod_upd on public.noticias for update to authenticated
  using (public.e_moderador()) with check (public.e_moderador());
create policy noticias_mod_del on public.noticias for delete to authenticated using (public.e_moderador());

-- denúncias: só moderação lê. Ninguém insere direto (vai pelo servidor).
create policy denuncias_mod_le on public.denuncias for select to authenticated using (public.e_moderador());

-- log: só admin lê. Ninguém insere direto (só funções/gatilhos).
create policy log_admin_le on public.log_auditoria for select to authenticated using (public.e_admin());

-- ---------------------------------------------------------------------
-- 8. Permissões (GRANT). O Supabase dá permissão ampla por padrão em
--    "public"; aqui tiramos TUDO e devolvemos só o necessário.
-- ---------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Leitura pública
grant select on public.vw_pedidos_publicos to anon, authenticated;
grant select on public.abrigos, public.pontos_doacao, public.bloqueios_via, public.noticias to anon, authenticated;

-- Voluntário logado
grant select on public.pedidos_mapa, public.aceites, public.denuncias, public.log_auditoria to authenticated;
grant select (id, nome, cidade, papel, verificado, verificado_em, criado_em) on public.voluntarios to authenticated;
grant update (nome, cidade) on public.voluntarios to authenticated;
grant insert, update, delete on public.noticias, public.bloqueios_via, public.abrigos, public.pontos_doacao to authenticated;

-- Funções usadas nas policies (precisam ser executáveis por quem consulta)
grant execute on function public.papel_atual(), public.sessao_aal2(), public.e_moderador(), public.e_admin(), public.e_voluntario()
  to anon, authenticated;

-- Ações do voluntário/moderador (usam auth.uid(), nunca recebem chave)
grant execute on function public.aceitar_pedido(uuid), public.desistir_pedido(uuid), public.estender_aceite(uuid),
  public.moderar_pedido(uuid, text), public.verificar_voluntario(uuid, boolean),
  public.definir_papel(uuid, public.papel), public.bloqueios_na_rota(text)
  to authenticated;

-- Tudo que recebe chave de criptografia: SÓ service_role (servidor).
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------
-- 9. Storage: bucket PRIVADO para fotos (bytes já chegam cifrados).
--    Sem policy em storage.objects para anon/authenticated = só o servidor acessa.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-pedidos', 'fotos-pedidos', false, 1048576, array['application/octet-stream'])
on conflict (id) do update set public = false;

-- ---------------------------------------------------------------------
-- 10. Realtime: só tabelas SEM dado pessoal entram na publicação.
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.pedidos_mapa, public.noticias, public.bloqueios_via;
