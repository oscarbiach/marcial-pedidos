-- Compras: quien recibe la mercadería manda la foto; un administrador la controla en la PC, elige si es factura o remito y carga los datos.
-- Control de repetidos, precio con o sin IVA y remitos unidos a su factura.
-- Va sobre la base con Feteo ya publicado. No necesita Alertas ni Ventas y retiros. Se deshace con docs/compras-deshacer.sql.
-- Solo agrega: no cambia pedidos, productos ni stock. Si está Alertas, los vencimientos cargados en una compra la alimentan; si llega después, toma los que ya había.
-- Todo se lee y se escribe por funciones: las tablas quedan cerradas. Se puede correr dos veces sin problema.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde
do $$ begin if to_regprocedure('public.op_fotos(jsonb,text)') is null then raise exception 'Primero va el archivo de Feteo'; end if; end $$;

-- ── Permisos ──────────────────────────────────────────────────────
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('menu.compras','Compras: mandar la foto',null,'Sacarle la foto a la factura o al remito que llega. No muestra costos ni fotos de otros',false),
 ('compras.controlar','Controlar compras y ver costos',null,'Ver todas las fotos, pasar los datos, los precios y los totales',true)
on conflict (clave) do nothing;
-- La foto la mandan los administradores y Soporte. El control queda para los administradores.
-- A cualquier otro se le da desde Administración. Lo que un administrador ya haya elegido se respeta.
update marcial_roles.puesto set reglas=jsonb_build_object('menu.compras',nombre in ('Administrador','Soporte'),'compras.controlar',nombre='Administrador')||reglas
 where not reglas ?& array['menu.compras','compras.controlar'];
update marcial_roles.control set version=version+1 where id;

-- ── Ayudas ────────────────────────────────────────────────────────
create or replace function public.op_clave(t text) returns text language sql immutable set search_path='' as
$$ select regexp_replace(translate(lower(coalesce(t,'')),'áéíóúüñ','aeiouun'),'[^a-z0-9]','','g') $$;
-- «La Paulina», «LA PAULINA S.A.» y «La Paulina SA» son el mismo proveedor.
create or replace function public.op_clave_proveedor(t text) returns text language sql immutable set search_path='' as $$
 select coalesce(nullif(replace(regexp_replace(x,'( (s ?a|s ?r ?l|s ?a ?s|s ?c ?a|s ?h|s ?a ?c ?i ?f?|s ?a ?i ?c))+$',''),' ',''),''),replace(x,' ',''))
 from (select btrim(regexp_replace(translate(lower(coalesce(t,'')),'áéíóúüñ','aeiouun'),'[^a-z0-9]+',' ','g')) x) z $$;
-- 0001-00012345 y 1-12345 son el mismo número; 1-23 y 12-3, no.
create or replace function public.op_clave_numero(t text) returns text language sql immutable set search_path='' as $$
 select nullif(array_to_string(array(select coalesce(nullif(ltrim(x,'0'),''),'0') from unnest(regexp_split_to_array(
  case when t ~ '^\s*\d{12,13}\s*$' then left(btrim(t),length(btrim(t))-8)||'-'||right(btrim(t),8) else lower(btrim(coalesce(t,''))) end,'[^a-z0-9]+')) x where x<>''),'-'),'')
$$;

-- ── Tabla ─────────────────────────────────────────────────────────
-- Sin tipo ni proveedor es una foto que espera el control; su fecha es la del día en que se cargó. autor: quién la cargó. controlada_por: quién la controló.
-- con_iva: si los precios cargados tienen el IVA incluido. factura_id: en qué factura quedó este remito.
-- items: producto es el de la lista o, si nadie lo eligió, tal como dice el papel. texto, codigo, kilos y bultos: cómo figura en el papel; quedan igual aunque se corrija lo demás.
create table if not exists public.compras(
 id uuid primary key, tipo text check(tipo in ('Factura','Remito')), proveedor text, proveedor_clave text,
 numero text, numero_clave text, fecha date not null, total numeric(14,2) check(total>0), con_iva boolean, items jsonb not null default '[]',
 fotos text[] not null default '{}', huellas text[] not null default '{}', nota text, factura_id uuid references public.compras(id), usuario uuid not null, autor text not null,
 creado_en timestamptz not null default now(), controlada_en timestamptz, controlada_por text, actualizado_en timestamptz not null default now(), actualizado_por text,
 version integer not null default 1, eliminado_en timestamptz, eliminado_por text, motivo text, check(factura_id is null or tipo='Remito'), check((tipo is null)=(proveedor is null) and (tipo is null)=(proveedor_clave is null)));
