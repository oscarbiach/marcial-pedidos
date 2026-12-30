-- Vencimientos y Alertas. Vencimientos: cada ingreso de un producto es un lote con su fecha, su cantidad y su número, que sale solo, por producto y desde 000.
-- Alertas: lo vencido y lo que vence dentro de los días elegidos, con lo que ya se vendió de cada lote según Pedidos. No estima nada y no cambia ningún precio, pedido ni stock.
-- Va sobre la base con Feteo ya publicado. Solo agrega. Se deshace con docs/vencimientos-deshacer.sql.
-- Todo se lee y se escribe por funciones: las tablas quedan cerradas. Se puede correr dos veces sin problema.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde
do $$ begin if to_regprocedure('public.op_hoy()') is null then raise exception 'Primero va el archivo de Feteo'; end if; end $$;

-- ── Permisos ──────────────────────────────────────────────────────
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('menu.vencimientos','Vencimientos',null,'Anotar lotes con su fecha, corregirlos y marcar los que se terminaron',false),
 ('menu.alertas','Alertas',null,'Ver qué sacar, qué vender ya y a quién ofrecérselo',false)
on conflict (clave) do nothing;
update marcial_roles.puesto p set reglas=n.r||p.reglas
 from (select id,jsonb_build_object('menu.vencimientos',nombre in ('Administrador','Soporte'),'menu.alertas',nombre in ('Administrador','Soporte')) r from marcial_roles.puesto) n
 where n.id=p.id and not p.reglas ?& array['menu.vencimientos','menu.alertas'];
update marcial_roles.control set version=version+1 where id;

-- ── Tablas ────────────────────────────────────────────────────────
-- clave: a qué producto pertenece aunque le cambien el nombre. lote: su número dentro del producto, el que sigue al más alto.
-- entraron: con cuánto se anotó. cantidad: lo que había cuando se contó por última vez (contado_en); lo que queda es eso menos lo vendido desde entonces. quedaron: lo que quedaba al darlo por vencido.
-- ediciones: cuántas veces se corrigió a mano.
-- compra_id: de qué compra salió, si salió de una. visto: lo nombra Compras, ya publicada; acá no se usa.
create table if not exists public.vencimientos(
 id uuid primary key, producto text not null, producto_id uuid, clave text not null, lote integer not null check(lote>=0), vence date not null,
 cantidad numeric(12,3) check(cantidad>0), contado_en timestamptz not null default now(), entraron numeric(12,3), quedaron numeric(12,3), unidad text, tipo text not null check(tipo in ('fresco','seco')), compra_id uuid,
 estado text not null default 'activo' check(estado in ('activo','terminado','vencido')), terminado_en timestamptz, ediciones integer not null default 0, visto integer,
 usuario uuid not null, autor text not null, creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now(), actualizado_por text, version integer not null default 1,
 unique(clave,lote));
create index if not exists vencimientos_activos on public.vencimientos(vence) where estado='activo';
create index if not exists vencimientos_terminados on public.vencimientos(terminado_en desc) where estado<>'activo';
create index if not exists vencimientos_compra on public.vencimientos(compra_id) where compra_id is not null;
create table if not exists public.vencimientos_config(id boolean primary key default true check(id), avisar integer not null default 20 check(avisar between 1 and 120));
insert into public.vencimientos_config(id) values(true) on conflict (id) do nothing;
-- Aviso en vivo: viaja solo un número. Quien ya lo tiene no vuelve a consultar.
create table if not exists public.vencimientos_pulso(id smallint primary key check(id=1), revision bigint not null);
insert into public.vencimientos_pulso values(1,1) on conflict (id) do nothing;

alter table public.vencimientos enable row level security;
alter table public.vencimientos_config enable row level security;
alter table public.vencimientos_pulso enable row level security;
revoke all on public.vencimientos,public.vencimientos_config,public.vencimientos_pulso from public,anon,authenticated;
grant select on public.vencimientos_pulso to authenticated;
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists vencimientos_pulso_ver on public.vencimientos_pulso;
create policy vencimientos_pulso_ver on public.vencimientos_pulso for select to authenticated using((select public.marcial_puede('menu.vencimientos') or public.marcial_puede('menu.alertas')));
do $$ begin
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='vencimientos_pulso') then
  alter publication supabase_realtime add table public.vencimientos_pulso;
 end if;
