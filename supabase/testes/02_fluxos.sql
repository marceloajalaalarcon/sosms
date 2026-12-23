-- =====================================================================
-- TESTES DE FLUXO — o caminho feliz funciona? (rode depois do 0001)
-- Apaga os próprios dados no fim.
-- =====================================================================
create temp table r2 (n serial, teste text, obtido text, status text);
grant all on r2 to anon, authenticated, service_role;
grant usage on sequence r2_n_seq to anon, authenticated, service_role;
create temp table k2 (v1 text, v2 text);
insert into k2 values ('chave-v1-de-teste-com-mais-de-32-caracteres', 'chave-v2-de-teste-com-mais-de-32-caracteres');
grant select on k2 to service_role, authenticated;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'f1@teste.invalid');
update public.voluntarios set verificado = true where id = '00000000-0000-0000-0000-0000000000f1';

set role service_role;
create temp table p2 as
select * from public.criar_pedido(
  '11111111-1111-1111-1111-111111111111', 'token-hash-fluxo', 'resgate', 'normal', 3, false, null, 'Corumbá',
  -19.0090, -57.6510, 'Beira do rio', 'João', '67988887777', 'hmac-fluxo', null, null,
  (select v1 from k2), 1::smallint);
reset role;
grant select on p2 to anon, authenticated, service_role;

-- 1) resgate vira urgência alta sozinho
insert into r2(teste, obtido, status)
select '1 resgate vira urgência alta', urgencia::text, case when urgencia = 'alta' then 'PASSOU' else 'FALHOU' end
from public.pedidos_ajuda where id = (select id from p2);

-- 2) reenvio da fila offline (mesmo id_cliente) não duplica
set role service_role;
do $$ declare x record; begin
  select * into x from public.criar_pedido(
    '11111111-1111-1111-1111-111111111111', 'token-hash-fluxo', 'resgate', 'normal', 3, false, null, 'Corumbá',
    -19.0090, -57.6510, 'Beira do rio', 'João', '67988887777', 'hmac-fluxo', null, null, (select v1 from k2), 1::smallint);
  insert into r2(teste, obtido, status) values ('2 reenvio offline não duplica', x.ja_existia::text || ' / mesmo código: ' || (x.codigo = (select codigo from p2))::text,
    case when x.ja_existia and x.id = (select id from p2) and x.codigo = (select codigo from p2) then 'PASSOU' else 'FALHOU' end);
end $$;

-- 3) vítima vê status e código com o token
do $$ declare j jsonb; begin
  j := public.gestao_pedido('token-hash-fluxo', 'status', jsonb_build_object('1', (select v1 from k2)));
  insert into r2(teste, obtido, status) values ('3 vítima vê o próprio código', j->>'codigo', case when j->>'codigo' = (select codigo from p2) then 'PASSOU' else 'FALHOU' end);
end $$;
reset role;

-- 4) aceite -> desistência -> volta para a fila mantendo o tempo de espera
set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000f1"}';
select public.aceitar_pedido((select id from p2));
select public.desistir_pedido((select id from p2));
reset role;
insert into r2(teste, obtido, status)
select '4 desistir devolve à fila', status::text || ' / mapa: ' || (select status::text from public.pedidos_mapa where id = pa.id),
       case when status = 'aberto' and aguardando_desde = criado_em then 'PASSOU' else 'FALHOU' end
from public.pedidos_ajuda pa where id = (select id from p2);

-- 5) voluntário "some": prazo vence, manutenção devolve à fila
set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000f1"}';
select public.aceitar_pedido((select id from p2));
reset role;
update public.aceites set prazo_ate = now() - interval '1 minute' where pedido_id = (select id from p2) and encerrado_em is null;
select public.manutencao_periodica();
insert into r2(teste, obtido, status)
select '5 aceite vencido volta à fila', status::text, case when status = 'aberto' then 'PASSOU' else 'FALHOU' end
from public.pedidos_ajuda where id = (select id from p2);

