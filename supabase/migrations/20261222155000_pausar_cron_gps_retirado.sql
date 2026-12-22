-- La migración 20261216185834 retiró las dos tablas de GPS.
-- Pausar únicamente sus tareas huérfanas. Se conservan el historial y las definiciones.
do $$
declare tarea record;
begin
 for tarea in select jobid,jobname from cron.job where active and (
  (jobname='marcial-gps-caducar' and to_regclass('marcial_roles.gps_tramo') is null
   and command like 'delete from marcial_roles.gps_tramo where actualizado%')
  or (jobname='marcial-overland-caducar' and to_regclass('marcial_roles.overland_actual') is null
   and command like 'delete from marcial_roles.overland_actual where instante%')
 ) loop
  perform cron.alter_job(tarea.jobid,active:=false);
 end loop;
end $$;