create unique index if not exists compras_unica on public.compras(tipo,proveedor_clave,numero_clave) where eliminado_en is null and numero_clave is not null;
create index if not exists compras_fecha on public.compras(fecha desc,creado_en desc) where eliminado_en is null;
create index if not exists compras_huellas on public.compras using gin(huellas);
create index if not exists compras_factura on public.compras(factura_id) where factura_id is not null;
create index if not exists compras_cargadas on public.compras(creado_en desc) where eliminado_en is null;
-- Aviso en vivo: viaja solo un número. Quien ya lo tiene no vuelve a consultar.
create table if not exists public.compras_pulso(id smallint primary key check(id=1), revision bigint not null);
insert into public.compras_pulso values(1,1) on conflict (id) do nothing;
alter table public.compras enable row level security;
alter table public.compras_pulso enable row level security;
revoke all on public.compras,public.compras_pulso from public,anon,authenticated;
grant select on public.compras_pulso to authenticated;
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists compras_pulso_ver on public.compras_pulso;
create policy compras_pulso_ver on public.compras_pulso for select to authenticated using((select public.marcial_puede('compras.controlar')));
do $$ begin
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='compras_pulso') then
  alter publication supabase_realtime add table public.compras_pulso;
 end if;
end $$;
-- Uno por compra guardada, aunque el guardado toque también sus remitos.
create or replace function public.compras_avisar() returns void language sql set search_path='' as $$ update public.compras_pulso set revision=revision+1 where id=1 $$;

-- ── Funciones ─────────────────────────────────────────────────────
create or replace function public.compra_json(c public.compras) returns jsonb language sql stable set search_path='' as $$
 select to_jsonb(c)-'usuario'-'proveedor_clave'-'numero_clave'||jsonb_build_object('remitos',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'numero',r.numero,'fecha',r.fecha,'fotos',r.fotos,'lineas',(select coalesce(jsonb_agg(l->>'id'),'[]') from jsonb_array_elements(r.items) l)) order by r.fecha,r.creado_en)
  from public.compras r where r.factura_id=c.id and r.eliminado_en is null),'[]')) $$;

-- Los vencimientos cargados en la compra alimentan las alertas, si Alertas está. Lo ya vendido o retirado no se toca.
create or replace function public.compra_vencimientos(c public.compras,quien text) returns void language plpgsql set search_path='' as $$
begin
 if to_regclass('public.vencimientos') is null then return; end if;
 delete from public.vencimientos v where v.compra_id=c.id and v.estado='activo' and not exists(select from jsonb_array_elements(c.items) l where (l->>'id')::uuid=v.id and l->>'vence' is not null);
 insert into public.vencimientos as v(id,producto,vence,cantidad,unidad,compra_id,tipo,usuario,autor)
  select (l->>'id')::uuid,l->>'producto',(l->>'vence')::date,(l->>'cantidad')::numeric,l->>'unidad',c.id,public.vencimiento_tipo(l->>'producto'),coalesce(auth.uid(),c.usuario),quien from jsonb_array_elements(c.items) l where l->>'vence' is not null
 on conflict(id) do update set producto=excluded.producto,vence=excluded.vence,cantidad=excluded.cantidad,unidad=excluded.unidad,compra_id=c.id,tipo=case when v.producto=excluded.producto then v.tipo else excluded.tipo end,
  visto=case when v.vence=excluded.vence then v.visto end,version=v.version+1,actualizado_en=now(),actualizado_por=quien
  -- Solo los propios y los que vienen de un remito unido a esta factura.
  where (v.compra_id=c.id or v.compra_id in (select id from public.compras where factura_id=c.id)) and v.estado='activo'
   and (v.producto,v.vence,v.cantidad,v.unidad,v.compra_id) is distinct from (excluded.producto,excluded.vence,excluded.cantidad,excluded.unidad,c.id);
end $$;

