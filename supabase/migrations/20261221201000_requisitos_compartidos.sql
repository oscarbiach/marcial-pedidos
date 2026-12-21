-- Requisitos compartidos por la ficha de permisos y las comprobaciones del servidor.
CREATE OR REPLACE FUNCTION marcial_roles.requisitos()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(clave,jsonb_build_array('menu.'||split_part(clave,'.',1))),'{}'::jsonb)
   || marcial_roles.requisitos_v4() || '{
    "admin.pin":["admin.pasillo"],
    "admin.historial_editar":["admin.historial"],
    "clientes.crear":["admin.clientes"],
    "clientes.editar":["admin.clientes"],
    "clientes.nombre":["clientes.editar"],
    "clientes.direccion":["clientes.editar"],
    "clientes.observaciones":["clientes.editar"],
    "clientes.baja":["admin.clientes"],
    "clientes.restaurar":["admin.clientes"],
    "clientes.fusion":["admin.clientes"],
    "clientes.vendedor":["clientes.editar"],
    "clientes.historial":["admin.clientes"],
    "productos.crear":["admin.productos"],
    "productos.editar":["admin.productos"],
    "productos.eliminar":["admin.productos"],
    "productos.restaurar":["admin.productos"],
    "productos.alias":["admin.productos"],
    "productos.detectar":["admin.productos"],
    "productos.nombre":["productos.editar"],
    "productos.medidas":["productos.editar"],
    "productos.caja":["productos.editar"],
    "productos.feteado":["productos.editar"],
    "productos.activar":["productos.editar"],
    "productos.preparacion":["admin.productos"],
    "pedido.pretoma_ver":["pedido.crear","menu.cargar"],
    "camara.mover":["menu.camara"],
    "camara.elegir":["menu.camara"],
    "camara.configurar":["menu.camara"],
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
$function$
;
-- Revocar la consulta también impide operar sobre una ficha abierta.
CREATE OR REPLACE FUNCTION pt.permiso()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(auth.uid() is not null and public.stock_es_admin() and public.marcial_puede('pedido.pretoma_ver')
 and coalesce((marcial_roles.efectivos(auth.uid())->>'menu.cargar')::boolean,true)
 and exists(select from public.wa_bus_modules where module='pretoma' and enabled),false)
$function$
;
