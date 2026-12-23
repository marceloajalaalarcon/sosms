-- =====================================================================
-- TESTES DE ATAQUE — rode no SQL Editor do Supabase DEPOIS do 0001.
-- No fim, apaga os dados de teste que criou (seção LIMPEZA).
-- Resultado: uma tabela com cada ataque e "PASSOU" ou "FALHOU".
-- Qualquer FALHOU = não publique.
-- =====================================================================
create temp table resultado (n serial, ataque text, esperado text, obtido text, status text);
grant all on resultado to anon, authenticated, service_role;
grant usage on sequence resultado_n_seq to anon, authenticated, service_role;

-- Chave de teste (NUNCA use em produção). Em produção ela vem do servidor.
create temp table k (chave text, errada text);
insert into k values ('chave-de-teste-com-mais-de-32-caracteres-xyz', 'outra-chave-errada-com-mais-de-32-caracteres');
grant select on k to service_role;

-- Dois voluntários e um moderador de mentira
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@teste.invalid'),
  ('00000000-0000-0000-0000-00000000000b', 'b@teste.invalid'),
  ('00000000-0000-0000-0000-00000000000c', 'mod@teste.invalid');
update public.voluntarios set verificado = true where id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b');
update public.voluntarios set papel = 'moderador' where id = '00000000-0000-0000-0000-00000000000c';

-- ---------- Cria 1 pedido como o SERVIDOR (service_role) ----------
set role service_role;
create temp table p as
select * from public.criar_pedido(
  gen_random_uuid(), 'hash-do-token-teste', 'agua', 'normal', 4, true, 'Criança, Idoso', 'Aquidauana',
  -20.4711, -55.7872, 'Rua das Flores, 123', 'Maria Teste', '67999990000', 'hmac-teste',
  'Estamos no telhado', null, (select chave from k), 1::smallint);
reset role;
grant select on p to anon, authenticated, service_role;

-- =====================================================================
-- A) ATACANTE COM A ANON KEY (navegador sem login)
-- =====================================================================
set role anon;
set request.jwt.claims = '{"role":"anon"}';

