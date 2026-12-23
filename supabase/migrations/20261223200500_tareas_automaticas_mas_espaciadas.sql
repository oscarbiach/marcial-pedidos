-- Aplicado el 23/12/2026. Espacia cuatro tareas automáticas y limita el registro de corridas.
-- Solo cambia la frecuencia. No toca pedidos, cobros ni stock.
-- Vuelta atrás: cron.alter_job con la frecuencia «actual» de la lista y cron.unschedule de marcial-limpiar-registro.
begin;
do $cambio$
declare t record; j record;
begin
 for t in select * from (values
  ('marcial-pretoma-v1','10 seconds','* * * * *'),
  ('marcial-bonif-acuerdos','* * * * *','*/2 * * * *'),
  ('marcial-wa-historial','* * * * *','*/5 * * * *'),
  ('pt_conciliar_30h','*/3 * * * *','*/5 * * * *')) as x(nombre,actual,nuevo) loop
  select jobid,schedule,active into j from cron.job where jobname=t.nombre;
  if not found or not j.active then raise exception 'Falta o está apagada la tarea %',t.nombre;end if;
  if j.schedule=t.nuevo then continue;end if;
  if j.schedule<>t.actual then raise exception 'La tarea % cambió desde la revisión: %',t.nombre,j.schedule;end if;
  perform cron.alter_job(j.jobid,schedule:=t.nuevo);
 end loop;
end $cambio$;
-- Cada madrugada (04:41 de Argentina) borra del registro técnico lo anterior a 3 días.
select cron.schedule('marcial-limpiar-registro','41 7 * * *',
 $j$delete from cron.job_run_details where start_time<now()-interval '3 days'$j$);  -- revisado: registro técnico de corridas, sin datos del negocio
commit;
