begin;
-- El retiro express guarda evidencia, sin avanzar etapas ni modificar el remito.
create or replace function public.prep_al_editar() returns trigger
language plpgsql security definer set search_path=public as $$
declare pid text; es_retiro boolean;
begin
 select pedido_id into pid from pedido_items where id=new.item_id;
 select retiro into es_retiro from pedidos where id=pid and estado='Pendiente' and eliminado_en is null for update;
 if not found then raise exception 'El pedido ya no está disponible para preparar'; end if;
 if es_retiro then return new; end if;
 if tg_op='UPDATE' and (to_jsonb(new)-'quien'-'actualizado_en'-'juntado')=(to_jsonb(old)-'quien'-'actualizado_en'-'juntado') then return new; end if;
 update prep_cola set etapa='preparando',version=version+1,actualizado_en=now(),actualizado_por=coalesce(new.quien,actualizado_por),usuario_id=auth.uid()
 where pedido_id=pid and etapa='listo';
 update pedidos set remito_hecho=false where id=pid and remito_hecho=true;
 update prep_pedidos set controlado=false,control_firma=null where pedido_id=pid;
 return new;
end $$;
create or replace function public.prep_peso_cantidad() returns trigger
language plpgsql security definer set search_path=public as $$
declare i pedido_items;
begin
 select * into i from pedido_items where id=new.item_id;
 if exists(select 1 from pedidos where id=i.pedido_id and retiro) then return new; end if;
 if prep_medida(i,new.medida_real)='kg' and new.peso>0 and new.peso::text not in ('NaN','Infinity','-Infinity')
  and new.peso_revision is distinct from 'dudoso' then
   new.enviado:=least(i.cantidad,round(new.peso,3));
   new.falta:=new.enviado<i.cantidad or nullif(trim(new.sustituto),'') is not null;
 end if;
 return new;
end $$;

create function public.retiro_evidencia_guardar(p_item bigint,p_producto text,p_cantidad numeric,
 p_cambiar_peso boolean default false,p_peso numeric default null,p_anterior numeric default null,
 p_ruta text default null,p_quitar boolean default false,p_quien text default '')
returns public.prep_items language plpgsql security definer set search_path='' as $$
declare pid text; i public.pedido_items; x public.prep_items; rutas text[];
begin
 if auth.uid() is null then raise exception 'Iniciá sesión nuevamente' using errcode='42501'; end if;
 select pedido_id into pid from public.pedido_items where id=p_item;
 perform 1 from public.pedidos where id=pid and retiro and estado='Pendiente' and eliminado_en is null for update;
 if not found then raise exception 'El retiro ya no está disponible para editar'; end if;
 select * into i from public.pedido_items where id=p_item for update;
 if (i.producto,i.cantidad) is distinct from (p_producto,p_cantidad) then raise exception 'El producto cambió. Cerrá y volvé a abrir el retiro.' using errcode='40001'; end if;
 if p_cambiar_peso and p_peso is not null and (p_peso<=0 or p_peso>10000 or p_peso::text in ('NaN','Infinity','-Infinity')) then raise exception 'Ingresá un peso válido en kg'; end if;
 if p_ruta is not null and (p_ruta not like 'pedido-'||pid||'/%' or p_ruta like '%..%') then raise exception 'Ruta de foto inválida'; end if;
 if not coalesce(p_cambiar_peso,false) and p_ruta is null then raise exception 'No hay cambios para guardar'; end if;
 insert into public.prep_items(item_id) values(p_item) on conflict(item_id) do nothing;
 select * into x from public.prep_items where item_id=p_item for update;
 if p_cambiar_peso then
   if x.peso is distinct from p_anterior and x.peso is distinct from p_peso then raise exception 'Otro compañero cambió el peso. Cerrá y volvé a abrir el retiro.' using errcode='40001'; end if;
   x.peso:=p_peso;
 end if;
 rutas:=array_remove(array[x.foto]||x.fotos_extra,null);
 if p_ruta is not null then
   if p_quitar then rutas:=array_remove(rutas,p_ruta);
   elsif not p_ruta=any(rutas) then rutas:=array_append(rutas,p_ruta); end if;
 end if;
 update public.prep_items set peso=x.peso,peso_revision=case when p_cambiar_peso then case when x.peso is null then null else 'confirmado' end else peso_revision end,
 foto=rutas[1],fotos_extra=coalesce(rutas[2:],'{}'),quien=p_quien,actualizado_en=now()
 where item_id=p_item returning * into x;
 return x;
end $$;
revoke all on function public.retiro_evidencia_guardar(bigint,text,numeric,boolean,numeric,numeric,text,boolean,text) from public,anon;
grant execute on function public.retiro_evidencia_guardar(bigint,text,numeric,boolean,numeric,numeric,text,boolean,text) to authenticated;
notify pgrst,'reload schema';
commit;
