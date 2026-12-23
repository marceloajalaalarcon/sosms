-- =====================================================================
-- 0003 — Desempenho das policies + permissões explícitas da service_role.
-- Rode DEPOIS do 0001 e do 0002. Pode rodar mais de uma vez sem estragar nada.
--
-- Por quê:
--  1) As policies chamavam public.e_voluntario() / e_moderador() "soltas".
--     O Postgres então executa a função UMA VEZ POR LINHA (cada chamada é
--     uma consulta em voluntarios). Na fila do voluntário (até 5000 pedidos)
--     e no Realtime isso deixava tudo lento. Embrulhada em (select ...), a
--     função roda UMA VEZ por consulta (initPlan). Mesma regra, mesmo resultado.
--  2) O servidor (service_role) acessa algumas tabelas direto (fila de fotos,
--     desvincular foto que falhou no upload). Projetos novos do Supabase podem
--     não dar essa permissão sozinhos; aqui ela fica escrita.
-- =====================================================================

-- voluntarios
drop policy if exists vol_le_o_proprio on public.voluntarios;
create policy vol_le_o_proprio on public.voluntarios for select to authenticated
  using (id = (select auth.uid()) or (select public.e_moderador()));

-- pedidos_mapa
drop policy if exists mapa_voluntario_le on public.pedidos_mapa;
create policy mapa_voluntario_le on public.pedidos_mapa for select to authenticated
  using ((select public.e_voluntario()));

-- aceites
drop policy if exists aceites_le_os_seus on public.aceites;
create policy aceites_le_os_seus on public.aceites for select to authenticated
  using (voluntario_id = (select auth.uid()) or (select public.e_moderador()));

-- abrigos
drop policy if exists abrigos_le      on public.abrigos;
drop policy if exists abrigos_mod_ins on public.abrigos;
drop policy if exists abrigos_mod_upd on public.abrigos;
drop policy if exists abrigos_mod_del on public.abrigos;
create policy abrigos_le on public.abrigos for select to anon, authenticated
  using (ativo or (select public.e_moderador()));
create policy abrigos_mod_ins on public.abrigos for insert to authenticated
  with check ((select public.e_moderador()));
create policy abrigos_mod_upd on public.abrigos for update to authenticated
  using ((select public.e_moderador())) with check ((select public.e_moderador()));
create policy abrigos_mod_del on public.abrigos for delete to authenticated
  using ((select public.e_admin()));

-- pontos_doacao
drop policy if exists pontos_le      on public.pontos_doacao;
drop policy if exists pontos_mod_ins on public.pontos_doacao;
drop policy if exists pontos_mod_upd on public.pontos_doacao;
drop policy if exists pontos_mod_del on public.pontos_doacao;
create policy pontos_le on public.pontos_doacao for select to anon, authenticated
  using (ativo or (select public.e_moderador()));
create policy pontos_mod_ins on public.pontos_doacao for insert to authenticated
  with check ((select public.e_moderador()));
create policy pontos_mod_upd on public.pontos_doacao for update to authenticated
  using ((select public.e_moderador())) with check ((select public.e_moderador()));
create policy pontos_mod_del on public.pontos_doacao for delete to authenticated
  using ((select public.e_admin()));

-- bloqueios_via
drop policy if exists bloq_le      on public.bloqueios_via;
drop policy if exists bloq_mod_ins on public.bloqueios_via;
drop policy if exists bloq_mod_upd on public.bloqueios_via;
drop policy if exists bloq_mod_del on public.bloqueios_via;
create policy bloq_le on public.bloqueios_via for select to anon, authenticated
  using (expira_em > now() or (select public.e_moderador()));
create policy bloq_mod_ins on public.bloqueios_via for insert to authenticated
  with check ((select public.e_moderador()) and publicado_por = (select auth.uid()));
create policy bloq_mod_upd on public.bloqueios_via for update to authenticated
  using ((select public.e_moderador())) with check ((select public.e_moderador()));
create policy bloq_mod_del on public.bloqueios_via for delete to authenticated
  using ((select public.e_moderador()));

-- noticias
drop policy if exists noticias_le      on public.noticias;
drop policy if exists noticias_mod_ins on public.noticias;
drop policy if exists noticias_mod_upd on public.noticias;
drop policy if exists noticias_mod_del on public.noticias;
create policy noticias_le on public.noticias for select to anon, authenticated
  using (expira_em > now() or (select public.e_moderador()));
create policy noticias_mod_ins on public.noticias for insert to authenticated
  with check ((select public.e_moderador()) and publicada_por = (select auth.uid()));
create policy noticias_mod_upd on public.noticias for update to authenticated
  using ((select public.e_moderador())) with check ((select public.e_moderador()));
create policy noticias_mod_del on public.noticias for delete to authenticated
  using ((select public.e_moderador()));

-- denuncias / log
drop policy if exists denuncias_mod_le on public.denuncias;
create policy denuncias_mod_le on public.denuncias for select to authenticated
  using ((select public.e_moderador()));
drop policy if exists log_admin_le on public.log_auditoria;
create policy log_admin_le on public.log_auditoria for select to authenticated
  using ((select public.e_admin()));

-- Denúncia de pedido que não existe: responde "não encontrado" em vez de erro 500.
create or replace function public.registrar_denuncia(p_pedido uuid, p_motivo public.motivo_denuncia, p_origem_hash text)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.pedidos_ajuda where id = p_pedido) then
    raise exception 'pedido não encontrado' using errcode = 'P0002';
  end if;
  insert into public.denuncias(pedido_id, motivo, origem_hash) values (p_pedido, p_motivo, p_origem_hash)
  on conflict (pedido_id, origem_hash) do nothing;
  if not found then return false; end if;
  update public.pedidos_ajuda set denuncias_pendentes = denuncias_pendentes + 1 where id = p_pedido;
  return true;
end $$;
revoke execute on function public.registrar_denuncia(uuid, public.motivo_denuncia, text) from public, anon, authenticated;
grant execute on function public.registrar_denuncia(uuid, public.motivo_denuncia, text) to service_role;

-- service_role (só o servidor) com permissão explícita nas tabelas e sequências.
grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
