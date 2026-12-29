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
 console.log('Reparto Joaco: '+checks+' verificaciones OK');await db.close()
})().catch(e=>{console.error(e);process.exit(1)});