-- Los remitos que dejan de estar en una factura recuperan sus vencimientos.
create or replace function public.compra_soltar(p_factura uuid,quedan uuid[],quien text) returns void language plpgsql set search_path='' as $$
declare r public.compras;
begin
 for r in select * from public.compras where factura_id=p_factura and not id=any(quedan) for update loop
  if to_regclass('public.vencimientos') is not null then
   update public.vencimientos v set compra_id=r.id where v.compra_id=p_factura and exists(select from jsonb_array_elements(r.items) l where (l->>'id')::uuid=v.id);
  end if;
  update public.compras set factura_id=null,version=version+1,actualizado_en=now(),actualizado_por=quien where id=r.id returning * into r;
  perform public.compra_vencimientos(r,quien);
 end loop;
end $$;

-- La misma foto no entra dos veces: dice quién la cargó.
create or replace function public.compra_foto_libre(k uuid,hs text[]) returns void language plpgsql stable set search_path='' as $$
declare r public.compras;
begin
 if exists(select from unnest(hs) h where h !~ '^[0-9a-f]{64}$') then raise exception 'Foto inválida'; end if;
 select * into r from public.compras x where x.id<>k and x.eliminado_en is null and x.huellas && hs limit 1;
 if found then raise exception 'Esa foto ya está cargada%: la cargó % el %.',coalesce(' en la compra de '||r.proveedor,''),r.autor,to_char(r.creado_en at time zone 'America/Argentina/Buenos_Aires','DD/MM "a las" HH24:MI') using errcode='23505'; end if;
end $$;

-- Quien recibe la mercadería: solo la foto. Queda para controlar en la PC. p: {id,fotos,huellas}
create or replace function public.compra_cargar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.compras; k uuid:=(p->>'id')::uuid; fs text[]:=public.op_fotos(p->'fotos','compra'); hs text[];
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.compras');
 if k is null then raise exception 'Falta el identificador'; end if;
 if cardinality(fs)=0 then raise exception 'Sacá una foto'; end if;
 select coalesce(array_agg(value),'{}') into hs from jsonb_array_elements_text(coalesce(p->'huellas','[]'));
 perform pg_advisory_xact_lock(hashtextextended('compra',0));
 select * into c from public.compras where id=k;
 if found then
  if c.usuario<>auth.uid() then raise exception 'Esa carga es de otro compañero'; end if;
  if c.eliminado_en is not null then raise exception 'Esa carga se borró. Sacá la foto de nuevo.'; end if;
  -- Repetir el mismo envío devuelve lo guardado. Si no había llegado la respuesta y se agregó una hoja, se suma.
  if c.tipo is null and c.fotos<@fs and c.fotos<>fs then
   perform public.compra_foto_libre(k,hs);update public.compras set fotos=fs,huellas=hs where id=k returning * into c;perform public.compras_avisar();
  end if;
  return public.compra_cargada(c);
 end if;
 perform public.compra_foto_libre(k,hs);
 insert into public.compras(id,fecha,fotos,huellas,usuario,autor) values(k,public.op_hoy(),fs,hs,auth.uid(),public.auditoria_usuario(auth.uid())) returning * into c;
 perform public.compras_avisar();
 return public.compra_cargada(c);
end $$;