end $$;
-- Uno por operación, aunque toque muchos lotes. Si no tocó ninguno, no avisa.
create or replace function public.vencimientos_avisar() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from cambiados) then update public.vencimientos_pulso set revision=revision+1 where id=1; end if;
 return null;
end $$;
drop trigger if exists vencimientos_avisar_alta on public.vencimientos;
create trigger vencimientos_avisar_alta after insert on public.vencimientos referencing new table as cambiados for each statement execute function public.vencimientos_avisar();
drop trigger if exists vencimientos_avisar_cambio on public.vencimientos;
create trigger vencimientos_avisar_cambio after update on public.vencimientos referencing new table as cambiados for each statement execute function public.vencimientos_avisar();
drop trigger if exists vencimientos_avisar_baja on public.vencimientos;
create trigger vencimientos_avisar_baja after delete on public.vencimientos referencing old table as cambiados for each statement execute function public.vencimientos_avisar();
drop trigger if exists vencimientos_avisar_config on public.vencimientos_config;
create trigger vencimientos_avisar_config after update on public.vencimientos_config referencing new table as cambiados for each statement execute function public.vencimientos_avisar();

-- El número del lote se pone acá, venga de la pantalla o de Compras. Dos personas a la vez no pueden sacar el mismo.
create or replace function public.vencimiento_preparar() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and new.producto=old.producto then
  -- Compras vuelve a mandar sus fechas cada vez que se guarda la compra: lo que ya se corrigió a mano acá, queda.
  if new.ediciones=old.ediciones and (new.vence,new.cantidad,new.unidad) is distinct from (old.vence,old.cantidad,old.unidad) then
   if old.ediciones>0 then new.vence:=old.vence;new.cantidad:=old.cantidad;new.unidad:=old.unidad; else new.entraron:=new.cantidad; end if;
  end if;
  return new;
 end if;
 select id into new.producto_id from public.productos where nombre=new.producto and eliminado_en is null limit 1;
 new.clave:=coalesce(new.producto_id::text,lower(btrim(new.producto)));new.entraron:=new.cantidad;
 if tg_op='UPDATE' and new.clave=old.clave then return new; end if;
 perform pg_advisory_xact_lock(hashtext('vencimientos'),hashtext(new.clave));
 new.lote:=coalesce((select max(lote)+1 from public.vencimientos where clave=new.clave and id<>new.id),0);
 return new;
end $$;
drop trigger if exists vencimiento_preparar on public.vencimientos;
create trigger vencimiento_preparar before insert or update on public.vencimientos for each row execute function public.vencimiento_preparar();

-- ── Cuentas ───────────────────────────────────────────────────────
-- Fresco o seco: lo último que se eligió para ese producto. La primera vez, lo que va en frío, se fetea o se vende por kilo es fresco.
create or replace function public.vencimiento_tipo(prod text) returns text language sql stable set search_path='' as $$
 select coalesce((select tipo from public.vencimientos where producto=prod order by creado_en desc limit 1),
  (select 'fresco' from public.prep_productos where nombre=prod and frio limit 1),
  (select case when se_fetea or unidad='kg' or 'kg'=any(coalesce(medidas,'{}')) then 'fresco' else 'seco' end from public.productos where nombre=prod and eliminado_en is null limit 1),'seco') $$;
-- Para comparar cajas con unidades: en qué se cuenta y cuánto trae cada medida. Entre piezas y kilos no hay cuenta posible.
create or replace function public.vencimiento_medida(m text,principal text,trae numeric,trae_en text,out dim text,out f numeric) language sql immutable set search_path='' as $$
 select case when m='kg' then 'kg' when m='unidad' then 'un' when m in ('caja','tira') and trae>0 and principal is not null then case when m='caja' and trae_en='kg' then 'kg' else 'un' end else coalesce(m,'un') end,
  case when m in ('caja','tira') and trae>0 and principal is not null then trae else 1 end $$;
