-- pg_cron jobs defined by migrations 0031 and 0036. cron.schedule() with an existing name updates it.
select cron.schedule('ai-purge-expired', '15 3 * * *', $$select public.ai_purge_expired();$$);
select cron.schedule('ops-evaluate',     '5 * * * *',  $$select public.ops_evaluate();$$);
select cron.schedule('ops-purge',        '30 3 * * *', $$select public.ops_purge();$$);