-- p: {id,version,tipo,proveedor,numero,fecha,total,con_iva,nota,fotos,huellas,remitos:[id],repetir,items:[{id,producto,texto,codigo,kilos,bultos,cantidad,unidad,precio,vence}]}
-- Si la compra era una foto sin controlar, queda controlada.
create or replace function public.compra_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.compras; r public.compras; k uuid:=(p->>'id')::uuid; t jsonb; prod text; papel text; q numeric; precio numeric; ven date; lineas jsonb:='[]'; ids uuid[]:='{}'; rem uuid[]; precios boolean:=false; igual boolean;
 prov text:=public.op_texto(p->>'proveedor',120); nro text:=public.op_texto(p->>'numero',40); f date:=(p->>'fecha')::date; tot numeric:=round((p->>'total')::numeric,2); iva boolean:=(p->>'con_iva')::boolean;
 fs text[]:=public.op_fotos(p->'fotos','compra'); hs text[]; n text:=public.op_texto(p->>'nota',400); quien text:=public.auditoria_usuario(auth.uid()); pk text; nk text;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('compras.controlar');
 if k is null then raise exception 'Falta el identificador'; end if;
 if coalesce(p->>'tipo','') not in ('Factura','Remito') then raise exception 'Elegí Factura o Remito'; end if;
 pk:=public.op_clave_proveedor(prov);nk:=public.op_clave_numero(nro);
 if pk='' then raise exception 'Escribí el proveedor'; end if;
 -- Cualquier fecha vale: si es rara, la pantalla avisa y se guarda igual.
 if f is null then raise exception 'Elegí la fecha del comprobante'; end if;
 if tot is not null and tot<=0 then raise exception 'Revisá el total'; end if;
 select coalesce(array_agg(value),'{}') into hs from jsonb_array_elements_text(coalesce(p->'huellas','[]'));
 select coalesce(array_agg(distinct value::uuid),'{}') into rem from jsonb_array_elements_text(coalesce(p->'remitos','[]'));
 if cardinality(rem)>0 and p->>'tipo'<>'Factura' then raise exception 'Solo una factura puede juntar remitos'; end if;
 for t in select value from jsonb_array_elements(coalesce(p->'items','[]')) loop
  prod:=public.op_texto(t->>'producto',200);papel:=public.op_texto(t->>'texto',200);q:=round((t->>'cantidad')::numeric,3);precio:=round((t->>'precio')::numeric,2);ven:=(t->>'vence')::date;
  -- Lo que se transcribió del papel vale como está escrito aunque no se elija un producto de la lista.
  -- Al editar o al pasar un remito a factura valen los productos que ya estaban, aunque después se hayan sacado de la lista.
  if prod is distinct from papel and not exists(select from public.productos where nombre=prod and eliminado_en is null)
   and not exists(select from public.compras x cross join lateral jsonb_array_elements(x.items) l where (x.id=k or x.id=any(rem)) and l->>'id'=t->>'id' and l->>'producto'=prod) then raise exception 'Elegí de la lista el producto %',coalesce(prod,'vacío'); end if;
  if q is null or q<=0 or q>1000000 then raise exception 'Revisá la cantidad de %',prod; end if;
  if coalesce(t->>'unidad','') not in ('caja','unidad','kg','tira') then raise exception 'Elegí la medida de %',prod; end if;
  if precio is not null and precio<=0 then raise exception 'Revisá el precio de %',prod; end if;
  precios:=precios or precio is not null;
  lineas:=lineas||jsonb_build_array(jsonb_build_object('id',(t->>'id')::uuid,'producto',prod,'texto',papel,'codigo',public.op_texto(t->>'codigo',60),'kilos',round((t->>'kilos')::numeric,3),'bultos',round((t->>'bultos')::numeric,3),'cantidad',q,'unidad',t->>'unidad','precio',precio,'vence',ven));
  ids:=ids||(t->>'id')::uuid;
 end loop;
 if jsonb_array_length(lineas)>150 or cardinality(ids)<>(select count(distinct x) from unnest(ids) x) then raise exception 'Revisá los productos'; end if;
 if cardinality(fs)=0 and jsonb_array_length(lineas)=0 then raise exception 'Sacá una foto o cargá los productos'; end if;
 if not precios then iva:=null; elsif iva is null then raise exception 'Elegí si los precios son con o sin IVA'; end if;
 perform pg_advisory_xact_lock(hashtextextended('compra',0));
 select * into c from public.compras where id=k for update;
 if c.eliminado_en is not null then raise exception 'Esa compra está eliminada'; end if;
 if c.factura_id is not null then raise exception 'Ese remito ya está en una factura. Sacalo de la factura para cambiarlo.'; end if;
 select c.id is not null and (c.tipo,c.proveedor,c.numero,c.fecha,c.total,c.con_iva,c.items,c.fotos,c.nota) is not distinct from (p->>'tipo',prov,nro,f,tot,iva,lineas,fs,n)
  and rem=array(select id from public.compras where factura_id=k order by id) into igual;
 if igual then return public.compra_json(c); end if; -- repetir el mismo envío devuelve lo guardado
 if c.id is not null and c.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cambió esta compra. Actualizá y revisala.' using errcode='40001'; end if;
 -- Repetidos seguros: el mismo número del mismo proveedor o la misma foto.
 select * into r from public.compras x where x.id<>k and x.eliminado_en is null and x.tipo=p->>'tipo' and x.proveedor_clave=pk and x.numero_clave=nk limit 1;
 if found then raise exception '% % de % ya está cargada (la cargó %)',r.tipo,r.numero,r.proveedor,r.autor using errcode='23505'; end if;
 perform public.compra_foto_libre(k,hs);
 -- Repetidos posibles: se pregunta antes de guardar.
 if not coalesce((p->>'repetir')::boolean,false) and (c.tipo,c.proveedor_clave,c.numero_clave,c.fecha,c.total) is distinct from (p->>'tipo',pk,nk,f,tot) then
  select * into r from public.compras x where x.id<>k and x.eliminado_en is null and x.tipo=p->>'tipo' and
   (x.proveedor_clave=pk and x.fecha=f and (x.numero_clave is null or nk is null) and (x.total=tot or x.total is null or tot is null)
    or x.proveedor_clave<>pk and x.numero_clave=nk and x.total=tot) order by x.creado_en desc limit 1;
  if found then raise exception 'Se parece a una ya cargada: % % de % del %, % (la cargó %).',lower(r.tipo),coalesce(r.numero,'sin número'),r.proveedor,to_char(r.fecha,'DD/MM/YYYY'),
   coalesce('total $ '||replace(replace(replace(to_char(r.total,'FM999,999,999,990.00'),',','x'),'.',','),'x','.'),'sin total'),r.autor using errcode='MR001'; end if;
 end if;
 if exists(select from unnest(rem) x where not exists(select from public.compras y where y.id=x and y.tipo='Remito' and y.eliminado_en is null and y.proveedor_clave=pk and coalesce(y.factura_id,k)=k)) then
  raise exception 'Uno de los remitos cambió o es de otro proveedor. Actualizá y revisalo.' using errcode='40001'; end if;
 if c.id is null then
  insert into public.compras(id,tipo,proveedor,proveedor_clave,numero,numero_clave,fecha,total,con_iva,items,fotos,huellas,nota,usuario,autor)
   values(k,p->>'tipo',prov,pk,nro,nk,f,tot,iva,lineas,fs,hs,n,auth.uid(),quien) returning * into c;
 else
  update public.compras set tipo=p->>'tipo',proveedor=prov,proveedor_clave=pk,numero=nro,numero_clave=nk,fecha=f,total=tot,con_iva=iva,
   items=lineas,fotos=fs,huellas=hs,nota=n,version=version+1,controlada_en=coalesce(controlada_en,case when tipo is null then now() end),controlada_por=coalesce(controlada_por,case when tipo is null then quien end),
   actualizado_en=now(),actualizado_por=quien where id=k returning * into c;
 end if;
 perform public.compra_soltar(k,rem,quien);
 update public.compras set factura_id=k,version=version+1,actualizado_en=now(),actualizado_por=quien where id=any(rem) and factura_id is null;
 perform public.compra_vencimientos(c,quien);
 perform public.compras_avisar();
 return public.compra_json(c);
