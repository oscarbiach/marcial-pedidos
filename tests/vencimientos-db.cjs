// Vencimientos y Alertas (supabase/migrations/20261230120000_vencimientos.sql) sobre una base descartable con datos inventados:
// permisos, número de lote por producto, lo que viene de Compras, lo vendido de cada lote según Pedidos, quién lo lleva, terminar, devolver, historial y vuelta atrás.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:U}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8'),funcion=(f,re)=>re.exec(leer('supabase/migrations/'+f))[0];
const PUESTOS={Oscar:'Administrador',Joaquin:'Administrador',Thiago:'Administrador','Juan Marcos':'Soporte',Mateo:'Repartidor',PASILLO:'Puesto PASILLO'};
(async()=>{
 const db=new PGlite(),uno=async(s,p)=>(await db.query(s,p)).rows[0];
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema marcial_roles;create publication supabase_realtime;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;grant select,insert on storage.objects to authenticated;
 create table marcial_roles.catalogo(clave text primary key,titulo text not null,base text,ayuda text,sensible boolean not null default false);
 create table marcial_roles.puesto(id uuid primary key default gen_random_uuid(),nombre text unique,reglas jsonb not null);
 create table marcial_roles.cuentas(usuario uuid primary key,nombre text,baja timestamptz);
 create table marcial_roles.asignacion(usuario uuid primary key,puesto uuid references marcial_roles.puesto,excepciones jsonb not null default '{}');
 create table marcial_roles.control(id boolean primary key,version bigint not null);insert into marcial_roles.control values(true,7);
 insert into marcial_roles.puesto(nombre,reglas) values('Administrador','{"puestos.administrar":true}'),('Soporte','{}'),('Repartidor','{}'),('Puesto PASILLO','{}');
 create function marcial_roles.efectivos(u uuid) returns jsonb language sql stable set search_path='' as $$ select p.reglas||a.excepciones from marcial_roles.asignacion a join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u $$;
 create function public.marcial_puede(p text) returns boolean language sql stable security definer set search_path='' as $$ select coalesce((marcial_roles.efectivos(auth.uid())->>p)::boolean,false) $$;
 create function public.marcial_exigir(p text) returns void language plpgsql stable security definer set search_path='' as $$ begin
  if not public.marcial_puede(p) then raise insufficient_privilege using message='Tu puesto no permite esta acción: '||coalesce((select titulo from marcial_roles.catalogo where clave=p),p); end if; end $$;
 create function public.auditoria_usuario(u uuid) returns text language sql stable security definer set search_path='' as $$ select nombre from marcial_roles.cuentas where usuario=u $$;
 create table public.productos(id uuid primary key default gen_random_uuid(),nombre text unique,unidad text,unidades_por_caja integer default 0,caja_en text default 'u',se_fetea boolean default false,medidas text[],activo boolean,eliminado_en timestamptz);
 create table public.prep_productos(nombre text,frio boolean);create table public.llegadas_proveedores(nombre text);
 create table public.catalogo_decisiones(clave text primary key,texto text,estado text,producto_id uuid,autor text);
 create table public.clientes(id uuid primary key default gen_random_uuid(),nombre text,eliminado_en timestamptz,fusionado_en uuid);
 create table public.pedidos(id text primary key,fecha date,quien text,cliente text,cliente_id uuid,fecha_entrega date,estado text,fecha_despacho date,creado_en timestamptz default now(),eliminado_en timestamptz);
 create table public.pedido_items(id bigserial primary key,pedido_id text references public.pedidos on delete cascade,producto text,producto_id uuid,cantidad numeric,cantidad_entregada numeric,medida text,fetear boolean default false,en_unidades boolean default false,orden integer);
 create index on public.pedido_items(pedido_id);
 create table public.whatsapp_contacts(contact_key text primary key,phone_number_id text,phone_number text,display_name text,linked_client_name text,last_message_at timestamptz);
 create table public.whatsapp_access(user_id uuid primary key);
 create function public.wa_has_access() returns boolean language sql stable security definer set search_path='' as $$ select exists(select from public.whatsapp_access where user_id=auth.uid()) $$;`);
 await db.exec(funcion('20261119_catalogo_notas.sql',/create or replace function public\.gestion_key[\s\S]*?\$\$;/)+funcion('20261014_whatsapp_client_links.sql',/create or replace function public\.wa_name_key[\s\S]*?\$\$;/));
 const ids={};for(const [n,p] of Object.entries(PUESTOS)){ids[n]=U();await db.query('insert into marcial_roles.cuentas values($1,$2)',[ids[n],n]);await db.query('insert into marcial_roles.asignacion(usuario,puesto) select $1,id from marcial_roles.puesto where nombre=$2',[ids[n],p]);}
 const correr=async s=>{try{await db.exec(s)}catch(e){await db.exec('rollback').catch(()=>{});throw e}};
 const como=(quien,q,par=[])=>db.transaction(async t=>{await t.query("select set_config('test.uid',$1,true)",[ids[quien]]);await t.exec('set local role authenticated');return (await t.query(q,par)).rows;});
 const rpc=async(q,f,...a)=>(await como(q,`select public.${f}(${a.map((_,i)=>'$'+(i+1))}) r`,a.map(x=>x&&typeof x==='object'?JSON.stringify(x):x)))[0].r;
 const falla=(p,re,codigo)=>assert.rejects(p,e=>{assert.match(e.message,re);if(codigo)assert.equal(e.code,codigo);return true});
 const dia=n=>uno('select (op_hoy()+$1::int)::text f',[n]).then(x=>x.f);
 await assert.rejects(correr(leer('supabase/migrations/20261230120000_vencimientos.sql')),/Primero va el archivo de Feteo/);
 for(const f of ['20261228200000_feteo.sql','20261228210000_feteo_chips.sql','20261229190000_compras.sql','20261230120000_vencimientos.sql'])await correr(leer('supabase/migrations/'+f));
 const hoy=await dia(0);

 const JM='Juan Marcos',sql=leer('supabase/migrations/20261230120000_vencimientos.sql'),q=async(s,p)=>(await db.query(s,p)).rows;
 const pulso=()=>uno('select revision::int r from vencimientos_pulso').then(x=>x.r),leerTodo=(quien=JM)=>rpc(quien,'vencimientos_leer'),de=(r,id)=>r.lotes.find(x=>x.id===id);
 const poner=async(producto,dias,cantidad=4,unidad='caja',mas={})=>rpc(JM,'vencimiento_guardar',{id:U(),producto,vence:await dia(dias),cantidad,unidad,...mas});
 // Productos propios, con las ventas contadas a mano.
 const producto=async(nombre,mas={})=>{const p={unidad:'caja',unidades_por_caja:12,se_fetea:false,caja_en:'u',...mas};return (await uno('insert into productos(nombre,unidad,unidades_por_caja,se_fetea,caja_en,activo) values($1,$2,$3,$4,$5,true) returning id',[nombre,p.unidad,p.unidades_por_caja,p.se_fetea,p.caja_en])).id};
 let n=0;const vender=async(prod,hace,cantidad,{cliente='Uno',medida=null,estado='Despachado',fetear=false}={})=>{const id='v-'+(++n),f=await dia(-hace);
  await db.query("insert into clientes(nombre) select $1 where not exists(select from clientes where nombre=$1)",[cliente]);
  await db.query("insert into pedidos(id,fecha,quien,cliente,cliente_id,fecha_entrega,estado,fecha_despacho) select $1,$2::date,'Oscar',$3,id,$2::date,$4,case when $4='Despachado' then $2::date end from clientes where nombre=$3",[id,f,cliente,estado]);
  await db.query('insert into pedido_items(pedido_id,producto,cantidad,medida,fetear,orden) values($1,$2,$3,$4,$5,0)',[id,prod,cantidad,medida,fetear]);return id};
 await producto('Cremoso V');await producto('Aceite V');await producto('Jamón V',{unidad:'unidad',unidades_por_caja:4,se_fetea:true});

 // Quién puede
 for(const quien of ['Mateo','PASILLO']){await falla(rpc(quien,'vencimientos_leer'),/no permite/);await falla(rpc(quien,'vencimientos_resumen'),/no permite/);await falla(rpc(quien,'vencimientos_historial'),/no permite/);await falla(rpc(quien,'vencimiento_guardar',{id:U()}),/no permite/);}
 for(const t of ['vencimientos','vencimientos_config'])await falla(como(JM,'select * from '+t),/permission denied/);
 for(const f of ['vencimientos_todo()','vencimientos_ventas(current_date,array[]::text[])','vencimientos_vendidos(array[]::text[])',"vencimientos_clientes('x')"])await falla(como(JM,'select * from '+f),/permission denied/);
 await falla(como(JM,'update vencimientos_pulso set revision=0'),/permission denied/);assert.equal((await como(JM,'select revision from vencimientos_pulso')).length,1);assert.equal((await como('Mateo','select revision from vencimientos_pulso')).length,0);

 // Datos incompletos
 await falla(poner('no existe',5),/lista/);await falla(rpc(JM,'vencimiento_guardar',{id:U(),producto:'Cremoso V',cantidad:1,unidad:'caja'}),/fecha/);await falla(poner('Cremoso V',5,0),/cantidad/);await falla(poner('Cremoso V',5,null),/cantidad/);await falla(poner('Cremoso V',5,3,''),/medida/);

 // El número: por producto, desde 000, en el orden en que se anotan
 let p0=await pulso();const a={id:U(),producto:'Cremoso V',vence:await dia(5),cantidad:6,unidad:'caja'};let r=await rpc(JM,'vencimiento_guardar',a);
 assert.equal(r.hecho.lote,0);assert.equal(await pulso(),p0+1,'un aviso por cambio');assert.equal(r.resumen.revision,p0+1,'la respuesta ya trae el número del aviso');
 r=await rpc(JM,'vencimiento_guardar',a);assert.equal(r.lotes.length,1,'repetir el envío no duplica');assert.equal(await pulso(),p0+1);
 assert.equal((await poner('Aceite V',200)).hecho.lote,0,'otro producto empieza de nuevo');const b=(await poner('Cremoso V',19,4)).hecho;assert.equal(b.lote,1);r=await poner('Cremoso V',3,2);const c=r.hecho;assert.equal(c.lote,2,'aunque venza antes');
 assert.deepEqual(r.numeros,{'Cremoso V':3,'Aceite V':1});assert.deepEqual(r.lotes.map(x=>x.lote),[2,0,1,0],'primero lo que vence antes');
 // Uno terminado conserva su número; uno anotado por error se borra
 r=await rpc(JM,'vencimiento_terminar',c.id,c.version,'terminado');assert.ok(!de(r,c.id));assert.equal(r.numeros['Cremoso V'],3);
 r=await rpc(JM,'vencimiento_terminar',c.id,c.version,'terminado');assert.equal(r.hecho.version,2,'tocar dos veces no hace nada');await falla(rpc(JM,'vencimiento_terminar',c.id,1,'activo'),/Otro compañero/,'40001');
 r=await rpc(JM,'vencimiento_terminar',c.id,2,'activo');assert.equal(de(r,c.id).lote,2,'deshacer lo devuelve igual');r=await rpc(JM,'vencimiento_terminar',c.id,3,'terminado');
 const mal=(await poner('Cremoso V',9)).hecho;assert.equal(mal.lote,3);await falla(rpc(JM,'vencimiento_borrar',mal.id,9),/Otro compañero/);r=await rpc(JM,'vencimiento_borrar',mal.id,1);assert.equal(r.numeros['Cremoso V'],3);r=await rpc(JM,'vencimiento_borrar',mal.id,1);assert.ok(r.lotes,'borrar dos veces no falla');
 // Dos personas a la vez, y lo que queda corregido a mano
 r=await rpc(JM,'vencimiento_guardar',{...a,cantidad:5,version:1});assert.deepEqual([de(r,a.id).cantidad,de(r,a.id).entraron],[5,6],'quedan 5 de las 6 que entraron');await falla(rpc('Oscar','vencimiento_guardar',{...a,cantidad:4,version:1}),/Otro compañero/,'40001');
 r=await rpc(JM,'vencimiento_guardar',{...a,cantidad:6,entraron:6,version:2});
 // Si al producto le cambian el nombre, sigue la misma cuenta
 await db.query("update productos set nombre='Cremoso nuevo V' where nombre='Cremoso V'");r=await poner('Cremoso nuevo V',40);assert.equal(r.hecho.lote,3);assert.equal(de(r,a.id).producto,'Cremoso nuevo V');await rpc(JM,'vencimiento_borrar',r.hecho.id,1);await db.query("update productos set nombre='Cremoso V' where nombre='Cremoso nuevo V'");
 // Una fecha rara se guarda igual
 r=await rpc(JM,'vencimiento_guardar',{id:U(),producto:'Aceite V',vence:'2012-05-03',cantidad:1,unidad:'unidad'});assert.equal(de(r,r.hecho.id).va,'sacar');await rpc(JM,'vencimiento_borrar',r.hecho.id,1);

 // Fresco o seco: solo, y si se cambia vale para todos los de ese producto
 r=await poner('Jamón V',30,2,'unidad');const j=r.hecho;assert.equal(de(r,j.id).tipo,'fresco');assert.equal(de(r,a.id).tipo,'seco');
 r=await rpc(JM,'vencimiento_guardar',{...a,tipo:'fresco',version:3});assert.deepEqual(r.lotes.filter(x=>x.producto==='Cremoso V').map(x=>x.tipo),['fresco','fresco']);assert.equal(de(await poner('Cremoso V',90,1,'caja',{id:mal.id}),mal.id).tipo,'fresco');await rpc(JM,'vencimiento_borrar',mal.id,1);

 // Lo vendido de verdad. a: 6 cajas que vencen en 5 días; b: 4 cajas en 19 días. Entra en Alertas solo por la fecha.
 r=await leerTodo();const l=x=>{const y=de(r,x);return [y.quedan,y.va]},mira=async(...x)=>{r=await leerTodo();return x.map(l)};assert.deepEqual([l(a.id),l(b.id),l(j.id)],[[6,'vender'],[4,'vender'],[2,null]]);assert.ok(!('clientes' in r)&&!('sobran' in de(r,a.id)));
 // Lo que salió antes de anotarlo no cuenta; lo cargado después sí, aunque todavía no haya salido. Cajas y unidades se comparan.
 for(let i=1;i<8;i++){await vender('Cremoso V',i*7,1,{cliente:'Pizzería V'});await vender('Cremoso V',i*7+1,24,{cliente:'Rotisería V',medida:'unidad'});}await vender('Cremoso V',1,1,{cliente:'Rotisería V'});
 assert.deepEqual(await mira(a.id),[[6,'vender']]);const v1=await vender('Cremoso V',0,1,{estado:'Pendiente'});await vender('Cremoso V',0,24,{medida:'unidad'});assert.deepEqual(await mira(a.id,b.id),[[3,'vender'],[4,'vender']]);
 // Lo cancelado o borrado vuelve, y lo que faltó no se vendió
 await db.query("update pedidos set estado='Cancelado' where id=$1",[v1]);assert.deepEqual(await mira(a.id),[[4,'vender']]);await db.query("update pedidos set estado='Pendiente' where id=$1",[v1]);
 await db.query('update pedidos set eliminado_en=now() where id=$1',[await vender('Cremoso V',0,2)]);const v2=await vender('Cremoso V',0,2);await db.query('update pedido_items set cantidad_entregada=0 where pedido_id=$1',[v2]);assert.deepEqual(await mira(a.id),[[3,'vender']]);
 // Cuando se completa el que vence antes, sigue el próximo; si se vende más de lo anotado, no pasa nada
 const v3=await vender('Cremoso V',0,5);assert.deepEqual(await mira(a.id,b.id),[[0,'vender'],[2,'vender']],'el completo sigue en Alertas: lo saca una persona');await db.query('update pedido_items set cantidad=50 where pedido_id=$1',[v3]);assert.deepEqual(await mira(a.id,b.id),[[0,'vender'],[0,'vender']]);await db.query('delete from pedidos where id=$1',[v3]);
 // Un pedido cargado antes de contar el lote cuenta recién cuando sale otro día
 const v4=await vender('Cremoso V',0,1,{estado:'Pendiente'});await db.query("update pedidos set creado_en=now()-interval '3 days' where id=$1",[v4]);assert.deepEqual(await mira(a.id),[[3,'vender']]);await db.query("update pedidos set estado='Despachado',fecha_despacho=op_hoy() where id=$1",[v4]);assert.deepEqual(await mira(a.id),[[3,'vender']],'salió el mismo día: no se sabe si fue antes');
 await db.query("update vencimientos set contado_en=now()-interval '2 days' where id=$1",[a.id]);assert.deepEqual(await mira(a.id),[[1,'vender']],'ese y el de ayer');await db.query('delete from pedidos where id=$1',[v4]);assert.deepEqual(await mira(a.id),[[2,'vender']]);
 // Contarlo de nuevo arranca de lo contado; cambiar solo la fecha no toca la cuenta
 r=await rpc(JM,'vencimiento_guardar',{id:a.id,vence:await dia(6),version:de(r,a.id).version});assert.deepEqual([l(a.id),de(r,a.id).dias,de(r,a.id).unidad,de(r,a.id).entraron],[[2,'vender'],6,'caja',6]);
 const cuento={id:a.id,vence:await dia(5),cantidad:6,unidad:'caja',version:de(r,a.id).version};r=await rpc(JM,'vencimiento_guardar',cuento);assert.deepEqual(l(a.id),[6,'vender'],'la misma cantidad también es contar');const ver=de(r,a.id).version;r=await rpc(JM,'vencimiento_guardar',cuento);assert.equal(de(r,a.id).version,ver,'repetir el envío no cambia nada');
 // Si dice que siguen las 6, las 3 vendidas eran del otro; si faltaban, eran de este y al otro no le pasa nada
 assert.deepEqual(l(b.id),[1,'vender']);r=await rpc(JM,'vencimiento_guardar',{...cuento,cantidad:3,version:ver});assert.deepEqual([l(a.id),l(b.id),de(r,a.id).entraron],[[3,'vender'],[4,'vender'],6]);r=await rpc(JM,'vencimiento_guardar',{...cuento,cantidad:5,version:ver+1});assert.deepEqual([l(a.id),l(b.id)],[[5,'vender'],[2,'vender']]);r=await rpc(JM,'vencimiento_guardar',{...cuento,cantidad:3,version:ver+2});
 await vender('Cremoso V',0,2);assert.deepEqual(await mira(a.id,b.id),[[1,'vender'],[4,'vender']]);
 // Terminado se queda con lo suyo: no le pasa sus ventas al que sigue. Al devolverlo vuelve con la misma cuenta, aunque pase el tiempo
 r=await rpc(JM,'vencimiento_terminar',a.id,ver+3,'vencido');assert.deepEqual(l(b.id),[4,'vender']);let h=(await rpc(JM,'vencimientos_historial'))[0];assert.deepEqual([h.id,h.cantidad,h.entraron,h.estado],[a.id,1,6,'vencido']);await vender('Cremoso V',0,1);assert.deepEqual(await mira(b.id),[[3,'vender']],'lo que se vende después es del otro');
 r=await rpc(JM,'vencimiento_terminar',a.id,h.version,'activo');assert.deepEqual([l(a.id),l(b.id),de(r,a.id).lote],[[0,'vender'],[4,'vender'],0]);
 // Lo que se vende después de la fecha no sale de un lote vencido: sale del que sigue
 await producto('Ricota V',{unidad:'unidad'});await poner('Ricota V',-1,5,'unidad');await poner('Ricota V',10,5,'unidad');await vender('Ricota V',0,2);r=await leerTodo();assert.deepEqual(r.lotes.filter(x=>x.producto==='Ricota V').map(x=>[x.quedan,x.va]),[[5,'sacar'],[3,'vender']]);
 for(const x of r.lotes.filter(x=>x.producto==='Ricota V'))await rpc(JM,'vencimiento_borrar',x.id,x.version);await db.query("delete from pedidos where id in(select pedido_id from pedido_items where producto='Ricota V')");
 // Un pedido con otro nombre ya vinculado en Productos es del mismo producto; uno escrito a mano sin vincular, no
 await producto('Muzzarella V',{unidad:'unidad'});const mz=(await poner('Muzzarella V',30,20,'unidad')).hecho.id,vincular=(texto,estado='vinculado')=>db.query("insert into catalogo_decisiones(clave,texto,estado,producto_id,autor) select gestion_key($1),$1,$2,case when $2='vinculado' then id end,'Oscar' from productos where nombre='Muzzarella V'",[texto,estado]);
 await vincular('Muzza Barra V');await vincular('Muza V','descartado');for(const x of ['MUZZA  barra v','Múzzarella V','Muza V','muzza'])await vender(x,0,2,{medida:'unidad'});r=await leerTodo();assert.deepEqual([de(r,mz).quedan,de(r,mz).aparte],[16,null]);
 await rpc(JM,'vencimiento_borrar',mz,1);
 // Lo que se vende por kilo no descuenta piezas: se dice aparte
 await vender('Jamón V',0,3.5,{medida:'kg',fetear:true});r=await leerTodo();assert.deepEqual([de(r,j.id).quedan,de(r,j.id).aparte,de(r,a.id).aparte],[2,{kg:3.5},null]);
 // Quién lo lleva, el que más veces primero, con su teléfono solo si quien mira ve los chats
 await db.query("insert into whatsapp_contacts(contact_key,phone_number_id,phone_number,display_name,linked_client_name) values('T:1','T','+54 9 342 000-0000','x','Pizzería V')");
 const clave=de(r,a.id).clave,conWa=await q('select user_id from whatsapp_access'),ve=conWa.some(x=>x.user_id===ids[JM]),gente=async()=>(await rpc(JM,'vencimientos_producto',clave)).clientes.filter(x=>x.nombre!=='Uno');
 assert.deepEqual((await gente()).map(x=>[x.nombre,x.cantidad,x.unidad,x.ultima]),[['Rotisería V',1,'caja',await dia(-1)],['Pizzería V',1,'caja',await dia(-7)]]);
 if(!ve)await db.query('insert into whatsapp_access(user_id) values($1)',[ids[JM]]);assert.equal((await gente())[1].tel,'5493420000000');
 await db.query('delete from whatsapp_access where user_id=$1',[ids[JM]]);assert.equal((await gente())[1].tel,null);
 // Un cliente unido a otro cuenta como el que quedó; uno borrado no se nombra
 await db.query("update clientes set eliminado_en=now(),fusionado_en=(select id from clientes where nombre='Pizzería V') where nombre='Rotisería V'");assert.deepEqual((await gente()).map(x=>x.nombre),['Pizzería V']);
 await db.query("update clientes set fusionado_en=null where nombre='Rotisería V'");assert.deepEqual((await gente()).map(x=>x.nombre),['Pizzería V']);await db.query("update clientes set eliminado_en=null where nombre='Rotisería V'");

 // La campanita: un renglón, sin la lista
 const viejo=(await poner('Aceite V',-3,14,'unidad')).hecho;let s=await rpc(JM,'vencimientos_resumen');assert.deepEqual([s.sacar,s.vender,s.distintos,s.productos],[1,2,2,['Aceite V','Cremoso V']]);assert.equal(s.revision,await pulso());assert.equal(s.hoy,hoy);assert.ok(!('lotes' in s));
 // Con cuántos días se avisa
 await falla(rpc(JM,'vencimientos_avisar_antes',0),/entre 1 y 120/);p0=await pulso();r=await rpc(JM,'vencimientos_avisar_antes',4);assert.equal(r.avisar,4);assert.equal(de(r,a.id).va,null);assert.equal(await pulso(),p0+1);await rpc(JM,'vencimientos_avisar_antes',4);assert.equal(await pulso(),p0+1);
 r=await rpc('Oscar','vencimientos_avisar_antes',40);assert.deepEqual(l(j.id),[2,'vender']);await rpc('Oscar','vencimientos_avisar_antes',20);

 // La ficha del producto y el historial
 await rpc(JM,'vencimiento_guardar',{id:viejo.id,vence:await dia(-3),cantidad:2,entraron:14,unidad:'unidad',version:1});r=await rpc(JM,'vencimiento_terminar',viejo.id,2,'vencido');
 let f=await rpc(JM,'vencimientos_historial');assert.deepEqual(f.map(x=>[x.producto,x.lote,x.estado,x.cantidad,x.entraron,x.dia]),[['Aceite V',1,'vencido',2,14,hoy],['Cremoso V',2,'terminado',2,2,hoy]]);
 f=await rpc(JM,'vencimientos_producto',clave);assert.deepEqual(f.terminados.map(x=>x.lote),[2]);assert.equal(f.clientes.length,3);await falla(rpc('Mateo','vencimientos_producto',clave),/no permite/);
 f=await rpc(JM,'vencimientos_producto','nada');assert.deepEqual([f.terminados,f.clientes],[[],[]]);

 // Lo que manda Compras: un número para cada renglón, y lo corregido a mano queda
 const compra=U(),items=[1,2].map(i=>({id:U(),producto:'Cremoso V',cantidad:10*i,unidad:'caja',vence:null}));items[0].vence=await dia(60);items[1].vence=await dia(70);
 const mandar=async it=>{await db.query("insert into compras(id,tipo,proveedor,proveedor_clave,fecha,items,usuario,autor,controlada_por,controlada_en) values($1,'Remito','Prov V','prov v',op_hoy(),$2,$3,'Oscar','Oscar',now()) on conflict(id) do update set items=excluded.items",[compra,JSON.stringify(it),ids.Oscar]);await db.query("select compra_vencimientos(c,'Oscar') from compras c where id=$1",[compra]);};
 p0=await pulso();await mandar(items);r=await leerTodo();assert.deepEqual(items.map(x=>de(r,x.id).lote),[3,4]);assert.ok(de(r,items[0].id).de_compra);
 items[0].cantidad=12;await mandar(items);r=await leerTodo();assert.deepEqual([de(r,items[0].id).cantidad,de(r,items[0].id).entraron,de(r,items[0].id).lote],[12,12,3],'si se corrige la compra, se corrige el lote');
 await rpc(JM,'vencimiento_guardar',{id:items[0].id,vence:items[0].vence,cantidad:7,unidad:'caja',version:de(r,items[0].id).version});await mandar(items);r=await leerTodo();assert.deepEqual([de(r,items[0].id).cantidad,de(r,items[0].id).entraron],[7,12],'guardar de nuevo la compra no pisa lo que queda');
 await falla(rpc(JM,'vencimiento_borrar',items[0].id,de(r,items[0].id).version),/Compras/);
 await rpc(JM,'vencimiento_terminar',items[0].id,de(r,items[0].id).version,'terminado');await mandar(items);assert.ok(!de(await leerTodo(),items[0].id),'uno terminado no vuelve solo');
 items[1].vence=null;await mandar(items);assert.ok(!de(await leerTodo(),items[1].id));

 // Con mucho cargado sigue siendo rápido: 300 lotes, 6.000 pedidos y 30.000 renglones
 await db.exec(`insert into pedidos(id,fecha,quien,cliente,fecha_entrega,estado,fecha_despacho) select 'm-'||g,public.op_hoy()-(g%120),'Oscar','Cliente '||(g%190),public.op_hoy()-(g%120),'Despachado',public.op_hoy()-(g%120) from generate_series(1,6000) g`);
 await db.exec(`insert into productos(nombre,unidad,unidades_por_caja,activo) select 'Mucho '||g,'caja',6,true from generate_series(1,200) g`);
 await db.exec(`insert into pedido_items(pedido_id,producto,cantidad,orden) select 'm-'||g,'Mucho '||(1+(g*7+o*31)%200),1+g%3,o from generate_series(1,6000) g,generate_series(1,5) o`);
 await db.query(`insert into vencimientos(id,producto,vence,cantidad,unidad,tipo,usuario,autor) select gen_random_uuid(),'Mucho '||(1+g%200),public.op_hoy()+(g%90)-3,20,'caja','seco',$1,'x' from generate_series(1,300) g`,[ids.Oscar]);await db.exec('analyze');
 for(const fn of ['vencimientos_leer','vencimientos_resumen']){let t=Date.now();const x=await rpc(JM,fn);t=Date.now()-t;console.log(fn,t+' ms',Math.round(JSON.stringify(x).length/1024)+' KB');assert.ok(t<4000);}

 // Se puede correr otra vez sin perder nada, y sacar
 const cuantos=()=>uno('select count(*)::int n,sum(lote)::int s from vencimientos');const antes=await cuantos();await correr(sql);assert.deepEqual(await cuantos(),antes);assert.equal((await leerTodo()).avisar,20);
 await correr(leer('docs/vencimientos-deshacer.sql'));
 assert.equal((await uno("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' and proname like 'vencimiento%'")).n,0);assert.equal((await uno("select to_regclass('public.vencimientos') t")).t,null);
 assert.equal((await uno("select count(*)::int n from marcial_roles.puesto where reglas ?| array['menu.alertas','menu.vencimientos']")).n,0);
 await mandar(items);await db.query("update compras set controlada_en=now()-interval '2 days' where id=$1",[compra]);await db.query("delete from pedidos where id in(select pedido_id from pedido_items where producto='Cremoso V')");await vender('Cremoso V',1,1,{estado:'Pendiente'}).then(id=>db.query("update pedidos set creado_en=now()-interval '1 day' where id=$1",[id]));
 await correr(sql);r=await leerTodo();assert.deepEqual([r.lotes.length,de(r,items[0].id).lote,r.resumen.sacar,de(r,items[0].id).quedan],[1,0,0,11],'vuelve a tomar lo que hay en Compras, contado desde que se controló');
 console.log('Vencimientos: todo bien');process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
