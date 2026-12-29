-- Lector de Compras: devuelve lo ya leído de esas mismas fotos, para no pagarlo dos veces, y pone un tope por día.
-- Necesita: lecturas_ia y Compras.
begin;
do $$ begin if to_regclass('public.lecturas_ia') is null or to_regclass('public.compras') is null then raise exception 'Primero van lecturas_ia y Compras'; end if; end $$;
create or replace function public.compra_lectura_previa(p_id uuid,p_huella text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('compras.controlar');
 return jsonb_build_object('lectura',(select lectura from public.lecturas_ia where modulo='compras' and referencia=p_id::text and huella=p_huella),
  'puede',(select count(*)<200 from public.lecturas_ia where modulo='compras' and creado>now()-interval '1 day'));
end $$;
revoke all on function public.compra_lectura_previa(uuid,text) from public,anon;
grant execute on function public.compra_lectura_previa(uuid,text) to authenticated;

-- Qué se corrigió en las compras controladas, por proveedor: de acá salen las mejoras. Se corre a pedido.
create or replace function public.compra_lectura_aciertos(p_dias integer default 60) returns jsonb language sql stable security definer set search_path='' as $$
 with l as (select c.proveedor,r.i leido,k.i quedo,(select string_agg(distinct p#>>'{uso,modelo}',' + ') from jsonb_array_elements(x.pasos) p) modelo
   from public.lecturas_ia x join public.compras c on c.id::text=x.referencia and c.tipo is not null and c.eliminado_en is null
   cross join lateral jsonb_array_elements(x.lectura->'items') r(i)
   left join lateral (select i from jsonb_array_elements(c.items) z(i) where z.i->>'texto'=r.i->>'texto' limit 1) k on true
   where x.modulo='compras' and x.creado>now()-make_interval(days=>least(greatest(p_dias,1),400)) and jsonb_typeof(x.lectura->'items')='array')
 select coalesce(jsonb_agg(to_jsonb(a) order by a.proveedor,a.modelo),'[]') from (select proveedor,modelo,count(*) renglones,count(*) filter(where quedo is null) sacados,
   count(*) filter(where quedo is not null and (leido->>'cantidad')::numeric is not distinct from (quedo->>'cantidad')::numeric) cantidad,count(*) filter(where quedo is not null and leido->>'unidad' is not distinct from quedo->>'unidad') unidad,
   count(*) filter(where quedo is not null and (leido->>'precio')::numeric is not distinct from (quedo->>'precio')::numeric) precio,count(*) filter(where quedo is not null and leido->>'vence' is not distinct from quedo->>'vence') vence from l group by 1,2) a
$$;
revoke all on function public.compra_lectura_aciertos(integer) from public,anon,authenticated;
grant execute on function public.compra_lectura_aciertos(integer) to service_role;
notify pgrst,'reload schema';
commit;