-- Los renglones de pedidos de esos productos, desde una fecha. El producto se reconoce por su nombre o por otro nombre que ya se le haya vinculado en Productos, igual que en el resto de la app. Un cliente unido a otro cuenta como el que quedó; uno borrado cuenta como venta y no se nombra. salio: el día en que se despachó.
create or replace function public.vencimientos_ventas(desde date,claves text[]) returns table(clave text,cliente text,fecha date,cargado timestamptz,salio date,medida text,cantidad numeric,dim text,base numeric) language sql stable set search_path='' as $$
 with pr as materialized (select distinct on (v.clave) v.clave,v.producto_id,public.gestion_key(coalesce(p.nombre,v.producto)) k,p.unidad,p.unidades_por_caja trae,p.caja_en
   from public.vencimientos v left join public.productos p on p.id=v.producto_id where v.clave=any(claves) order by v.clave,v.creado_en desc),
 nombres as materialized (select distinct on (x.k) x.k,x.clave from (select d.clave k,pr.clave,0 o from public.catalogo_decisiones d join pr on pr.producto_id=d.producto_id where d.estado='vinculado'
   union all select pr.k,pr.clave,1 from pr where not exists(select from public.catalogo_decisiones d where d.clave=pr.k and d.estado='vinculado' and d.producto_id is distinct from pr.producto_id)) x order by x.k,x.o,x.clave),
 pe as materialized (select o.id,coalesce(o.fecha_despacho,o.fecha_entrega,o.fecha) fecha,o.creado_en cargado,case when o.estado='Despachado' then coalesce(o.fecha_despacho,o.fecha_entrega,o.fecha) end salio,case when c.id is null then o.cliente when c.eliminado_en is null then c.nombre else d.nombre end cliente
   from public.pedidos o left join public.clientes c on c.id=o.cliente_id left join public.clientes d on d.id=c.fusionado_en and d.eliminado_en is null
   where o.eliminado_en is null and o.estado<>'Cancelado' and o.fecha>=desde),
 r as (select coalesce(a.clave,b.clave) clave,pe.cliente,pe.fecha,pe.cargado,pe.salio,coalesce(i.cantidad_entregada,i.cantidad) cantidad,coalesce(a.unidad,b.unidad) unidad,coalesce(a.trae,b.trae) trae,coalesce(a.caja_en,b.caja_en) caja_en,i.medida,i.fetear,i.en_unidades
   from pe join public.pedido_items i on i.pedido_id=pe.id left join pr a on a.producto_id=i.producto_id left join nombres n on a.clave is null and n.k=public.gestion_key(i.producto) left join pr b on b.clave=n.clave where a.clave is not null or b.clave is not null)
 select r.clave,r.cliente,r.fecha,r.cargado,r.salio,n.medida,r.cantidad,m.dim,r.cantidad*m.f from r
  cross join lateral (select case when r.fetear then 'kg' when r.medida is not null then r.medida when r.en_unidades then case when r.unidad='unidad' or r.unidad='caja' and r.caja_en='kg' then 'kg' else 'unidad' end else r.unidad end medida) n
  cross join lateral public.vencimiento_medida(n.medida,r.unidad,r.trae,r.caja_en) m where r.cantidad>0 $$;

