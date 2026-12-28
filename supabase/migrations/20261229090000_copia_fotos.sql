-- Copia de las fotos en Google Drive (pedido de Oscar, 28/12/2026). No cambia datos, tablas ni permisos existentes.
-- Agrega una sola función que LEE la lista de fotos nuevas y de quién es cada una, para ponerles un nombre entendible.
-- Solo la puede usar la función «copia-fotos» del servidor (service_role); la app y los visitantes, no.
-- Volver atrás: drop function if exists public.copia_fotos_lista(timestamptz,uuid,integer);
create or replace function public.copia_fotos_lista(p_desde timestamptz default null,p_id uuid default null,p_limite integer default 40)
returns table(id uuid,creado timestamptz,balde text,ruta text,mime text,tipo text,momento timestamptz,cliente text,detalle text,kg numeric,importe numeric,moneda text)
language sql stable security definer set search_path='' as $$
 with f as materialized (
  select o.id,o.created_at creado,o.bucket_id balde,o.name ruta,lower(o.metadata->>'mimetype') mime,
   case when o.bucket_id='preparacion' then substring(o.name from '/([0-9]{1,18})-')::bigint end item,
   case when o.bucket_id='preparacion' then substring(o.name from '^pedido-([^/]+)/') end pedido,
   case when o.bucket_id='whatsapp-media' then replace(replace(replace(replace(split_part(o.name,'/',2),'%3D','='),'%2F','/'),'%2B','+'),'%3A',':') end mensaje,
   case when o.bucket_id in ('marcial-viajes','marcial-operacion') then split_part(o.name,'/',2) end grupo
  from storage.objects o
  where (p_desde is null or (o.created_at,o.id)>(p_desde,coalesce(p_id,'ffffffff-ffff-ffff-ffff-ffffffffffff')))
   and o.created_at<now()-interval '10 minutes' -- lo recién subido queda para la próxima vuelta
   and (lower(o.metadata->>'mimetype') like 'image/%' or lower(o.metadata->>'mimetype')='application/pdf')
   and not (o.bucket_id='whatsapp-media' and lower(o.metadata->>'mimetype')='image/webp') -- stickers
  order by o.created_at,o.id limit least(greatest(coalesce(p_limite,40),1),100)
 )
 select f.id,f.creado,f.balde,f.ruta,f.mime,
  case f.balde when 'preparacion' then 'Pedidos' when 'marcial-comprobantes' then 'Comprobantes' when 'whatsapp-media' then 'WhatsApp'
   when 'marcial-viajes' then 'Reparto' when 'marcial-operacion' then 'Feteo' else 'Otras' end,
  coalesce(w.occurred_at,f.creado),
  nullif(btrim(coalesce(p.cliente,c.quien,w.quien,v.cliente,t.cliente)),''),
  nullif(btrim(coalesce(
   case when f.balde='preparacion' then coalesce(case when s.sub then x.sustituto end,i.producto) end,
   c.detalle,w.detalle,v.detalle,
   case when f.balde='marcial-viajes' then 'Foto del reparto' when f.balde='marcial-operacion' then 'Feteo'||coalesce(' de '||t.producto,'') end)),''),
  case when s.sub then case when f.ruta=x.sustituto_foto then x.sustituto_peso end when f.ruta=x.foto then x.peso end,
  c.importe,c.moneda
 from f
 left join public.pedido_items i on i.id=f.item
 left join public.pedidos p on p.id=coalesce(i.pedido_id,f.pedido)
 left join public.prep_items x on x.item_id=f.item
 left join lateral (select f.ruta=x.sustituto_foto or f.ruta=any(x.sustituto_fotos_extra) sub) s on true
 left join lateral (
  select coalesce(nullif(btrim(k.cliente),''),nullif(btrim(k.ordenante),'')) quien,k.importe,k.moneda,
   case when nullif(btrim(a.proveedor),'') is not null then 'Pago a '||btrim(a.proveedor) end detalle
  from public.marcial_comprobantes k left join cp_banco.asignaciones a on a.registro=k.registro
  where f.balde='marcial-comprobantes' and f.ruta=any(k.archivos) order by k.eliminado_en is not null,k.creado limit 1) c on true
 left join lateral (
  select m.occurred_at,coalesce(nullif(btrim(q.linked_client_name),''),nullif(btrim(q.display_name),''),q.phone_number) quien,
   case when m.direction='outbound' then 'Enviada por WhatsApp' else 'Recibida por WhatsApp' end detalle
  from public.whatsapp_messages m left join public.whatsapp_contacts q on q.contact_key=m.contact_key
  where m.whatsapp_message_id=f.mensaje limit 1) w on true
 left join lateral (
  select p2.cliente,case when f.ruta=r.comprobante then 'Comprobante del reparto' else 'Entrega' end detalle
  from reparto_v2.parada r left join public.pedidos p2 on p2.id=r.pedido
  where f.balde='marcial-viajes' and f.ruta in (r.foto,r.comprobante) limit 1) v on true
 left join lateral (
  select e.cliente,e.producto from public.feteos e where f.balde='marcial-operacion' and e.id::text=f.grupo limit 1) t on true
 order by f.creado,f.id
$$;
revoke all on function public.copia_fotos_lista(timestamptz,uuid,integer) from public,anon,authenticated;
grant execute on function public.copia_fotos_lista(timestamptz,uuid,integer) to service_role;