end $$;

create or replace function public.compra_eliminar(p_id uuid,p_version integer,p_motivo text) returns void language plpgsql security definer set search_path='' as $$
declare c public.compras; m text:=public.op_texto(p_motivo,200); quien text:=public.auditoria_usuario(auth.uid());
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.compras');
 perform pg_advisory_xact_lock(hashtextextended('compra',0));
 select * into c from public.compras where id=p_id for update;
 -- Quien solo manda fotos puede borrar las suyas, mientras nadie las haya controlado.
 if not public.marcial_puede('compras.controlar') then
  if c.usuario is distinct from auth.uid() then raise insufficient_privilege using message='Solo podés borrar tus fotos'; end if;
  if c.tipo is not null then raise insufficient_privilege using message='Ya la controlaron en la PC. Pedile a un administrador que la borre.'; end if;
 end if;
 if not found then raise exception 'No se encontró la compra'; end if;
 if c.eliminado_en is not null then return; end if;
 if c.factura_id is not null then raise exception 'Ese remito ya está en una factura. Sacalo de la factura para eliminarlo.'; end if;
 if c.version is distinct from p_version then raise exception 'Otro compañero cambió esta compra. Actualizá y revisala.' using errcode='40001'; end if;
 -- Una foto que salió mal se borra sin explicaciones.
 if m is null and c.tipo is not null then raise exception 'Escribí el motivo'; end if;
 perform public.compra_soltar(p_id,'{}',quien);
 update public.compras set eliminado_en=now(),eliminado_por=quien,motivo=m where id=p_id;
 if to_regclass('public.vencimientos') is not null then delete from public.vencimientos where compra_id=p_id and estado='activo'; end if;
 perform public.compras_avisar();