-- Cuánto se vendió de cada lote desde que se contó, con los pedidos de verdad. Cuenta lo cargado después, y lo cargado antes recién cuando sale otro día. Lo cancelado o borrado no cuenta.
-- Cada venta va al lote que vence antes, si todavía no había vencido; cuando ese se completa, sigue el próximo. Un lote terminado se queda con lo que se vendió mientras estaba, y uno que se volvió a contar, con lo que ya le faltaba al contarlo: nada de eso le pasa al que sigue.
-- Lo que se vende en otra medida que no se puede comparar (por kilo, si el lote está en piezas) no descuenta: va en «aparte».
create or replace function public.vencimientos_vendidos(claves text[]) returns table(id uuid,vendidos numeric,aparte jsonb) language plpgsql stable set search_path='' as $$
declare l record; k text[]; t timestamptz[]; s date[]; d text[]; r numeric[]; n integer; ini integer:=1; j integer; antes numeric; libre numeric; toma numeric; otros jsonb; nuevo boolean; momento timestamptz; cayo date;
begin
 select array_agg(x.clave order by x.clave collate "C",x.cargado,x.salio,x.base),array_agg(x.cargado order by x.clave collate "C",x.cargado,x.salio,x.base),array_agg(x.salio order by x.clave collate "C",x.cargado,x.salio,x.base),
   array_agg(x.dim order by x.clave collate "C",x.cargado,x.salio,x.base),array_agg(x.base order by x.clave collate "C",x.cargado,x.salio,x.base) into k,t,s,d,r
  from public.vencimientos_ventas((select min(v.contado_en)::date-30 from public.vencimientos v where v.estado='activo' and v.clave=any(claves)),claves) x;
 n:=coalesce(array_length(k,1),0);
 for l in select v.id,v.clave,v.estado,v.unidad,v.vence,v.contado_en desde,(v.contado_en at time zone 'America/Argentina/Buenos_Aires')::date dia,v.terminado_en hasta,v.creado_en alta,(v.creado_en at time zone 'America/Argentina/Buenos_Aires')::date dia_alta,v.cantidad*m.f q,greatest(0,v.entraron-v.cantidad)*m.f falto,m.dim,m.f
   from public.vencimientos v left join public.productos p on p.id=v.producto_id cross join lateral public.vencimiento_medida(v.unidad,p.unidad,p.unidades_por_caja,p.caja_en) m
   where v.clave=any(claves) and v.cantidad is not null and (v.estado='activo' or v.terminado_en>(select min(a.contado_en) from public.vencimientos a where a.clave=v.clave and a.estado='activo'))
   order by v.clave collate "C",v.vence,v.lote loop
  while ini<=n and k[ini] collate "C"<l.clave collate "C" loop ini:=ini+1; end loop;
  libre:=l.q;antes:=coalesce(l.falto,0);otros:='{}';j:=ini;
  while j<=n and k[j]=l.clave loop
   -- momento: cuándo salió de este lote. Primero se prueba desde la última vez que se contó; si no, desde que se anotó.
   nuevo:=t[j]>l.desde and coalesce(s[j],l.dia)>=l.dia or coalesce(s[j]>l.dia,false);momento:=null;
   if nuevo then momento:=case when t[j]>l.desde then t[j] else s[j]::timestamptz end;
   elsif t[j]>l.alta and coalesce(s[j],l.dia_alta)>=l.dia_alta then momento:=t[j];
   elsif s[j]>l.dia_alta then momento:=s[j]::timestamptz; end if;
   cayo:=case when momento=t[j] then (momento at time zone 'America/Argentina/Buenos_Aires')::date else s[j] end;
   if r[j]>0 and momento is not null and cayo<=l.vence and (l.estado='activo' or momento<l.hasta) then
    if d[j]<>l.dim then if nuevo then otros:=otros||jsonb_build_object(d[j],coalesce((otros->>d[j])::numeric,0)+r[j]);r[j]:=0; end if;
    elsif nuevo then toma:=least(libre,r[j]);libre:=libre-toma;r[j]:=r[j]-toma;
    else toma:=least(antes,r[j]);antes:=antes-toma;r[j]:=r[j]-toma; end if;
   end if;
   j:=j+1;
  end loop;
  if l.estado='activo' then id:=l.id;vendidos:=round((l.q-libre)/l.f,case when l.unidad in ('caja','tira') then 1 else 3 end);aparte:=nullif(otros,'{}');return next; end if;
 end loop;
end $$;

