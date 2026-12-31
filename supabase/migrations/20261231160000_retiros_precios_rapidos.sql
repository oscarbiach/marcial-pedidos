-- Ventas y retiros: la lista de precios contesta casi al instante. Mismos precios, mismos permisos, ningún dato cambia.
-- La clave de cada producto se calculaba de nuevo por cada renglón de la lista; ahora, una sola vez por producto («materialized»).
-- Volver atrás: correr otra vez la función retiro_precio_lista de 20261231140000_retiros.sql.
begin;
set local lock_timeout='3s';
create or replace function public.retiro_precio_lista() returns table(producto text,precio numeric,por text,kilo boolean)
language sql stable security definer set search_path='' as $$
 with lista as materialized(
  select x->>'codigo' codigo,public.gestion_key(x->>'descripcion') clave,(x->>'venta')::numeric venta,x->>'medida' medida
  from marcial_roles.lista_control c cross join lateral jsonb_array_elements(coalesce(c.catalogo,'[]')) x where c.id),
 prod as materialized(select p.id,p.nombre,public.gestion_key(p.nombre) clave,s.codigo,s.unidad stock from public.productos p
  left join public.stock_vinculos v on v.producto_id=p.id left join public.stock_productos s on s.id=v.stock_producto_id
  where p.eliminado_en is null and p.activo),
 pares as (select p.id,p.nombre,p.stock,l.venta,l.medida,(l.codigo=p.codigo) is true por_codigo,l.clave=p.clave por_nombre
  from prod p join lista l on l.codigo=p.codigo or l.clave=p.clave),
 mejores as (select *,rank() over(partition by id order by por_codigo desc,por_nombre desc) r from pares)
 -- Si hay dos precios distintos para lo mismo, no se elige ninguno.
 select nombre,round(max(venta)),case when max(medida)='kg' and coalesce(max(stock),'kg')='kg' then 'kg' when max(stock)='caja' or max(medida)='caja' then 'caja' else 'unidad' end,max(medida)='kg'
 from mejores where r=1 group by id,nombre having count(distinct (venta,medida))=1 $$;
commit;
