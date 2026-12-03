begin;

alter table public.pedidos add column remito_hecho_en timestamptz;
-- Para las marcas anteriores, recuperar el momento real cuando está en la auditoría.
update public.pedidos p set remito_hecho_en=a.en
from (select registro,max(en) as en from public.app_auditoria
      where tabla='pedidos' and despues->'remito_hecho'='true'::jsonb
      group by registro) a
where p.id=a.registro and p.remito_hecho;

create function public.pedido_fechar_remito() returns trigger
language plpgsql set search_path=public as $$
begin
 if new.remito_hecho is not true then
  new.remito_hecho_en:=null;
 elsif tg_op='INSERT' or old.remito_hecho is not true then
  new.remito_hecho_en:=clock_timestamp();
 else
  new.remito_hecho_en:=old.remito_hecho_en;
 end if;
 return new;
end $$;
-- Se ejecuta después de prep_pedido_edicion, que puede invalidar el remito.
create trigger remito_fecha before insert or update on public.pedidos
for each row execute function public.pedido_fechar_remito();
revoke all on function public.pedido_fechar_remito() from public,anon,authenticated;

create or replace function public.prep_al_editar() returns trigger
language plpgsql security definer set search_path=public as $$
declare pid text; es_retiro boolean;
begin
 select pedido_id into pid from pedido_items where id=new.item_id;
 select retiro into es_retiro from pedidos where id=pid and estado='Pendiente' and eliminado_en is null for update;
 if not found then raise exception 'El pedido ya no está disponible para preparar'; end if;
 if es_retiro then return new; end if;
 if tg_op='UPDATE' and (to_jsonb(new)-'quien'-'actualizado_en'-'juntado')=(to_jsonb(old)-'quien'-'actualizado_en'-'juntado') then return new; end if;
 -- Al completar el armado, el remito anticipado mantiene su marca original.
 if not exists(select 1 from prep_cola where pedido_id=pid and etapa='preparando') then
  update pedidos set remito_hecho=false where id=pid and remito_hecho=true;
 end if;
 update prep_cola set etapa='preparando',version=version+1,actualizado_en=now(),actualizado_por=coalesce(new.quien,actualizado_por),usuario_id=auth.uid()
 where pedido_id=pid and etapa='listo';
 update prep_pedidos set controlado=false,control_firma=null where pedido_id=pid;
 return new;
end $$;
notify pgrst,'reload schema';
commit;