-- Quién lo lleva: los que más veces lo pidieron en los últimos cuatro meses, primero, con lo último que se llevaron. El teléfono va solo si quien mira puede ver los chats, igual que en el resto de la app.
create or replace function public.vencimientos_clientes(p_clave text) returns jsonb language sql stable set search_path='' as $$
 with c as (select v.cliente,count(distinct v.fecha) n,max(v.fecha) ultima,(array_agg(jsonb_build_object('cantidad',v.cantidad,'unidad',v.medida) order by v.fecha desc,v.cantidad desc))[1] lleva
   from public.op_hoy() h cross join lateral public.vencimientos_ventas(h-150,array[p_clave]) v where v.fecha between h-120 and h and nullif(btrim(v.cliente),'') is not null group by 1),
 t as materialized (select distinct on (k) k,tel from (select public.wa_name_key(w.linked_client_name) k,regexp_replace(w.phone_number,'\D','','g') tel,w.last_message_at en from public.whatsapp_contacts w
   where w.linked_client_name is not null and w.phone_number is not null and (select public.wa_has_access())) w order by k,en desc nulls last)
 select coalesce(jsonb_agg(c.lleva||jsonb_build_object('nombre',c.cliente,'ultima',c.ultima,'tel',t.tel) order by c.n desc,c.ultima desc,c.cliente),'[]') from c left join t on t.k=public.wa_name_key(c.cliente) $$;

-- Todo lo de las dos pantallas en una sola respuesta. va: qué hacer con el lote, solo por la fecha. Para la campanita no se miran las ventas.
create or replace function public.vencimientos_todo(solo_resumen boolean default false) returns jsonb language sql stable set search_path='' as $$
 with g as materialized (select public.op_hoy() h,avisar from public.vencimientos_config where id),
 l as materialized (select v.id,v.version,v.clave,coalesce(p.nombre,v.producto) producto,v.lote,v.vence,v.vence-g.h dias,v.cantidad,v.entraron,v.unidad,v.tipo,v.compra_id is not null de_compra,case when v.vence<g.h then 'sacar' when v.vence<=g.h+g.avisar then 'vender' end va
   from public.vencimientos v cross join g left join public.productos p on p.id=v.producto_id where v.estado='activo'),
 r as (select jsonb_build_object('hoy',(select h from g),'revision',(select revision from public.vencimientos_pulso),'sacar',count(*) filter(where va='sacar'),'vender',count(*) filter(where va='vender'),
   'productos',coalesce((select jsonb_agg(producto order by d,producto) from (select producto,min(dias) d from l where va is not null group by 1 order by 2,1 limit 3) x),'[]'),'distintos',count(distinct clave) filter(where va is not null)) j from l)
 select case when solo_resumen then r.j else jsonb_build_object('resumen',r.j,'hoy',r.j->'hoy','avisar',(select avisar from g),'anota',public.marcial_puede('menu.vencimientos'),
  'lotes',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'version',l.version,'clave',l.clave,'producto',l.producto,'lote',l.lote,'vence',l.vence,'dias',l.dias,'cantidad',l.cantidad,'entraron',l.entraron,'quedan',l.cantidad-coalesce(s.vendidos,0),'aparte',s.aparte,'unidad',l.unidad,'tipo',l.tipo,'de_compra',l.de_compra,'va',l.va) order by l.dias,l.producto,l.lote)
    from l left join public.vencimientos_vendidos((select array_agg(distinct clave) from l)) s on s.id=l.id),'[]'),
  'numeros',coalesce((select jsonb_object_agg(producto,n) from (select coalesce(p.nombre,v.producto) producto,max(v.lote)+1 n from public.vencimientos v left join public.productos p on p.id=v.producto_id group by 1) x),'{}')) end from r $$;

create or replace function public.vencimientos_exigir() returns void language plpgsql stable set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 if not public.marcial_puede('menu.vencimientos') then perform public.marcial_exigir('menu.alertas'); end if;
end $$;

-- ── Lo que llama la app ───────────────────────────────────────────
-- Para la campanita: un solo renglón, sin la lista.
create or replace function public.vencimientos_resumen() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform public.marcial_exigir('menu.alertas'); return public.vencimientos_todo(true); end $$;
create or replace function public.vencimientos_leer() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin perform public.vencimientos_exigir(); return public.vencimientos_todo(); end $$;

