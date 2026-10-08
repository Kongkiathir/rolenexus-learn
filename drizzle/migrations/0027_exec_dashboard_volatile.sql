-- exec_dashboard uses a temp table, so it cannot be STABLE
alter function public.exec_dashboard(uuid, date, date) volatile;
alter function public.cohort_analysis(uuid, date, date) volatile;