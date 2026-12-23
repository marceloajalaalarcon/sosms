-- =====================================================================
-- Tarefas automáticas (pg_cron). Rode DEPOIS do 0001.
-- Se der erro "extension pg_cron is not available", ligue em:
--   Dashboard > Database > Extensions > pg_cron  (ou Integrations > Cron)
-- e rode de novo.
-- =====================================================================
create extension if not exists pg_cron;

-- A cada 5 minutos: devolve à fila pedidos de voluntário que sumiu,
-- expira pedidos de 24 h, apaga dados pessoais de 30 dias, faz faxina.
select cron.schedule('sos-manutencao', '*/5 * * * *', $$select public.manutencao_periodica()$$);

-- Para conferir:   select * from cron.job;
-- Últimas execuções: select * from cron.job_run_details order by start_time desc limit 20;
-- Para desligar:   select cron.unschedule('sos-manutencao');
