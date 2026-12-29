-- Registro de lo que lee la IA: qué transcribió, con qué modelo, cuánto costó y qué se propuso. Sirve igual con cualquier proveedor.
-- Lo corregido no se copia acá: sigue en Comprobantes y en Compras, y se compara al pedir el resumen.
-- Lo escriben solo las funciones del servidor, una fila por documento. Nada se repite cada cierto tiempo.
begin;
set local lock_timeout='5s';
create table if not exists public.lecturas_ia(
 id uuid primary key default gen_random_uuid(),
 modulo text not null check(modulo in ('compras','comprobantes')),
 referencia text not null check(length(referencia) between 1 and 200),
 huella text not null default '' check(length(huella)<=64),
 lectura jsonb,
 pasos jsonb not null default '[]' check(jsonb_typeof(pasos)='array'),
 usd numeric not null default 0 check(usd>=0),
 creado timestamptz not null default now(),
 unique(modulo,referencia,huella)
);
comment on table public.lecturas_ia is 'Lo que leyó la IA en cada documento. referencia: la compra o el archivo del comprobante. huella: qué fotos se leyeron. pasos: cada consulta, con modelo, transcripción y costo. lectura: lo que se propuso.';
create index if not exists lecturas_ia_creado on public.lecturas_ia(modulo,creado desc);
alter table public.lecturas_ia enable row level security;
revoke all on public.lecturas_ia from public,anon,authenticated;
grant select,insert on public.lecturas_ia to service_role;

-- Cuánto acertó cada modelo en los comprobantes que ya revisó una persona. Se corre a pedido.
create or replace function public.lecturas_ia_resumen(p_dias integer default 30) returns jsonb language sql stable security definer set search_path='' as $$
 with l as (select x.*,(select string_agg(distinct p#>>'{uso,modelo}',' + ') from jsonb_array_elements(x.pasos) p) modelo from public.lecturas_ia x where x.creado>now()-make_interval(days=>least(greatest(p_dias,1),400))),
 c as (select l.modelo,l.lectura d,m.* from l join public.marcial_comprobantes m on l.referencia=any(m.archivos) and not m.revisar and m.eliminado_en is null where l.modulo='comprobantes' and l.lectura is not null)
 select jsonb_build_object(
  'uso',coalesce((select jsonb_agg(to_jsonb(u) order by u.modulo,u.modelo) from (select modulo,modelo,count(*) lecturas,round(sum(usd),4) usd from l group by 1,2) u),'[]'),
  'comprobantes',coalesce((select jsonb_agg(to_jsonb(a) order by a.modelo) from (select modelo,count(*) revisados,
    count(*) filter(where (d->>'importe')::numeric is not distinct from importe) importe,count(*) filter(where (d->>'fecha')::date is not distinct from fecha) fecha,
    count(*) filter(where upper(regexp_replace(d->>'transaccion','\s','','g')) is not distinct from upper(regexp_replace(transaccion,'\s','','g'))) transaccion,
    count(*) filter(where lower(d->>'ordenante') is not distinct from lower(ordenante)) ordenante,count(*) filter(where lower(d->>'destinatario') is not distinct from lower(destinatario)) destinatario from c group by 1) a),'[]'))
$$;
revoke all on function public.lecturas_ia_resumen(integer) from public,anon,authenticated;
grant execute on function public.lecturas_ia_resumen(integer) to service_role;
notify pgrst,'reload schema';
commit;
