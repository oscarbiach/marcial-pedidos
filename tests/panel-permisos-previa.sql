-- Solo lectura. Antes de migrar, revisar las opciones explícitas que hoy
-- podrían estar bloqueadas por los filtros antiguos. No muestra PIN ni claves.
with listado as (
 select public.auditoria_usuario(a.usuario) as usuario,p.nombre as puesto,
        coalesce(p.reglas,'{}') || a.excepciones as reglas,a.excepciones,
        exists(select from public.stock_acceso s where s.user_id=a.usuario) as admin
 from marcial_roles.asignacion a left join marcial_roles.puesto p on p.id=a.puesto
)
select usuario,puesto,k as permiso,case when excepciones ? k then 'individual' else 'puesto' end as origen
from listado cross join lateral jsonb_object_keys(reglas) as x(k)
where reglas->k='true'::jsonb and (
 (not admin and k in ('admin.clientes','admin.productos','admin.historial','admin.auditoria',
 'admin.pasillo','admin.precios','admin.pin','admin.puestos_ver','precios.editar','precios.historial'))
 or (k='reparto.enviar' and usuario not in ('Oscar','Thiago','Joaquin','PASILLO')))
order by usuario,k;
