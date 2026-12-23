-- 1) editar_pedido: editar un pedido ya no exige «Crear clientes» si el cliente existe
--    (era el mismo error que frenaba la entrega y los pedidos sin enviar).
-- 2) marcial_viajes: «foto» y «comprobante» aceptan quitar='si' para sacar una foto
--    equivocada antes de confirmar la entrega. El archivo original se conserva.
-- Re-ejecutable. Si la función publicada no es la esperada, se frena sin tocar nada.
-- Volver atrás: repetir el bloque con «viejo» y «nuevo» intercambiados.
begin;
do $migra$
declare d text; viejo text; nuevo text;
begin
 d:=replace(pg_get_functiondef('public.editar_pedido(jsonb,jsonb)'::regprocedure),E'\r\n',E'\n');
 viejo:=$t$ insert into clientes(nombre,direccion) values(p->>'cliente',nullif(p->>'direccion',''))
  on conflict(nombre_key) do update set direccion=coalesce(nullif(clientes.direccion,''), excluded.direccion);
$t$;
 nuevo:=$t$ if not exists(select from public.clientes where nombre_key=lower(trim(p->>'cliente'))) then
  if public.marcial_puede('clientes.crear') then
   insert into public.clientes(nombre,direccion) values(p->>'cliente',nullif(p->>'direccion','')) on conflict(nombre_key) do nothing;
  end if;
 elsif nullif(p->>'direccion','') is not null and public.marcial_puede('clientes.editar') and public.marcial_puede('clientes.direccion') then
  update public.clientes set direccion=p->>'direccion' where nombre_key=lower(trim(p->>'cliente')) and nullif(direccion,'') is null;
 end if;
$t$;
 viejo:=replace(viejo,E'\r\n',E'\n');nuevo:=replace(nuevo,E'\r\n',E'\n');
 if position(nuevo in d)=0 then
  if (length(d)-length(replace(d,viejo,'')))<>length(viejo) then raise exception 'editar_pedido cambió: revisar antes de aplicar';end if;
  execute replace(d,viejo,nuevo);
 end if;

 d:=replace(pg_get_functiondef('public.marcial_viajes(jsonb)'::regprocedure),E'\r\n',E'\n');
 viejo:=$t$ if not exists(select from storage.objects where bucket_id='marcial-viajes' and name=archivo and split_part(name,'/',1)=u::text and split_part(name,'/',2)=v::text) then raise exception 'No se recibió la foto';end if;$t$;
 nuevo:=$t$ if x->>'quitar'='si' then
  perform public.marcial_exigir('reparto.quitar_foto');
  if archivo is null or archivo is distinct from (case when a='foto' then r.foto else r.comprobante end) then raise exception 'La foto cambió. Volvé a revisarla.';end if;
  archivo:=null;
 elsif not exists(select from storage.objects where bucket_id='marcial-viajes' and name=archivo and split_part(name,'/',1)=u::text and split_part(name,'/',2)=v::text) then raise exception 'No se recibió la foto';end if;$t$;
 nuevo:=replace(nuevo,E'\r\n',E'\n');
 if position(nuevo in d)=0 then
  if (length(d)-length(replace(d,viejo,'')))<>length(viejo) then raise exception 'marcial_viajes cambió: revisar antes de aplicar';end if;
  execute replace(d,viejo,nuevo);
 end if;
end $migra$;
commit;