create or replace function public.vencimiento_terminado(v public.vencimientos,nombre text) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',v.id,'version',v.version,'clave',v.clave,'producto',coalesce(nombre,v.producto),'lote',v.lote,'vence',v.vence,'cantidad',coalesce(v.quedaron,v.cantidad),'entraron',v.entraron,'unidad',v.unidad,'tipo',v.tipo,'estado',v.estado,'dia',(v.terminado_en at time zone 'America/Argentina/Buenos_Aires')::date,'por',v.actualizado_por) $$;
-- Un producto: sus lotes terminados y quién lo lleva.
create or replace function public.vencimientos_producto(p_clave text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.vencimientos_exigir();
 return jsonb_build_object('clave',p_clave,'terminados',coalesce((select jsonb_agg(public.vencimiento_terminado(v,p.nombre) order by v.lote desc) from public.vencimientos v left join public.productos p on p.id=v.producto_id where v.clave=p_clave and v.estado<>'activo'),'[]'),
  'clientes',public.vencimientos_clientes(p_clave));
end $$;
-- El historial: los últimos 300 lotes terminados. De un producto en especial se ven todos en su ficha.
create or replace function public.vencimientos_historial() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.vencimientos_exigir();
 return coalesce((select jsonb_agg(public.vencimiento_terminado(v,p.nombre) order by v.terminado_en desc,v.id) from (select * from public.vencimientos where estado<>'activo' order by terminado_en desc limit 300) v left join public.productos p on p.id=v.producto_id),'[]');
end $$;

-- Anotar un lote o corregirlo. Si viene la cantidad es que se contó: lo vendido se empieza a descontar de nuevo desde ahí. La respuesta trae todo al día: no hace falta otra consulta.
create or replace function public.vencimiento_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vencimientos; k uuid:=(p->>'id')::uuid; prod text:=public.op_texto(p->>'producto',200); f date:=(p->>'vence')::date; ti text; hay boolean;
 c numeric:=round((p->>'cantidad')::numeric,3); e numeric:=round((p->>'entraron')::numeric,3); u text:=p->>'unidad'; conto boolean:=p->>'cantidad' is not null; quien text:=public.auditoria_usuario(auth.uid());
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.vencimientos');
 if k is null then raise exception 'Falta el identificador'; end if;
 select * into r from public.vencimientos where id=k for update;hay:=found;
 if not hay and (prod is null or not exists(select from public.productos where nombre=prod and eliminado_en is null)) then raise exception 'Elegí un producto de la lista'; end if;
 -- Cualquier fecha vale: si es rara, la pantalla avisa y se guarda igual.
 if f is null then raise exception 'Elegí la fecha de vencimiento'; end if;
 if hay then c:=coalesce(c,r.cantidad);u:=coalesce(u,r.unidad); end if;
 if c is null or c<=0 or c>1000000 then raise exception 'Poné la cantidad'; end if;
 if u is null or u not in ('caja','unidad','kg','tira') then raise exception 'Elegí la medida'; end if;
 e:=greatest(coalesce(e,r.entraron,c),c);
 ti:=coalesce(nullif(p->>'tipo',''),r.tipo,public.vencimiento_tipo(prod));
 if ti not in ('fresco','seco') then raise exception 'Elegí si es fresco o seco'; end if;
 if not hay then
  insert into public.vencimientos(id,producto,vence,cantidad,unidad,tipo,usuario,autor) values(k,prod,f,c,u,ti,auth.uid(),quien) returning * into r;
 -- Repetir el mismo envío no cambia nada.
 elsif (r.vence,r.cantidad,r.entraron,r.unidad,r.tipo) is distinct from (f,c,e,u,ti) or conto and r.version=(p->>'version')::integer then
  if r.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cambió este lote. Actualizá y revisalo.' using errcode='40001'; end if;
  if r.estado<>'activo' then raise exception 'Ese lote ya está terminado'; end if;
  update public.vencimientos set vence=f,cantidad=c,contado_en=case when conto then now() else contado_en end,entraron=e,unidad=u,tipo=ti,ediciones=ediciones+1,version=version+1,actualizado_en=now(),actualizado_por=quien where id=k returning * into r;
 end if;
 -- Fresco o seco es del producto: vale para todos sus lotes.
 update public.vencimientos set tipo=ti where clave=r.clave and tipo<>ti;
 return public.vencimientos_todo()||jsonb_build_object('hecho',jsonb_build_object('id',r.id,'version',r.version,'lote',r.lote));
end $$;

-- «Se terminó», «Ya se sacó», «Deshacer» y «Devolver». Al volver a la lista sigue con la cuenta que tenía.
create or replace function public.vencimiento_terminar(p_id uuid,p_version integer,p_estado text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vencimientos; q numeric;
begin
 perform public.vencimientos_exigir();
 if p_estado is null or p_estado not in ('activo','terminado','vencido') then raise exception 'Revisá los datos'; end if;
 select * into r from public.vencimientos where id=p_id for update;
 if not found then raise exception 'Ese lote ya no está. Actualizá la pantalla.' using errcode='40001'; end if;
 if r.estado<>p_estado then
  if r.version is distinct from p_version then raise exception 'Otro compañero cambió este lote. Actualizá y revisalo.' using errcode='40001'; end if;
  if p_estado='activo' then q:=null; elsif r.estado<>'activo' then q:=r.quedaron; else select r.cantidad-x.vendidos into q from public.vencimientos_vendidos(array[r.clave]) x where x.id=r.id; end if;
  update public.vencimientos set estado=p_estado,quedaron=q,terminado_en=case when p_estado='activo' then null else coalesce(terminado_en,now()) end,version=version+1,actualizado_en=now(),actualizado_por=public.auditoria_usuario(auth.uid()) where id=p_id returning * into r;
 end if;
 return public.vencimientos_todo()||jsonb_build_object('hecho',jsonb_build_object('id',r.id,'version',r.version,'lote',r.lote));
end $$;

-- Para lo que se anotó por error. Si era el último número de ese producto, el próximo lote lo vuelve a usar.
create or replace function public.vencimiento_borrar(p_id uuid,p_version integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vencimientos;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.vencimientos');
 select * into r from public.vencimientos where id=p_id for update;
 if found then
  if r.version is distinct from p_version then raise exception 'Otro compañero cambió este lote. Actualizá y revisalo.' using errcode='40001'; end if;
  if r.compra_id is not null then raise exception 'Este lote vino de una compra: sacale el vencimiento en Compras.'; end if;
  delete from public.vencimientos where id=p_id;
 end if;
 return public.vencimientos_todo();
end $$;

create or replace function public.vencimientos_avisar_antes(p_dias integer) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.alertas');
 if p_dias is null or p_dias not between 1 and 120 then raise exception 'Elegí entre 1 y 120 días'; end if;
 update public.vencimientos_config set avisar=p_dias where id and avisar<>p_dias;
 return public.vencimientos_todo();
end $$;

-- ── Si Compras ya estaba, sus vencimientos entran ahora ───────────
-- Solo lo que todavía no venció, en el orden en que llegó y contado desde que se controló la compra. Lo que ya estaba anotado queda como está.
do $$ begin
 if to_regclass('public.compras') is null then return; end if;
 insert into public.vencimientos(id,producto,vence,cantidad,unidad,compra_id,tipo,usuario,autor,contado_en,creado_en)
  select (l->>'id')::uuid,l->>'producto',(l->>'vence')::date,(l->>'cantidad')::numeric,l->>'unidad',c.id,public.vencimiento_tipo(l->>'producto'),c.usuario,coalesce(c.controlada_por,c.autor),coalesce(c.controlada_en,c.creado_en),coalesce(c.controlada_en,c.creado_en)
  from public.compras c, jsonb_array_elements(c.items) l where c.tipo is not null and c.eliminado_en is null and c.factura_id is null and (l->>'vence')::date>=public.op_hoy() order by c.creado_en,(l->>'vence')::date
 on conflict(id) do nothing;
end $$;

-- ── Quién puede llamar cada función ───────────────────────────────
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('vencimientos_avisar','vencimiento_preparar','vencimiento_tipo','vencimiento_medida','vencimientos_ventas','vencimientos_vendidos','vencimientos_clientes','vencimientos_todo','vencimientos_exigir','vencimiento_terminado',
   'vencimientos_resumen','vencimientos_leer','vencimientos_producto','vencimientos_historial','vencimiento_guardar','vencimiento_terminar','vencimiento_borrar','vencimientos_avisar_antes') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  -- Las demás solo se usan adentro de estas.
  if f::text ~ '^(public\.)?(vencimientos_(resumen|leer|producto|historial|avisar_antes)|vencimiento_(guardar|terminar|borrar))\(' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
