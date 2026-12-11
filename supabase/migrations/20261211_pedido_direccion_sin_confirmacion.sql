begin;
-- Se puede anotar una entrega sin ubicarla durante la carga del pedido.
-- Las coordenadas anteriores y las direcciones guardadas se conservan.
alter table public.cliente_direcciones alter column latitud drop not null,alter column longitud drop not null;
alter table public.cliente_direcciones drop constraint if exists destino_coordenadas_parejas;
alter table public.cliente_direcciones add constraint destino_coordenadas_parejas
 check((latitud is null)=(longitud is null));
notify pgrst,'reload schema';
commit;