end $$;

-- Lo último que se mandó, sin costos ni datos del comprobante. Quien no controla ve solo lo suyo: en la foto de una factura se leen los costos.
create or replace function public.compra_cargada(c public.compras) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',c.id,'version',c.version,'fotos',c.fotos,'autor',c.autor,'creado_en',c.creado_en,'controlada',c.tipo is not null) $$;
create or replace function public.compras_cargadas() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare todas boolean:=public.marcial_puede('compras.controlar');
begin
 perform public.marcial_exigir('menu.compras');
 return coalesce((select jsonb_agg(public.compra_cargada(c) order by c.creado_en desc) from (
  select * from public.compras where (todas or usuario=auth.uid()) and eliminado_en is null and cardinality(fotos)>0 and creado_en>now()-interval '7 days' order by creado_en desc limit 12) c),'[]');
end $$;

-- Qué producto de la lista eligieron antes para lo que ese proveedor escribe así en el papel, por nombre o por código.
-- Si no coinciden, gana el nombre: en una foto mala un código cambia de producto con un solo número mal leído.
-- p_lineas: los renglones leídos de la foto, [{codigo,texto}]. Contesta uno por renglón, en el mismo orden; vacío si nunca se eligió.
create or replace function public.compra_reconocer(p_proveedor text,p_lineas jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('compras.controlar');
 if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas)>150 then raise exception 'Revisá los productos'; end if;
 return (with antes as materialized(select l->>'producto' producto,public.op_clave(l->>'texto') texto,l->>'codigo' codigo,c.creado_en from public.compras c cross join lateral jsonb_array_elements(c.items) l
   where c.eliminado_en is null and c.proveedor_clave=public.op_clave_proveedor(p_proveedor) and c.creado_en>now()-interval '500 days' and l->>'producto'<>l->>'texto'
    and exists(select from public.productos where nombre=l->>'producto' and eliminado_en is null))
  select coalesce(jsonb_agg((select a.producto from antes a where a.codigo=nullif(x->>'codigo','') or a.texto=nullif(public.op_clave(x->>'texto'),'') order by (a.texto=public.op_clave(x->>'texto')) is true desc,a.creado_en desc limit 1) order by n),'[]')
  from jsonb_array_elements(p_lineas) with ordinality e(x,n));
end $$;