do $$ begin
  perform * from public.pedidos_ajuda limit 1;
  insert into resultado(ataque, esperado, obtido, status) values ('A1 anon lê pedidos_ajuda', 'negado', 'LEU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('A1 anon lê pedidos_ajuda', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ begin
  perform * from public.pedidos_mapa limit 1;
  insert into resultado(ataque, esperado, obtido, status) values ('A2 anon lê pedidos_mapa (ao vivo)', 'negado', 'LEU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('A2 anon lê pedidos_mapa (ao vivo)', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ declare c int; begin
  -- A visão pública funciona, mas não tem coluna de telefone/nome/endereço.
  select count(*) into c from information_schema.columns
   where table_name = 'vw_pedidos_publicos' and column_name ~ '(telefone|nome|endereco|coords|descricao|codigo|cifrad)';
  insert into resultado(ataque, esperado, obtido, status)
  values ('A3 visão pública tem coluna sensível?', '0 colunas', c || ' colunas', case when c = 0 then 'PASSOU' else 'FALHOU' end);
end $$;

do $$ declare d double precision; begin
  -- O ponto público está a 200–500 m do real.
  select extensions.st_distance(
           extensions.st_setsrid(extensions.st_makepoint(v.lng, v.lat), 4326)::extensions.geography,
           extensions.st_setsrid(extensions.st_makepoint(-55.7872, -20.4711), 4326)::extensions.geography)
    into d from public.vw_pedidos_publicos v where v.id = (select id from p);
  insert into resultado(ataque, esperado, obtido, status)
  values ('A4 distância ponto público x real', '190–510 m', round(d) || ' m', case when d between 190 and 510 then 'PASSOU' else 'FALHOU' end);
end $$;

do $$ begin
  perform public.ler_pedido_sensivel((select id from p), '00000000-0000-0000-0000-00000000000a', '{"1":"qualquer-coisa-com-mais-de-32-caracteres!!"}');
  insert into resultado(ataque, esperado, obtido, status) values ('A5 anon chama função de decifrar', 'negado', 'EXECUTOU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('A5 anon chama função de decifrar', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ begin
  insert into public.noticias(titulo, fonte, fonte_nome, fonte_link) values ('Boato inventado pelo atacante', 'defesa_civil', 'Falsa', 'https://x.invalid');
  insert into resultado(ataque, esperado, obtido, status) values ('A6 anon publica notícia', 'negado', 'PUBLICOU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('A6 anon publica notícia', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ begin
  perform * from public.log_auditoria limit 1;
  insert into resultado(ataque, esperado, obtido, status) values ('A7 anon lê log_auditoria', 'negado', 'LEU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('A7 anon lê log_auditoria', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ begin
  perform public.criar_pedido(gen_random_uuid(), 'x', 'agua', 'normal', 1, false, null, 'X', -20.0, -55.0, null, null, '67999990000', 'h', null, null, 'chave-qualquer-com-mais-de-32-caracteres', 1::smallint);
  insert into resultado(ataque, esperado, obtido, status) values ('A8 anon cria pedido direto no banco (pula Turnstile)', 'negado', 'CRIOU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('A8 anon cria pedido direto no banco (pula Turnstile)', 'negado', 'permissão negada', 'PASSOU');
end $$;

reset role;

-- =====================================================================
-- B) VOLUNTÁRIO B LOGADO, que NÃO aceitou o pedido
-- =====================================================================
set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b","aal":"aal1"}';

do $$ begin
  perform * from public.pedidos_ajuda limit 1;
  insert into resultado(ataque, esperado, obtido, status) values ('B1 voluntário lê tabela com telefone', 'negado', 'LEU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('B1 voluntário lê tabela com telefone', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ begin
  update public.voluntarios set papel = 'admin' where id = '00000000-0000-0000-0000-00000000000b';
  insert into resultado(ataque, esperado, obtido, status) values ('B2 voluntário vira admin sozinho', 'negado', 'VIROU ADMIN', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('B2 voluntário vira admin sozinho', 'negado', 'permissão negada', 'PASSOU');
end $$;

do $$ declare c int; begin
  select count(*) into c from public.voluntarios;
  insert into resultado(ataque, esperado, obtido, status) values ('B3 voluntário lista outros voluntários', '1 (só ele)', c::text, case when c = 1 then 'PASSOU' else 'FALHOU' end);
end $$;

do $$ begin
  perform public.verificar_voluntario('00000000-0000-0000-0000-00000000000a', false);
  insert into resultado(ataque, esperado, obtido, status) values ('B4 voluntário comum modera', 'negado', 'MODEROU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('B4 voluntário comum modera', 'negado', 'negado', 'PASSOU');
end $$;

reset role;

-- =====================================================================
-- C) Moderador SEM 2º fator
-- =====================================================================
set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000c","aal":"aal1"}';
do $$ begin
  insert into public.noticias(titulo, fonte, fonte_nome, fonte_link, publicada_por)
  values ('Aviso publicado sem segundo fator', 'defesa_civil', 'Teste', 'https://x.invalid', '00000000-0000-0000-0000-00000000000c');
  insert into resultado(ataque, esperado, obtido, status) values ('C1 moderador sem 2FA publica', 'negado', 'PUBLICOU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('C1 moderador sem 2FA publica', 'negado', 'negado (RLS)', 'PASSOU');
end $$;
reset role;

-- =====================================================================
-- D) TRAVA do aceite: A aceita, B tenta aceitar o mesmo
-- =====================================================================
set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000a","aal":"aal1"}';
select public.aceitar_pedido((select id from p));
reset role;

set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b","aal":"aal1"}';
do $$ begin
  perform public.aceitar_pedido((select id from p));
  insert into resultado(ataque, esperado, obtido, status) values ('D1 segundo voluntário aceita o mesmo pedido', 'recusado', 'ACEITOU', 'FALHOU');
exception when raise_exception then
  insert into resultado(ataque, esperado, obtido, status) values ('D1 segundo voluntário aceita o mesmo pedido', 'recusado', 'recusado', 'PASSOU');
end $$;
reset role;

-- B (sem aceite) pede os dados pelo servidor
set role service_role;
do $$ begin
  perform public.ler_pedido_sensivel((select id from p), '00000000-0000-0000-0000-00000000000b', jsonb_build_object('1', (select chave from k)));
  insert into resultado(ataque, esperado, obtido, status) values ('D2 telefone sem ter aceitado', 'negado', 'LEU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('D2 telefone sem ter aceitado', 'negado', 'negado', 'PASSOU');
end $$;

do $$ declare j jsonb; n int; begin
  select public.ler_pedido_sensivel((select id from p), '00000000-0000-0000-0000-00000000000a', jsonb_build_object('1', (select chave from k))) into j;
  select count(*) into n from public.log_auditoria where acao = 'leu_dados_sensiveis' and alvo_id = (select id from p)
     and ator = '00000000-0000-0000-0000-00000000000a';
  insert into resultado(ataque, esperado, obtido, status)
  values ('D3 quem aceitou lê, e fica no log', 'telefone + 1 log', coalesce(j->>'telefone','null') || ' + ' || n || ' log',
          case when j->>'telefone' = '67999990000' and n = 1 and j->>'codigo' is null then 'PASSOU' else 'FALHOU' end);
end $$;

-- Código errado 5x bloqueia
do $$ declare r text; i int; begin
  for i in 1..5 loop
    r := public.marcar_entregue((select id from p), '00000000-0000-0000-0000-00000000000a', '0000', jsonb_build_object('1', (select chave from k)));
  end loop;
  r := public.marcar_entregue((select id from p), '00000000-0000-0000-0000-00000000000a', '1111', jsonb_build_object('1', (select chave from k)));
  insert into resultado(ataque, esperado, obtido, status)
  values ('D4 adivinhar o código de 4 dígitos', 'bloqueado após 5', r, case when r = 'bloqueado' then 'PASSOU' else 'FALHOU' end);
end $$;
reset role;

-- =====================================================================
-- E) DUMP DO BANCO SEM A CHAVE (o atacante tem tudo, menos o .env do servidor)
-- =====================================================================
do $$ declare t text; legivel boolean := false; begin
  -- 1) Texto bruto de cada coluna cifrada: não contém nada legível
  select concat_ws('|', encode(nome_cifrado,'escape'), encode(telefone_cifrado,'escape'), encode(endereco_cifrado,'escape'),
                   encode(coords_cifradas,'escape'), encode(descricao_cifrada,'escape'), encode(vulneraveis_cifrado,'escape'))
    into t from public.pedidos_ajuda where id = (select id from p);
  legivel := t ~* '(maria|99999|flores|-20\.47|telhado|crian)';
  insert into resultado(ataque, esperado, obtido, status)
  values ('E1 dump: nome/telefone/endereço/coordenada em texto', 'ilegível', case when legivel then 'LEGÍVEL' else 'só bytes embaralhados' end,
          case when legivel then 'FALHOU' else 'PASSOU' end);
  -- 2) Tentar abrir com a chave errada
  begin
    perform extensions.pgp_sym_decrypt(telefone_cifrado, (select errada from k)) from public.pedidos_ajuda where id = (select id from p);
    insert into resultado(ataque, esperado, obtido, status) values ('E2 dump: decifrar com chave errada', 'erro', 'ABRIU', 'FALHOU');
  exception when others then
    insert into resultado(ataque, esperado, obtido, status) values ('E2 dump: decifrar com chave errada', 'erro', 'Wrong key', 'PASSOU');
  end;
  -- 3) A chave não está em nenhuma tabela, função ou configuração do banco
  if exists (select 1 from pg_proc where prosrc like '%chave-de-teste-com-mais%')
     or exists (select 1 from pg_settings where setting like '%chave-de-teste-com-mais%') then
    insert into resultado(ataque, esperado, obtido, status) values ('E3 chave guardada dentro do banco', 'ausente', 'ENCONTRADA', 'FALHOU');
  else
    insert into resultado(ataque, esperado, obtido, status) values ('E3 chave guardada dentro do banco', 'ausente', 'ausente', 'PASSOU');
  end if;
end $$;

-- =====================================================================
-- F) RLS ligada em 100% das tabelas
-- =====================================================================
insert into resultado(ataque, esperado, obtido, status)
select 'F1 tabelas sem RLS', '0', count(*)::text, case when count(*) = 0 then 'PASSOU' else 'FALHOU' end
from pg_tables where schemaname = 'public' and not rowsecurity;

-- F2 log é somente-inclusão
do $$ begin
  update public.log_auditoria set acao = 'apagando rastro';
  insert into resultado(ataque, esperado, obtido, status) values ('F2 apagar rastro no log', 'negado', 'ALTEROU', 'FALHOU');
exception when insufficient_privilege then
  insert into resultado(ataque, esperado, obtido, status) values ('F2 apagar rastro no log', 'negado', 'negado', 'PASSOU');
end $$;

-- =====================================================================
-- LIMPEZA dos dados de teste
-- =====================================================================
reset role;
reset request.jwt.claims;
select set_config('app.purga_log', 'sim', false);
delete from public.log_auditoria where alvo_id = (select id from p)
   or ator in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c');
select set_config('app.purga_log', 'nao', false);
delete from public.pedidos_ajuda where id = (select id from p);
delete from auth.users where id in ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c');

select n, ataque, esperado, obtido, status from resultado order by n;
