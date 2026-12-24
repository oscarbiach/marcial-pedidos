-- Dos tipos nuevos de comprobante: remito (Remito de compra) y gasto (Gasto).
-- Se ven en Pagos, igual que los pagos a proveedor, y nunca suman al total cobrado.
begin;
alter table cp_banco.decisiones drop constraint decisiones_clase_check;
alter table cp_banco.decisiones add constraint decisiones_clase_check
 check (clase in ('pago','interno','cobro','desviado','auto','remito','gasto'));
do $cambio$
declare f regprocedure; antes text; despues text;
begin
 foreach f in array array[
  'public.cp_resumen()','public.cp_bancos(uuid,uuid)','public.cp_vincular_banco(uuid,integer,jsonb)',
  'public.cp_clasificar(uuid,integer,text)','public.cp_pagos_detectados()','cp_banco.ver_original(text)']::regprocedure[] loop
  antes:=pg_get_functiondef(f);
  despues:=replace(antes,$a$('pago','interno'$a$,$b$('pago','interno','remito','gasto'$b$);
  if despues=antes or position($c$'remito'$c$ in antes)>0 then raise exception 'Revisar %',f;end if;
  execute despues;
 end loop;
end $cambio$;
alter policy cp_solo_cobranzas on public.marcial_comprobantes
 using (eliminado_en is not null or public.cp_clase(marcial_comprobantes.*) not in ('pago','interno','remito','gasto'));
commit;
