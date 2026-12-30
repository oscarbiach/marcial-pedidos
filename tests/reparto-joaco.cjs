// Regression tests against the actual Joaco migration in an isolated PGlite DB.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
(async()=>{
 const db=new PGlite(),v='10000000-0000-0000-0000-000000000001',prod='20000000-0000-0000-0000-000000000001';
 await db.exec(`
 create schema auth;create schema marcial_roles;create schema reparto_v2;
 create function auth.uid() returns uuid language sql stable as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
 create function marcial_roles.efectivos(uuid) returns jsonb language sql as $$select '{"menu.reparto":true}'::jsonb$$;
 create function public.auditoria_usuario(uuid) returns text language sql as $$select 'Prueba'::text$$;
 create function public.marcial_puede(k text) returns boolean language sql as $$select k<>coalesce(current_setting('test.denied',true),'')$$;
 create function public.marcial_exigir(k text) returns void language plpgsql as $$begin if not public.marcial_puede(k) then raise exception 'Sin permiso %',k;end if;end$$;
 create table public.pedidos(id text primary key,cliente text default 'Cliente',direccion text,cliente_id uuid,direccion_id uuid,turno text default 'manana',fecha_entrega date default current_date,estado text default 'Pendiente',eliminado_en timestamptz,retiro boolean default false,pago_confirmado boolean default false,remito_hecho boolean default false,notas text);
 create table public.clientes(id uuid,nombre_key text,direccion text,latitud numeric,longitud numeric,eliminado_en timestamptz,ubicacion_pendiente boolean);
 create table public.cliente_direcciones(id uuid,latitud numeric,longitud numeric);
 create table public.productos(id uuid primary key,nombre text);
 create table public.prep_productos(nombre text primary key,frio boolean,se_pesa boolean);
 create table public.pedido_items(id bigint primary key,pedido_id text,producto text,producto_id uuid,medida text,cantidad numeric,fetear boolean default false,sin_cuero boolean default false,orden int default 0);
 create table public.prep_items(item_id bigint primary key,separado boolean default false,medida_real text,peso numeric,foto text,fotos_extra text[],falta boolean,enviado numeric,sustituto text,sustituto_cantidad numeric,sustituto_medida text,sustituye numeric,sustituto_peso numeric,sustituto_foto text,sustituto_fotos_extra text[]);
 create table public.prep_cola(pedido_id text primary key,etapa text,version int default 1);
 create table reparto_v2.viaje(id uuid primary key,fecha date,nombre text,prueba boolean default false,version int default 1,estado text default 'Preparando',creado timestamptz default now(),salida timestamptz,finalizado_en timestamptz,retorno_en timestamptz,cierre timestamptz);
 create table reparto_v2.parada(pedido text primary key,viaje uuid,pos int,demo jsonb,armado jsonb default '{}',remito_demo boolean default false,instruccion text,importe numeric,firma text,lineas jsonb,controles jsonb default '{}',cargas jsonb default '{}',llegada timestamptz,bajas jsonb default '{}',resultado text,incidencia text,vuelta_ok boolean default false,pago text,confirmado boolean default false,novedad text,unique(viaje,pos) deferrable initially deferred);
 create table reparto_v2.evento(id uuid primary key,viaje uuid,actor uuid,fecha timestamptz default now(),accion text,datos jsonb);
 create function public.prep_medida(i pedido_items,medida_real text) returns text language sql as $$select coalesce(medida_real,i.medida)$$;
 create function public.prep_firma(text) returns text language sql as $$select 'firma'::text$$;
 create function public.prep_pesos_revisados(text) returns void language sql as $$select$$;
 create function public.prep_validar(k text) returns void language plpgsql as $$begin if exists(select from pedido_items i left join prep_items x on x.item_id=i.id where i.pedido_id=k and not coalesce(x.separado,false)) then raise exception 'Productos pendientes';end if;end$$;
 create function reparto_v2.ver(k text) returns jsonb language sql stable as $$
 select coalesce((select to_jsonb(g) from reparto_v2.parada g where g.pedido=k),'{}')||jsonb_build_object('pedido',k,'cliente',k,'etapa',(select etapa from public.prep_cola where pedido_id=k),'remito',(select remito_hecho from public.pedidos where id=k),'vigente',true,'pagado',false,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id::text,'producto',i.producto,'cantidad',i.cantidad,'medida',coalesce(i.medida,'unidad')) order by orden,id) from pedido_items i where i.pedido_id=k),'[]'))$$;
 insert into reparto_v2.viaje(id,fecha,nombre) values('${v}',current_date,'Ruta QA');
 insert into public.pedidos(id) values('A'),('B'),('C'),('D');
 insert into public.prep_cola(pedido_id,etapa) values('A','listo'),('B','listo'),('C','listo'),('D','listo');
 insert into reparto_v2.parada(pedido,viaje,pos) values('A','${v}',1),('B','${v}',2),('C','${v}',3),('D','${v}',4);
 insert into public.productos values('${prod}','Queso Azul Don Cristobaal');
 insert into public.prep_productos values('Queso Azul Don Cristobaal',true,true),('Pan clásico',false,false),('Queso Azul 1/2 x4u',true,false);
 insert into public.pedido_items(id,pedido_id,producto,producto_id,cantidad,orden) values
 (1,'A','Queso Azul Don Cristobaal 1/2 horma',null,1,1),(2,'A','roquefort don cristobal 2.57kg',null,1,2),
 (3,'A','Variante libre','${prod}',1,3),(4,'A','Pan clásico',null,1,4),(5,'A','Papas Simplot',null,1,5),(6,'A','Queso Azul 1/2 x4u',null,1,6);
 insert into prep_items(item_id,separado,foto) values(1,true,'foto1'),(2,true,'foto2'),(3,true,'foto3'),(4,false,'foto4'),(5,true,'foto5'),(6,true,'foto6');
 `);
 const sql=fs.readFileSync('supabase/migrations/20261218220500_reparto_joaco.sql','utf8');
 await db.exec(sql);await db.exec(sql);
 let checks=0;
 const check=(a,b)=>{assert.deepEqual(a,b);checks++};
 const fail=async(p,regex)=>{await assert.rejects(p,regex);checks++};
 const one=async(q,args=[])=>Object.values((await db.query(q,args)).rows[0])[0];
 const ficha=()=>one("select reparto_v2.ficha('A')");
 let a=await ficha();
 check(a.tareas.map(t=>t.zona),['Frío','Frío','Frío','Secos','Freezer','Frío']);
 check(a.tareas.map(t=>t.pesar),[true,true,true,false,false,false]);
 const version=()=>one('select version from reparto_v2.viaje where id=$1',[v]);
 const act=async(a,more={},ver)=>one('select marcial_viajes($1::jsonb)',[JSON.stringify({a,v,version:ver??await version(),op:randomUUID(),...more})]);
 await fail(act('consigna',{k:'A',modo:'Cobrar',documentar:'si'}),/Faltan productos|Productos pendientes/);
 await db.exec("update prep_items set separado=true where item_id=4");
 await act('consigna',{k:'A',modo:'Cobrar',documentar:'si'});check((await ficha()).remito,true);
 await db.exec("update reparto_v2.parada set controles='{\"1\":true}',firma='firma',lineas='[]' where pedido='A'");
 await act('desmarcarRemito',{k:'A'});a=await ficha();
 check(a.remito,false);check(a.controles,{});check(a.lineas,null);check(a.firma,null);check(a.instruccion,'Cobrar');check(a.tareas[0].imagenes,['foto1']);
 await act('consigna',{k:'A',modo:'Cobrar',documentar:'si'});
 await db.exec("update reparto_v2.parada set cargas='{\"_parcial\":{\"1\":true}}' where pedido='A'");
 await fail(act('desmarcarRemito',{k:'A'}),/iniciar la carga/);
 await db.exec("update reparto_v2.parada set cargas='{}' where pedido='A';select set_config('test.denied','pedido.desmarcar_remito',false)");
 await fail(act('desmarcarRemito',{k:'A'}),/Sin permiso/);
 await db.exec("select set_config('test.denied','',false)");
 // The control payload must be the complete current list, including dry goods.
 await db.exec("update pedidos set remito_hecho=true;insert into pedido_items(id,pedido_id,producto,cantidad) values(7,'B','Pan clásico',1),(8,'C','Pan clásico',1),(9,'D','Pan clásico',1);insert into prep_items(item_id,separado) values(7,true),(8,true),(9,true)");
 await fail(act('controlPedido',{k:'A',items:(await ficha()).items.filter(x=>x.id!=='4')}),/Cambió el pedido/);
 // Replay the exact durable request after losing its first response.
 const control={k:'A',items:(await ficha()).items,op:randomUUID(),detalle:'no'},antesControl=await version();
 await act('controlPedido',control,antesControl);
 await act('controlPedido',control,antesControl);
 check(await version(),antesControl+1);
 check(await one("select count(*)::int from reparto_v2.evento where id=$1",[control.op]),1);
 await fail(act('controlPedido',{...control,items:[]},antesControl),/viaje cambió/i);
 check(Object.keys((await ficha()).controles).sort(),['1','2','3','4','5','6']);
 // La app junta sola las marcas de dos equipos: el orden de carga lo sigue cuidando la base.
 const de=async k=>(await one('select reparto_v2.ficha($1)',[k])),carga=async(a,k,mas={})=>act(a,{k,items:(await de(k)).items,...mas});
 await fail(carga('cargaParcial','A',{marcas:{1:true}}),/desde la última parada/);
 for(const k of ['B','C','D'])await carga('controlPedido',k);
 await fail(carga('cargaParcial','A',{marcas:{1:true}}),/desde la última parada/);
 for(const k of ['D','C','B'])await carga('cargaPedido',k);
 await carga('cargaParcial','A',{marcas:{1:true}});await carga('cargaParcial','A',{marcas:{1:true,3:true}});
 check((await de('A')).cargas,{_parcial:{1:true,3:true}});
 await carga('cargaPedido','A');check(Object.keys((await de('A')).cargas).sort(),['1','2','3','4','5','6']);
 await db.exec("update reparto_v2.parada set cargas='{}';update reparto_v2.parada set controles='{}',lineas=null,firma=null where pedido<>'A'");
 await db.exec("update reparto_v2.viaje set estado='En la calle',salida=now();update reparto_v2.parada set resultado='Entregado' where pedido='A';update reparto_v2.parada set llegada=now() where pedido='B'");
 const ids=()=>one("select array_agg(pedido order by pos) from reparto_v2.parada");
 await fail(act('ordenarCalle',{ids:['A','B','D','C']}),/Confirmá/);
 await fail(act('ordenarCalle',{ids:['A','B','D','D'],carga_confirmada:'si'}),/se repiten/);
 await fail(act('ordenarCalle',{ids:['A','D','C','B'],carga_confirmada:'si'}),/no se pueden mover/);
 await fail(act('ordenarCalle',{ids:['C','B','D','A'],carga_confirmada:'si'}),/no se pueden mover/);
 const anterior=await version();
 await act('ordenarCalle',{ids:['A','B','D','C'],carga_confirmada:'si'});check(await ids(),['A','B','D','C']);
 await fail(act('ordenarCalle',{ids:['A','B','C','D'],carga_confirmada:'si'},anterior),/viaje cambió/i);
 await db.exec("select set_config('test.denied','reparto.llegar',false)");
 await fail(act('ordenarCalle',{ids:['A','B','C','D'],carga_confirmada:'si'}),/Sin permiso/);
 check(await ids(),['A','B','D','C']);check(await one("select resultado from reparto_v2.parada where pedido='A'"),'Entregado');check(await one("select llegada is not null from reparto_v2.parada where pedido='B'"),true);
 await fail(act('desmarcarRemito',{k:'A'}),/desmarcar el remito/);
 // Problemas del 23/12: foto de entrega equivocada y editar sin «Crear clientes».
 await db.exec(`alter table reparto_v2.parada add column if not exists foto text,add column if not exists comprobante text;
 create schema if not exists storage;create table if not exists storage.objects(bucket_id text,name text);
 alter table clientes add column if not exists nombre text;
 create table cl(nombre text,nombre_key text generated always as (lower(trim(nombre))) stored unique,direccion text);drop table clientes;alter table cl rename to clientes;
 create function exigir_cliente() returns trigger language plpgsql as $$begin perform marcial_exigir(case when tg_op='INSERT' then 'clientes.crear' else 'clientes.editar' end);return new;end$$;
 create trigger t before insert or update on clientes for each row execute function exigir_cliente();
 insert into clientes(nombre,direccion) values('Cliente','Calle 1');
 create function editar_pedido(p jsonb,its jsonb) returns jsonb language plpgsql as $$
begin
 update pedidos set notas=p->>'notas' where id=p->>'id';
 insert into clientes(nombre,direccion) values(p->>'cliente',nullif(p->>'direccion',''))
  on conflict(nombre_key) do update set direccion=coalesce(nullif(clientes.direccion,''), excluded.direccion);
 return jsonb_build_object('ok',true);
end$$;
 select set_config('test.denied','clientes.crear',false);`);
 const editar=c=>one('select editar_pedido($1::jsonb,$2::jsonb)',[JSON.stringify({id:'B',cliente:c,direccion:'Calle 2',notas:c}),'[]']);
 await fail(editar('Cliente'),/Sin permiso clientes.crear/);
 const fix=fs.readFileSync('supabase/migrations/20261223200000_editar_pedido_y_quitar_foto_entrega.sql','utf8');
 await db.exec(fix);await db.exec(fix);
 check(await editar('Cliente'),{ok:true});check(await editar('Nuevo'),{ok:true});
 check(await one("select count(*)::int from clientes"),1);check(await one("select direccion from clientes"),'Calle 1');
 await db.exec("select set_config('test.denied','',false)");
 await editar('Nuevo');check(await one("select count(*)::int from clientes"),2);
 const foto='00000000-0000-0000-0000-000000000001/'+v+'/x.jpg';
 await fail(act('foto',{k:'B',archivo:foto}),/No se recibió la foto/);
 await db.query("insert into storage.objects values('marcial-viajes',$1)",[foto]);
 const fotoB=()=>one("select foto from reparto_v2.parada where pedido='B'");
 await act('foto',{k:'B',archivo:foto});check(await fotoB(),foto);
 await fail(act('foto',{k:'B',archivo:'otra',quitar:'si'}),/La foto cambió/);
 await db.exec("select set_config('test.denied','reparto.quitar_foto',false)");
 await fail(act('foto',{k:'B',archivo:foto,quitar:'si'}),/Sin permiso/);
 await db.exec("select set_config('test.denied','',false)");
 const quitar={k:'B',archivo:foto,quitar:'si',op:randomUUID(),detalle:'no'},antesFoto=await version();
 await act('foto',quitar,antesFoto);await act('foto',quitar,antesFoto);
 check(await fotoB(),null);check(await version(),antesFoto+1);
 // Finalizar desde la PC: mismo paso y mismos permisos que en el celular. Queda anotado de dónde vino.
 const denegar=k=>db.query("select set_config('test.denied',$1,false)",[k]),fin=()=>one("select finalizado_en is not null from reparto_v2.viaje where id=$1",[v]);
 await fail(act('finalizar',{desde:'pc'}),/fuera de etapa/);
 await db.exec("alter table reparto_v2.parada add column if not exists efectivo_cobrado numeric;update reparto_v2.viaje set estado='Regreso'");
 await fail(act('finalizar',{desde:'pc'}),/paradas pendientes/);
 await db.exec("update reparto_v2.parada set resultado='Entregado',pago='Transferencia por verificar'");
 await fail(act('rendir',{efectivo:0}),/todavía no finalizó/);
 for(const k of ['reparto.ruta','reparto.volver']){await denegar(k);await fail(act('finalizar',{desde:'pc'}),/Sin permiso/)}
 await denegar('');check(await fin(),false);
 const finPC={desde:'pc',op:randomUUID()},antesFin=await version();
 await act('finalizar',finPC,antesFin);await act('finalizar',finPC,antesFin);
 check(await fin(),true);check(await version(),antesFin+1);check(await one("select datos->>'desde' from reparto_v2.evento where id=$1",[finPC.op]),'pc');
 await fail(act('finalizar'),/Reparto finalizado/);
 await fail(act('rendir',{efectivo:0}),/transferencias por verificar/);
 await act('reabrir');check(await fin(),false);await act('finalizar',{desde:'pc'});
 for(const k of await ids())await act('verificar',{k});
 await act('rendir',{efectivo:0});check(await one("select estado from reparto_v2.viaje where id=$1",[v]),'Rendido');
 // 28 y 30/12: oficina cambia un pedido que ya está en una ruta.
 await db.exec(`alter table pedidos add column if not exists notas text;alter table reparto_v2.parada add column if not exists extra jsonb,add column if not exists entrega_en timestamptz;
 alter table clientes add column id uuid,add column latitud numeric,add column longitud numeric,add column eliminado_en timestamptz,add column ubicacion_pendiente boolean;
 create or replace function prep_firma(k text) returns text language sql stable as $$select md5(jsonb_build_array(cliente,direccion,notas,fecha_entrega,retiro,(select jsonb_agg(cantidad order by i.id) from pedido_items i where pedido_id=k))::text) from pedidos where id=k$$;
 create or replace function ruta_productos_bajar(k text) returns jsonb language sql stable as $$select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'cantidad',cantidad) order by id),'[]') from pedido_items where pedido_id=k$$;
 drop function if exists prep_confirmar(text,text,text,text,boolean);drop function if exists prep_cargar(text,text,text);
 create function prep_confirmar(k text,f text,q text,a text,v boolean) returns jsonb language plpgsql as $$begin if f is distinct from prep_firma(k) then raise exception 'El pedido cambió. Revisá el resumen actualizado.' using errcode='40001';end if;return '{}';end$$;
 create function prep_cargar(k text,f text,q text) returns jsonb language plpgsql as $$begin if (select retiro from pedidos where id=k) then raise exception 'El pedido ya no está disponible para reparto';end if;update pedidos set estado='Despachado' where id=k;return '{}';end$$;`);
 let nro=0;
 const nuevaRuta=async(estado,cargadas=estado!=='Preparando')=>{
  const w=randomUUID(),ks=[1,2,3].map(n=>'R'+(++nro));
  await db.query("insert into reparto_v2.viaje(id,fecha,nombre,estado,salida) values($1,current_date,'Ruta',$2::text,case when $2::text<>'Preparando' then now() end)",[w,estado]);
  for(const [j,k] of ks.entries()){
   await db.query("insert into pedidos(id,remito_hecho) values($1,true)",[k]);await db.query("insert into prep_cola(pedido_id,etapa) values($1,'listo')",[k]);
   await db.query("insert into pedido_items(id,pedido_id,producto,cantidad) values($1,$2,'Pan clásico',2)",[900+nro*10+j,k]);
   await db.query("insert into reparto_v2.parada(instruccion,pedido,viaje,pos,lineas,firma,controles,cargas) select 'Cobrar',$1,$2,$3,ruta_productos_bajar($1),prep_firma($1),'{\"x\":true}',case when $4 then '{\"x\":true}'::jsonb else '{}' end",[k,w,j+1,cargadas])
  }
  return {w,ks,ver:()=>one('select version from reparto_v2.viaje where id=$1',[w]),estado:()=>one('select estado from reparto_v2.viaje where id=$1',[w]),
   det:()=>one("select marcial_viajes(jsonb_build_object('a','detalle','v',$1::text))",[w]),
   paradas:async()=>(await db.query('select pedido,pos,resultado,novedad from reparto_v2.parada where viaje=$1 order by pos',[w])).rows.map(r=>[ks.indexOf(r.pedido),r.pos,r.resultado,r.novedad]),
   op:async(a,k,mas={})=>one('select marcial_viajes($1::jsonb)',[JSON.stringify({a,v:w,k,version:await one('select version from reparto_v2.viaje where id=$1',[w]),op:randomUUID(),...mas})])}
 };
 const retiro=(k,x)=>db.query('update pedidos set retiro=$2 where id=$1',[k,x]);
 const entregar=async(r,k,nota)=>{
  if(!await one('select llegada is not null from reparto_v2.parada where pedido=$1',[k]))await r.op('llegue',k);
  const items=await one('select lineas from reparto_v2.parada where pedido=$1',[k]);
  await r.op('bajaPedido',k,{items,bajas:Object.fromEntries(items.map(t=>[t.id,{n:t.cantidad}]))});await r.op('entrega',k,{pago:'Pendiente',nota})
 };
 // Así frenaba antes: la entrega de un pedido con otra fecha no se podía anotar.
 const antes=await nuevaRuta('En la calle');await db.query("update pedidos set fecha_entrega=current_date+1 where id=$1",[antes.ks[0]]);
 await fail(entregar(antes,antes.ks[0]),/Pedido modificado/);
 const cambios=fs.readFileSync('supabase/migrations/20261230150000_cambios_con_ruta.sql','utf8');
 const previa=await one("select prosrc from pg_proc where proname='marcial_viajes'");
 await db.exec(cambios);await db.exec(cambios);
 await entregar(antes,antes.ks[0]);check((await antes.paradas())[0],[0,1,'Entregado',null]);check(await one('select estado from pedidos where id=$1',[antes.ks[0]]),'Despachado');
 // Preparando: sale solo, se reacomoda y avisa a los equipos.
 let r=await nuevaRuta('Preparando'),ver=await r.ver();
 await retiro(r.ks[0],true);check(await r.paradas(),[[1,1,null,null],[2,2,null,null]]);check(await r.ver(),ver+1);
 check((await r.det()).a_retiro.map(e=>[e.k,e.cliente,e.cargado]),[[r.ks[0],'Cliente',false]]);
 await fail(r.op('separar',r.ks[0],{i:'1',cantidad:2}),/fuera de esta ruta/);
 await db.query("update pedidos set notas='otra' where id=$1",[r.ks[1]]);check((await r.paradas()).length,2);
 await retiro(r.ks[0],false);check((await r.paradas()).length,2);
 await db.query("insert into reparto_v2.parada(pedido,viaje,pos,extra) values('EXTRA:1',$1,3,'{}')",[r.w]);
 await retiro(r.ks[1],true);check((await r.paradas()).length,2);await retiro(r.ks[2],true);check(await r.paradas(),[]);check(await r.estado(),'Cancelado');
 // Ya cargado: también sale y queda anotado que hay que bajarlo.
 r=await nuevaRuta('Preparando',true);await retiro(r.ks[1],true);check((await r.det()).a_retiro[0].cargado,true);check((await r.paradas()).length,2);
 // En la calle: se saltea sin subir la versión. Vuelve al final si era un error.
 r=await nuevaRuta('En la calle');ver=await r.ver();const [x,y,z]=r.ks;
 await retiro(y,true);check(await r.paradas(),[[1,1,'No entregado','Pasó a retiro'],[0,2,null,null],[2,3,null,null]]);check(await r.ver(),ver);
 await retiro(y,false);check(await r.paradas(),[[0,1,null,null],[2,2,null,null],[1,3,null,null]]);
 await retiro(y,true);await entregar(r,x);check(await one('select estado from pedidos where id=$1',[x]),'Despachado');
 // Ya llegó: no se le corta. Se anota y queda para que oficina lo cierre.
 await r.op('llegue',z);await retiro(z,true);await entregar(r,z,'Timbre roto');
 check((await r.paradas()).at(-1),[2,3,'Entregado','Timbre roto · Oficina cambió este pedido después de salir. Se entregó: falta cerrarlo en Pedidos.']);check(await one('select estado from pedidos where id=$1',[z]),'Pendiente');
 await retiro(z,false);await retiro(x,true);check((await r.paradas()).map(p=>p[2]),['No entregado','Entregado','Entregado']);check(await r.estado(),'Regreso');
 // Lo recibido en la vuelta ya no se reabre.
 await r.op('recibir',y);await retiro(y,false);check((await r.paradas())[0][2],'No entregado');
 r=await nuevaRuta('En la calle');for(const k of r.ks)await retiro(k,true);check(await r.estado(),'Regreso');await retiro(r.ks[0],false);check(await r.estado(),'En la calle');
 // Otros cambios en el camino: dirección (se rehace el remito) y productos.
 await db.query("update pedidos set direccion='Otra 1',remito_hecho=false where id=$1",[r.ks[0]]);await entregar(r,r.ks[0]);
 check((await r.paradas()).at(-1).slice(2),['Entregado','Oficina cambió este pedido después de salir. Revisá el remito.']);check(await one('select estado from pedidos where id=$1',[r.ks[0]]),'Despachado');
 r=await nuevaRuta('En la calle');await db.query('update pedido_items set cantidad=5 where pedido_id=$1',[r.ks[0]]);await entregar(r,r.ks[0]);
 check((await r.paradas())[0].slice(2),['Entregado','Oficina cambió este pedido después de salir. Se entregó: falta cerrarlo en Pedidos.']);check(await one('select estado from pedidos where id=$1',[r.ks[0]]),'Pendiente');
 // Quien organiza rutas también reordena la que está en la calle, sin el permiso del repartidor.
 r=await nuevaRuta('En la calle');const sinPermiso=k=>db.query("select set_config('test.denied',$1,false)",[k]),girar=ids=>r.op('ordenarCalle',null,{ids,carga_confirmada:'si'}),[o1,o2,o3]=r.ks;
 const orden=async()=>(await r.paradas()).map(p=>p[0]),lista=async()=>one("select public.marcial_viajes('{\"a\":\"lista\"}')");
 await sinPermiso('reparto.mi_ruta');await fail(girar([o3,o1,o2]),/Sin permiso reparto.mi_ruta/);check((await lista()).orden_calle,undefined);
 const enCalle=fs.readFileSync('supabase/migrations/20261230160000_orden_en_calle.sql','utf8'),sinOrden=await one("select prosrc from pg_proc where proname='marcial_viajes'");await db.exec(enCalle);await db.exec(enCalle);
 ver=await r.ver();await girar([o3,o1,o2]);check(await orden(),[2,0,1]);check(await r.ver(),ver+1);check((await lista()).orden_calle,true);
 await r.op('llegue',o3);await fail(girar([o1,o3,o2]),/no se pueden mover/);
 await sinPermiso('reparto.ruta');await fail(girar([o3,o2,o1]),/Sin permiso reparto.ruta/);check((await lista()).orden_calle,false);
 await sinPermiso('mapa.guardar');check((await lista()).orden_calle,false);await girar([o3,o2,o1]);check(await orden(),[2,1,0]);await sinPermiso('');
 const cerrar=fs.readFileSync('docs/orden-en-calle-deshacer.sql','utf8');await db.exec(cerrar);await db.exec(cerrar);check(await one("select prosrc from pg_proc where proname='marcial_viajes'"),sinOrden);
 // Deshacer deja la función como estaba y los pedidos vuelven a quedar en la ruta.
 const deshacer=fs.readFileSync('docs/cambios-con-ruta-deshacer.sql','utf8');await db.exec(deshacer);await db.exec(deshacer);
 check(await one("select prosrc from pg_proc where proname='marcial_viajes'"),previa);
 r=await nuevaRuta('Preparando');await retiro(r.ks[0],true);check((await r.paradas()).length,3);
 console.log('Reparto Joaco: '+checks+' verificaciones OK');await db.close()
})().catch(e=>{console.error(e);process.exit(1)});