-- 6) aceita de novo e entrega com o código CERTO
set role authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000f1"}';
select public.aceitar_pedido((select id from p2));
reset role;
set role service_role;
do $$ declare res text; begin
  res := public.marcar_entregue((select id from p2), '00000000-0000-0000-0000-0000000000f1', (select codigo from p2), jsonb_build_object('1', (select v1 from k2)));
  insert into r2(teste, obtido, status) values ('6 entrega com código certo fecha', res, case when res = 'concluido' then 'PASSOU' else 'FALHOU' end);
end $$;
reset role;

-- 7) Pedido aberto há mais de 24 h expira; vítima renova com 1 toque
update public.pedidos_ajuda set status = 'aberto', expira_em = now() - interval '1 minute' where id = (select id from p2);
select public.manutencao_periodica();
set role service_role;
do $$ declare st text; j jsonb; begin
  select status::text into st from public.pedidos_ajuda where id = (select id from p2);
  j := public.gestao_pedido('token-hash-fluxo', 'renovar', jsonb_build_object('1', (select v1 from k2)));
  insert into r2(teste, obtido, status) values ('7 expira em 24 h e renova', st || ' -> ' || (j->>'status'),
    case when st = 'expirado' and j->>'status' = 'aberto' then 'PASSOU' else 'FALHOU' end);
end $$;

-- 8) Rotação de chave: v1 -> v2, e tudo continua legível com a v2
do $$ declare n int; j jsonb; begin
  n := public.recifrar_lote((select v1 from k2), 1::smallint, (select v2 from k2), 2::smallint, 1000);
  j := public.gestao_pedido('token-hash-fluxo', 'status', jsonb_build_object('2', (select v2 from k2)));
  insert into r2(teste, obtido, status) values ('8 rotação de chave v1 -> v2', n || ' recifrado(s), código ' || coalesce(j->>'codigo','?'),
    case when n >= 1 and j->>'codigo' = (select codigo from p2) then 'PASSOU' else 'FALHOU' end);
end $$;

-- 9) "Apagar meus dados": tudo que identifica some na hora
do $$ declare j jsonb; begin
  j := public.gestao_pedido('token-hash-fluxo', 'apagar', jsonb_build_object('2', (select v2 from k2)));
end $$;
reset role;
insert into r2(teste, obtido, status)
select '9 apagar meus dados', case when telefone_cifrado is null and coords_cifradas is null and nome_cifrado is null and dados_apagados_em is not null then 'apagados' else 'AINDA LÁ' end,
       case when telefone_cifrado is null and coords_cifradas is null and nome_cifrado is null then 'PASSOU' else 'FALHOU' end
from public.pedidos_ajuda where id = (select id from p2);

-- 10) Purga automática LGPD (30 dias) num segundo pedido
set role service_role;
create temp table p3 as select * from public.criar_pedido(gen_random_uuid(), 'token-p3', 'agua', 'normal', 1, false, null, 'Miranda',
  -20.24, -56.38, null, null, '67977776666', 'hmac-p3', null, null, (select v2 from k2), 2::smallint);
reset role;
update public.pedidos_ajuda set status = 'concluido', concluido_em = now() - interval '31 days' where id = (select id from p3);
select public.manutencao_periodica();
insert into r2(teste, obtido, status)
select '10 purga LGPD após 30 dias', coalesce(dados_apagados_em::text, 'NÃO PURGOU'), case when dados_apagados_em is not null and telefone_cifrado is null then 'PASSOU' else 'FALHOU' end
from public.pedidos_ajuda where id = (select id from p3);

-- 11) Limite de taxa
set role service_role;
do $$ declare i int; ok boolean; begin
  for i in 1..6 loop ok := public.rl_consumir('teste-limite', 5, 3600); end loop;
  insert into r2(teste, obtido, status) values ('11 sexta tentativa em 1 h é barrada', ok::text, case when not ok then 'PASSOU' else 'FALHOU' end);
end $$;
reset role;

-- LIMPEZA
reset request.jwt.claims;
select set_config('app.purga_log', 'sim', false);
delete from public.log_auditoria where alvo_id in ((select id from p2), (select id from p3)) or ator = '00000000-0000-0000-0000-0000000000f1';
select set_config('app.purga_log', 'nao', false);
delete from public.pedidos_ajuda where id in ((select id from p2), (select id from p3));
delete from public.limites_taxa where chave = 'teste-limite';
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f1';

select n, teste, obtido, status from r2 order by n;