-- Las últimas 30. Las anteriores se piden con «Ver más» o buscando. p_antes: la última que ya se ve.
-- Cada precio se compara con la compra anterior del mismo producto, en la misma medida y con el mismo criterio de IVA.
create or replace function public.compras_leer(p_buscar text default null,p_antes uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare res jsonb; ant public.compras; b text:=public.op_texto(p_buscar,80);
begin
 perform public.marcial_exigir('compras.controlar');
 if p_antes is not null then select * into ant from public.compras where id=p_antes; end if;
 with precios as materialized(
   select c.id compra,l->>'id' linea,l->>'producto' producto,l->>'unidad' unidad,c.con_iva iva,(l->>'precio')::numeric precio,c.fecha,c.proveedor,c.creado_en,
    lag(jsonb_build_object('precio',(l->>'precio')::numeric,'fecha',c.fecha,'proveedor',c.proveedor)) over w previo, row_number() over(partition by l->>'producto',l->>'unidad',c.con_iva order by c.fecha desc,c.creado_en desc,c.id desc,l->>'id' desc) ultimo
   from public.compras c cross join lateral jsonb_array_elements(c.items) l where c.eliminado_en is null and c.factura_id is null and c.fecha>public.op_hoy()-500 and l->>'precio' is not null
   window w as (partition by l->>'producto',l->>'unidad',c.con_iva order by c.fecha,c.creado_en,c.id,l->>'id')),
  pagina as (select c.* from public.compras c where c.eliminado_en is null and c.factura_id is null and c.tipo is not null
    and (ant.id is null or (c.fecha,c.creado_en,c.id)<(ant.fecha,ant.creado_en,ant.id))
    and (b is null or (select bool_and(position(public.op_clave(w) in z.todo)>0) from regexp_split_to_table(b,'\s+') w,
     lateral (select public.op_clave(c.proveedor||coalesce(c.numero,'')||coalesce((select string_agg(concat(l->>'producto',' ',l->>'texto'),' ') from jsonb_array_elements(c.items) l),'')||coalesce((select string_agg(r.numero,'') from public.compras r where r.factura_id=c.id),'')) todo) z))
    order by c.fecha desc,c.creado_en desc,c.id desc limit 31),
  vista as (select * from pagina order by fecha desc,creado_en desc,id desc limit 30)
 select jsonb_build_object('mas',(select count(*)>30 from pagina),
  'compras',coalesce((select jsonb_agg(public.compra_json(v::public.compras)||jsonb_build_object('items',(select coalesce(jsonb_agg(l||jsonb_strip_nulls(jsonb_build_object('previo',pr.previo)) order by n),'[]')
    from jsonb_array_elements(v.items) with ordinality e(l,n) left join precios pr on pr.compra=v.id and pr.linea=l->>'id')) order by v.fecha desc,v.creado_en desc,v.id desc) from vista v),'[]'))
  -- Esto solo hace falta al abrir la pantalla.
  ||case when p_antes is null and b is null then jsonb_build_object(
   'revision',(select revision from public.compras_pulso),
   -- De lo más viejo a lo más nuevo: lo primero que llegó se controla primero.
   'pendientes',coalesce((select jsonb_agg(public.compra_json(r) order by r.creado_en) from (select * from public.compras where tipo is null and eliminado_en is null order by creado_en limit 100) r),'[]'),
   'precios',coalesce((select jsonb_agg(jsonb_build_object('compra',compra,'producto',producto,'unidad',unidad,'iva',iva,'precio',precio,'fecha',fecha,'proveedor',proveedor)) from precios where ultimo=1),'[]'),
   'remitos',coalesce((select jsonb_agg(public.compra_json(r) order by r.fecha desc,r.creado_en desc) from (select * from public.compras where tipo='Remito' and factura_id is null and eliminado_en is null and fecha>public.op_hoy()-90 order by fecha desc limit 60) r),'[]'),
   'proveedores',coalesce((select jsonb_agg(jsonb_build_object('nombre',nombre,'iva',iva) order by nombre) from (select (array_agg(x.nombre order by x.orden,x.nombre))[1] nombre,
     (array_agg(x.iva order by x.reciente desc) filter(where x.iva is not null))[1] iva from (select nombre,0 orden,null::boolean iva,null::timestamptz reciente from public.llegadas_proveedores
      union all select proveedor,1,con_iva,creado_en from public.compras where eliminado_en is null and tipo is not null) x group by public.op_clave_proveedor(x.nombre)) z),'[]')) else '{}' end into res;
 return res;
end $$;

-- ── Fotos ─────────────────────────────────────────────────────────
-- Quien controla las ve todas. Los demás, solo las suyas; también vale para subirlas, cuando la compra todavía no existe.
create or replace function public.compra_foto_permitida(n text) returns boolean language sql stable security definer set search_path='' as $$
 select public.marcial_puede('menu.compras') and (public.marcial_puede('compras.controlar') or not exists(select from public.compras where id=split_part(n,'/',2)::uuid and usuario<>auth.uid())) $$;
-- Cada carpeta la abre su módulo; si ese módulo no está, no se abre. Está igual en Compras y en Ventas y retiros, así pueden ir en cualquier orden.
create or replace function public.op_foto_permitida(n text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 if (n ~ '^(feteo|retiro|compra)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|pdf)$') is not true then return false; end if;
 if n like 'feteo/%' then return public.marcial_puede('menu.feteo'); end if;
 if n like 'retiro/%' then return public.marcial_puede('menu.retiros'); end if;
 if to_regprocedure('public.compra_foto_permitida(text)') is null then return false; end if;
 return public.compra_foto_permitida(n);
end $$;

-- ── Quién puede llamar cada función ───────────────────────────────
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('op_clave','op_clave_proveedor','op_clave_numero','compra_json','compra_vencimientos','compra_soltar','compra_foto_libre','compra_cargada','compras_avisar','compra_cargar','compras_cargadas','compra_reconocer','compra_guardar','compra_eliminar','compras_leer','compra_foto_permitida','op_foto_permitida') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  -- Las demás solo se usan adentro de estas.
  if f::text ~ '^(public\.)?(compra_(cargar|reconocer|guardar|eliminar)|compras_(cargadas|leer)|op_foto_permitida)\(' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
