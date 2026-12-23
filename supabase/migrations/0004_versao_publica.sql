-- =====================================================================
-- 0004 — "Versão" dos dados públicos. Rode depois do 0003.
--
-- O site pergunta a cada poucos segundos SÓ isto (uma linha minúscula) e só
-- baixa a lista completa de pedidos/avisos/abrigos quando a versão muda.
-- Assim a tela atualiza em segundos sem gastar banda nem banco à toa.
--
-- Cada versão = quantidade + último horário de mudança das linhas VISÍVEIS
-- agora. Então muda quando algo entra, sai, muda ou vence pelo relógio.
-- Não expõe nada além do que as listas públicas já mostram.
-- =====================================================================

create or replace function public.versao_publica() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mapa', (select count(*) || '-' || coalesce((extract(epoch from max(atualizado_em)) * 1000)::bigint, 0)
               from public.pedidos_mapa
              where status in ('aberto','em_atendimento','aguardando_confirmacao')),
    'noticias', (select count(*) || '-' || coalesce((extract(epoch from max(publicada_em)) * 1000)::bigint, 0)
                   from public.noticias where expira_em > now()),
    'camadas', (select (select count(*) || '-' || coalesce((extract(epoch from max(atualizado_em)) * 1000)::bigint, 0)
                          from public.abrigos where ativo)
                    || '.' ||
                       (select count(*) || '-' || coalesce((extract(epoch from max(atualizado_em)) * 1000)::bigint, 0)
                          from public.pontos_doacao where ativo)
                    || '.' ||
                       (select count(*) || '-' || coalesce((extract(epoch from max(atualizado_em)) * 1000)::bigint, 0)
                          from public.bloqueios_via where expira_em > now()))
  )
$$;

revoke execute on function public.versao_publica() from public;
grant execute on function public.versao_publica() to anon, authenticated, service_role;

-- O max(atualizado_em) dos pedidos ativos sai deste índice sem varrer a tabela.
create index if not exists mapa_ativos_atualizado_idx on public.pedidos_mapa(atualizado_em desc)
  where status in ('aberto','em_atendimento','aguardando_confirmacao');
