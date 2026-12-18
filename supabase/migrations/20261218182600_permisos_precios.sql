-- Mantener los valores iniciales y separar la consulta de las conversaciones.
insert into marcial_roles.catalogo(clave,titulo,ayuda,sensible)
values ('precios.consultar','Consultar precios','Buscar productos y precios de venta sin mostrar costos ni márgenes.',false);
update marcial_roles.catalogo c set titulo=t.titulo,ayuda=t.ayuda from (values
 ('menu.whatsapp','Acceso a WhatsApp','Permisos de conversaciones, independientes de la consulta de precios.'),
 ('admin.precios','Ver lista de precios y costos','Incluye costos de compra, márgenes y precios de venta.'),
 ('precios.editar','Editar lista de precios','Cambiar costos, márgenes, publicación y aplicar aumentos masivos.'),
 ('precios.historial','Ver historial de precios','Para deshacer un aumento también se necesita editar la lista.'),
 ('admin.bonificaciones','Ver bonificaciones','Consultar acuerdos por cliente, costos, ganancias y precios finales.'),
 ('clientes.bonif','Modificar bonificaciones','Agregar, editar, vincular y eliminar acuerdos de clientes.')
) t(k,titulo,ayuda) where c.clave=t.k;

CREATE OR REPLACE FUNCTION marcial_roles.contexto(u uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with perfil as (
  select (select rol from public.bitacora_acceso where cuenta_id=u) rol,
    exists(select from public.stock_acceso where user_id=u) admin,
    exists(select from public.seg_usuarios where user_id=u) cartera,
    public.auditoria_usuario(u) nombre
 )
 select jsonb_build_object(
  'iniciales',jsonb_build_object(
    'menu.notas',exists(select from public.notas_acceso where user_id=u),
    'menu.pagos',exists(select from public.proveedores_pagos_acceso where user_id=u),
    'menu.bitacora',rol is not null,
    'menu.clientes',cartera,
    'menu.stock',admin or nombre in ('Juan Marcos','PASILLO'),
    'precios.consultar',cartera and nombre<>'Thiago',
    'menu.whatsapp',cartera and nombre<>'Thiago',
    'menu.comprobantes',admin,
    'menu.llegadas',nombre in ('Oscar','Thiago','Joaquin','PASILLO'),
    'menu.mapa',nombre in ('Oscar','Thiago','Joaquin')),
  'bloqueos',coalesce((select jsonb_object_agg(clave,motivo) from (
    select clave,case
      when clave='menu.bitacora' and rol is null then 'Sin cuenta vinculada en Bitácora'
      when clave in ('bitacora.fichar','bitacora.pausa') and rol='supervisor' then 'Solo para quien registra su propia jornada'
      when clave like 'bitacora.%' and clave not in ('bitacora.dia','bitacora.fichar','bitacora.pausa')
        and rol='trabajador' then 'Solo para supervisión de Bitácora'
      when clave in ('menu.clientes','menu.whatsapp') and not cartera then 'Sin cuenta de seguimiento vinculada'
      when clave like 'stock.%' and clave<>'stock.monitor' and not admin then 'Solo para administración de inventario'
      when clave='puestos.administrar' and not admin then 'Solo para cuentas administradoras'
    end motivo from marcial_roles.catalogo
  ) c where motivo is not null),'{}'::jsonb))
 from perfil
$function$;

CREATE OR REPLACE FUNCTION marcial_roles.requisitos()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(clave,jsonb_build_array('menu.'||split_part(clave,'.',1))),'{}'::jsonb)
   || marcial_roles.requisitos_v4() || '{
    "precios.editar":["admin.precios"],
    "precios.historial":["admin.precios"],
    "clientes.bonif":["admin.bonificaciones"],
    "precios.mensaje":["precios.consultar"],
    "precios.copiar":["precios.mensaje"],
    "notas.editar":["notas.edicion"],
    "notas.fecha":["notas.edicion"],
    "pagos.editar":["pagos.config"],
    "pagos.proveedor":["pagos.editar"],
    "pagos.importe":["pagos.editar"],
    "pagos.fecha":["pagos.editar"],
    "pagos.eliminar":["pagos.config"],
    "pagos.restaurar":["pagos.config"],
    "stock.monitor":["menu.stock"],
    "bitacora.anular":["bitacora.pagos"],
    "bitacora.corregir":["bitacora.horarios"],
    "bitacora.eliminar":["bitacora.horarios"],
    "bitacora.quitar_dia":["bitacora.horarios"]
   }'::jsonb
 from marcial_roles.catalogo where clave ~ '^(notas|pagos|bitacora|llegadas|comprobantes|whatsapp)\.'
$function$;

-- No exponer teléfonos, historial ni observaciones al buscar clientes.
create function public.admin_bonif_clientes() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform marcial_roles.panel_exigir('admin.bonificaciones');
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'nombre',nombre,'direccion',direccion) order by nombre),'[]'::jsonb)
 from public.clientes where eliminado_en is null and fusionado_en is null);
end $$;
revoke all on function public.admin_bonif_clientes() from public,anon;
grant execute on function public.admin_bonif_clientes() to authenticated;

do $$
declare f regprocedure; fuente text;
begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
 and p.proname in ('admin_bonif_catalogo','admin_bonif_estado_lista','admin_bonif_ficha_sheet','admin_bonif_general',
 'admin_bonif_gestionar','admin_bonif_panel_guardar','admin_bonif_vincular','admin_bonif_guardar','admin_clientes_con_bonif','admin_ac_estado')
 loop
   fuente:=pg_get_functiondef(f);
   execute replace(fuente, $old$panel_exigir('admin.clientes','admin.bonificaciones'$old$,
                           $new$panel_exigir('admin.bonificaciones'$new$);
 end loop;
end $$;
update marcial_roles.control set version=version+1 where id;
