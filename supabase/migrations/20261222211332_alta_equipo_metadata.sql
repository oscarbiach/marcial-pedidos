-- Auth puede completar app_metadata después del INSERT. No ejecutar de nuevo
-- al refrescar una sesión ni reactivar miembros ya dados de baja.
set local lock_timeout = '3s';
drop trigger if exists marcial_alta_equipo_metadata on auth.users;
create trigger marcial_alta_equipo_metadata
after update of raw_app_meta_data on auth.users
for each row when (
  (old.raw_app_meta_data->>'equipo') is null
  and jsonb_typeof(new.raw_app_meta_data->'equipo') = 'object'
)
execute function marcial_roles.alta_equipo();

-- El panel sólo debe listar cuentas efectivamente vinculadas a Marcial.
CREATE OR REPLACE FUNCTION public.marcial_panel_puestos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not (public.marcial_puede('puestos.administrar') or public.marcial_puede('admin.puestos_ver')) then raise insufficient_privilege; end if;
 return jsonb_build_object('version',(select version from marcial_roles.control),
 'requisitos',marcial_roles.requisitos(),'catalogo',(select jsonb_object_agg(clave,titulo) from marcial_roles.catalogo),
 'detalle',(select jsonb_object_agg(clave,jsonb_build_object('base',base,'ayuda',ayuda,'sensible',sensible)) from marcial_roles.catalogo),
 'puestos',(select jsonb_agg(to_jsonb(p) order by nombre) from marcial_roles.puesto p),
 'usuarios',(select jsonb_agg(jsonb_build_object('id',u.id,'nombre',public.auditoria_usuario(u.id),'acceso',marcial_roles.contexto(u.id),
 'admin',exists(select from public.stock_acceso s where s.user_id=u.id),
 'puesto',a.puesto,'excepciones',coalesce(a.excepciones,'{}')) order by public.auditoria_usuario(u.id))
 from auth.users u left join marcial_roles.asignacion a on a.usuario=u.id
 where exists(select from marcial_roles.cuentas c where c.usuario=u.id and c.baja is null)));
end $function$
;
