// Ventas y retiros (supabase/migrations/20261231140000_retiros.sql) sobre una base descartable con datos inventados:
// cobros en partes, quién debe, vueltas atrás desde Pedidos, repetidos, precios, fotos, que un pedido de reparto no pase por la regla nueva y vuelta atrás.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:U}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8'),funcion=(f,re)=>re.exec(leer('supabase/migrations/'+f))[0];
const PUESTOS={Oscar:'Administrador',Joaquin:'Administrador',Thiago:'Administrador','Juan Marcos':'Soporte',Mateo:'Repartidor',PASILLO:'Puesto PASILLO'};
(async()=>{
 const db=new PGlite(),uno=async(s,p)=>(await db.query(s,p)).rows[0];
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema marcial_roles;create publication supabase_realtime;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create function auth.role() returns text language sql stable as $$ select case when auth.uid() is not null then 'authenticated' end $$;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;grant select,insert on storage.objects to authenticated;
 create table marcial_roles.catalogo(clave text primary key,titulo text not null,base text,ayuda text,sensible boolean not null default false);
 create table marcial_roles.puesto(id uuid primary key default gen_random_uuid(),nombre text unique,reglas jsonb not null);
 create table marcial_roles.cuentas(usuario uuid primary key,nombre text,baja timestamptz);
 create table marcial_roles.asignacion(usuario uuid primary key,puesto uuid references marcial_roles.puesto,excepciones jsonb not null default '{}');
 create table marcial_roles.control(id boolean primary key,version bigint not null);insert into marcial_roles.control values(true,7);
 insert into marcial_roles.puesto(nombre,reglas) values('Administrador','{"puestos.administrar":true,"pedidos.confirmar_pago":true,"pedido.desmarcar_pago":true}'),('Soporte','{"pedidos.confirmar_pago":true,"pedido.desmarcar_pago":true}'),('Repartidor','{}'),('Puesto PASILLO','{}');
 create function marcial_roles.efectivos(u uuid) returns jsonb language sql stable set search_path='' as $$ select p.reglas||a.excepciones from marcial_roles.asignacion a join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u $$;
 create function public.marcial_puede(p text) returns boolean language sql stable security definer set search_path='' as $$ select coalesce((marcial_roles.efectivos(auth.uid())->>p)::boolean,(marcial_roles.efectivos(auth.uid())->>(select base from marcial_roles.catalogo where clave=p))::boolean,false) $$;
 create function public.marcial_exigir(p text) returns void language plpgsql stable security definer set search_path='' as $$ begin
  if not public.marcial_puede(p) then raise insufficient_privilege using message='Tu puesto no permite esta acción: '||coalesce((select titulo from marcial_roles.catalogo where clave=p),p); end if; end $$;
 create function public.auditoria_usuario(u uuid) returns text language sql stable security definer set search_path='' as $$ select nombre from marcial_roles.cuentas where usuario=u $$;
 create table public.productos(id uuid primary key default gen_random_uuid(),nombre text unique,unidad text,unidades_por_caja integer default 0,caja_en text default 'u',se_fetea boolean default false,medidas text[],activo boolean,eliminado_en timestamptz);
 create table public.prep_productos(nombre text,frio boolean);create table public.llegadas_proveedores(nombre text);
 create table public.catalogo_decisiones(clave text primary key,texto text,estado text,producto_id uuid,autor text);
 create table public.clientes(id uuid primary key default gen_random_uuid(),nombre text,nombre_key text generated always as (lower(btrim(nombre))) stored,eliminado_en timestamptz,fusionado_en uuid);
 create table public.pedidos(id text primary key,fecha date,quien text,cliente text,cliente_id uuid,fecha_entrega date,estado text,fecha_despacho date,notas text,retiro boolean not null default false,pago_confirmado boolean not null default false,pago_medio text,creado_en timestamptz default now(),eliminado_en timestamptz,eliminado_por text);
 create table public.pedido_items(id bigserial primary key,pedido_id text references public.pedidos on delete cascade,producto text,producto_id uuid,cantidad numeric(10,3),cantidad_entregada numeric(10,3),medida text,fetear boolean default false,en_unidades boolean default false,orden integer,motivo_faltante text,detalle_faltante text);
 create table public.prep_items(item_id bigint primary key references public.pedido_items on delete cascade,peso numeric);
 create table public.stock_productos(id uuid primary key default gen_random_uuid(),codigo text,nombre text,unidad text not null default 'u');create table public.stock_vinculos(producto_id uuid primary key,stock_producto_id uuid);
 create table marcial_roles.lista_control(id boolean primary key,catalogo jsonb,recibido timestamptz);create table marcial_roles.lista_vinculos(destino text,clave text,codigo text,descripcion text,medida text,primary key(destino,clave));
 create table public.bonif_fichas_sheet(edicion text,gid bigint,cliente_id uuid);create table public.bonif_fichas_actual(unica boolean primary key,edicion text);
 create index on public.pedido_items(pedido_id);
 create table public.whatsapp_contacts(contact_key text primary key,phone_number_id text,phone_number text,display_name text,linked_client_name text,last_message_at timestamptz);
 create table public.whatsapp_access(user_id uuid primary key);
 create function public.wa_has_access() returns boolean language sql stable security definer set search_path='' as $$ select exists(select from public.whatsapp_access where user_id=auth.uid()) $$;`);
 await db.exec(funcion('20261119_catalogo_notas.sql',/create or replace function public\.gestion_key[\s\S]*?\$\$;/)+funcion('20261014_whatsapp_client_links.sql',/create or replace function public\.wa_name_key[\s\S]*?\$\$;/)+
  funcion('20261202_fichas_acuerdos.sql',/create table if not exists public\.bonif_acuerdos [\s\S]*?\n\);/)+'alter table public.bonif_acuerdos add column lista_origen text,add column por_caja boolean not null default false;'+funcion('20261202_fichas_acuerdos.sql',/create or replace function public\.bonif_acuerdos_de[\s\S]*?\$\$;/)+
  funcion('20261214_puestos_opciones.sql',/create or replace function public\.seg_pago_confirmado_guard[\s\S]*?end \$\$;/)+'create trigger seg_pago before insert or update of pago_confirmado on public.pedidos for each row execute function public.seg_pago_confirmado_guard();');
 const ids={};for(const [n,p] of Object.entries(PUESTOS)){ids[n]=U();await db.query('insert into marcial_roles.cuentas values($1,$2)',[ids[n],n]);await db.query('insert into marcial_roles.asignacion(usuario,puesto) select $1,id from marcial_roles.puesto where nombre=$2',[ids[n],p]);}
 const correr=async s=>{try{await db.exec(s)}catch(e){await db.exec('rollback').catch(()=>{});throw e}};
 const como=(quien,q,par=[])=>db.transaction(async t=>{await t.query("select set_config('test.uid',$1,true)",[ids[quien]]);await t.exec('set local role authenticated');return (await t.query(q,par)).rows;});
 const rpc=async(q,f,...a)=>(await como(q,`select public.${f}(${a.map((_,i)=>'$'+(i+1))}) r`,a.map(x=>x&&typeof x==='object'?JSON.stringify(x):x)))[0].r;
 const falla=(p,re,codigo)=>assert.rejects(p,e=>{assert.match(e.message,re);if(codigo)assert.equal(e.code,codigo);return true});
 const dia=n=>uno('select (op_hoy()+$1::int)::text f',[n]).then(x=>x.f);
 const sql=leer('supabase/migrations/20261231140000_retiros.sql');
 await assert.rejects(correr(sql),/Primero va el archivo de Feteo/);
 for(const f of ['20261228200000_feteo.sql','20261228210000_feteo_chips.sql','20261229190000_compras.sql'])await correr(leer('supabase/migrations/'+f));
 const reglas=async()=>JSON.stringify((await db.query("select nombre,reglas-'menu.retiros'-'retiros.anular' r from marcial_roles.puesto order by nombre")).rows),antes_=await reglas();
 await correr(sql);await correr(sql);
 assert.equal(await reglas(),antes_,'los permisos que ya había no cambian');
 const hoy=await dia(0),TH='Thiago',JM='Juan Marcos';
 for(let n=0;n<5;n++){const c='C'+n;await db.query("with p as(insert into productos(nombre,unidad,activo) values($1,'unidad',true) returning id),s as(insert into stock_productos(codigo,nombre) values($2,$1) returning id) insert into stock_vinculos select p.id,s.id from p,s",['Producto '+n,c]);}
 await db.query("insert into clientes(nombre) values('Cliente con acuerdo')");
 const [prod,otro]=(await db.query("select nombre from productos where eliminado_en is null order by nombre limit 2")).rows.map(x=>x.nombre);
 const reg=(q,x)=>rpc(q,'retiro_registrar',x),leido=(d=hoy)=>rpc(TH,'retiros_leer',d),pedido=id=>uno('select estado,pago_confirmado pago,pago_medio medio,eliminado_en,fecha_despacho::text despacho from pedidos where id=$1',[id]);
 const items=async id=>(await db.query('select id,producto,cantidad,cantidad_entregada,motivo_faltante,detalle_faltante from pedido_items where pedido_id=$1 order by id',[id])).rows;
 // Lo que hay en la caja ese día: ventas y cobros de otros días.
 const caja=async(d=hoy)=>{const r=await leido(d),c=[...r.ventas.filter(v=>!v.anulado_en).flatMap(v=>v.cobros.filter(x=>x.dia===d)),...r.cobros];return [c.reduce((s,x)=>s+ +x.efectivo,0),c.reduce((s,x)=>s+ +x.transferencia,0)]};
 const nuevoPedido=async(cliente,mas='')=>{const id='p-'+U();await db.query("insert into pedidos(id,fecha,quien,cliente,fecha_entrega,estado,retiro) values($1,op_hoy(),'Oscar',$2,op_hoy(),'Pendiente',true)",[id,cliente]);
  await db.query("insert into pedido_items(pedido_id,producto,cantidad,medida,orden) values($1,$2,4,'unidad',0),($1,$3,2,'unidad',1)",[id,prod,otro]);if(mas)await db.query('update pedidos set '+mas+' where id=$1',[id]);return id;};
 const llevar=async(pid,f=(i=>+i.cantidad))=>(await items(pid)).map((i,n)=>({id:i.id,producto:i.producto,pedido:i.cantidad,cantidad:f(i,n)}));

 // Quién puede
 await falla(reg('Mateo',{}),/no permite/);await falla(rpc('Mateo','retiros_leer',hoy),/no permite/);await falla(rpc('Mateo','retiros_deben'),/no permite/);await falla(rpc('Mateo','retiro_ficha','x',null),/no permite/);await falla(rpc('Mateo','retiro_precios',null),/no permite/);
 for(const t of ['ventas_retiro','ventas_retiro_cobros','retiro_precio_lista()'])await falla(como(TH,'select * from '+t),/permission denied/);

 // ── Un retiro con un pedido, pagado en dos partes ──
 const p1=await nuevoPedido('Cliente Uno'),antes=await items(p1),v1={id:U(),pedido:p1,importe:1500.5,efectivo:1000,transferencia:500.5,fotos:[],items:await llevar(p1,(i,n)=>n?+i.cantidad:3)};
 await falla(reg(JM,{...v1,efectivo:1500}),/más que el total/);await falla(reg(JM,{...v1,importe:0,efectivo:0,transferencia:0}),/total/);await falla(reg(JM,{...v1,importe:null}),/Falta el total/);
 await falla(reg(JM,{...v1,items:v1.items.slice(1)}),/pedido cambió/);await falla(reg(JM,{...v1,items:[v1.items[0],...v1.items]}),/pedido cambió/);await falla(reg(JM,{...v1,items:v1.items.map(i=>({...i,cantidad:0}))}),/entregados/);
 await falla(reg(JM,{...v1,pagado_antes:true,importe:null,efectivo:0,transferencia:0}),/no figura como pagado/);
 let r=await reg(JM,v1);assert.deepEqual([+r.cobrado,r.cobros.length,r.autor],[1500.5,1,JM]);assert.deepEqual(await pedido(p1),{estado:'Despachado',pago:true,medio:null,eliminado_en:null,despacho:hoy});
 await reg(JM,v1);assert.deepEqual(await caja(),[1000,500.5],'el reintento no duplica');await falla(reg(JM,{...v1,importe:9}),/otros datos/);await falla(reg(JM,{...v1,id:U()}),/ya está anotado/);
 assert.equal(+(await items(p1))[0].cantidad_entregada,3);

 // ── «Volver a Pendiente» desde Pedidos: el cobro se anula solo y se puede volver a cargar ──
 await db.query("update pedidos set estado='Pendiente',fecha_despacho=null where id=$1",[p1]);
 assert.deepEqual(await caja(),[0,0],'la plata deja de contar');let v=(await leido()).ventas[0];assert.match(v.motivo,/volvió a pendiente/);assert.ok(v.anulado_en);
 assert.deepEqual((await pedido(p1)).pago,false);
 r=await reg(JM,{...v1,id:U(),items:await llevar(p1)});assert.equal((await items(p1))[0].cantidad_entregada,null,'esta vez se llevó todo');assert.deepEqual(await caja(),[1000,500.5]);
 // Papelera y cancelado, igual
 await db.query("update pedidos set eliminado_en=now(),eliminado_por='Oscar' where id=$1",[p1]);assert.deepEqual(await caja(),[0,0]);v=(await leido()).ventas[0];assert.match(v.motivo,/papelera/);
 await db.query("update pedidos set eliminado_en=null,estado='Pendiente' where id=$1",[p1]);assert.equal((await leido()).anotados.length,0);
 r=await reg(JM,{...v1,id:U(),items:await llevar(p1)});await db.query("update pedidos set estado='Cancelado' where id=$1",[p1]);assert.match((await leido()).ventas[0].motivo,/canceló/);
 // Un cambio cualquiera del pedido no toca la venta
 await db.query("update pedidos set estado='Pendiente' where id=$1",[p1]);r=await reg(JM,{...v1,id:U(),items:await llevar(p1)});await db.query("update pedidos set notas='x',estado='Despachado' where id=$1",[p1]);assert.deepEqual(await caja(),[1000,500.5]);

 // ── Anular desde Ventas y retiros: el pedido queda como estaba ──
 await falla(rpc(JM,'retiro_anular',r.id,'x'),/no permite/);await falla(rpc('Oscar','retiro_anular',r.id,''),/motivo/);
 r=await rpc('Oscar','retiro_anular',r.id,'Mal cargado');assert.equal(r.motivo,'Mal cargado');assert.equal(r.anulado_por,'Oscar');assert.equal((await pedido(p1)).estado,'Pendiente');assert.equal((await rpc('Oscar','retiro_anular',r.id,'Otra vez')).motivo,'Mal cargado');
 assert.deepEqual(await items(p1),antes);
 // Con agregados y más cantidad en la puerta
 const x1={...v1,id:U(),importe:300,efectivo:300,transferencia:0,items:[...await llevar(p1,(i,n)=>n?0:6),{producto:otro,cantidad:1,medida:'unidad',peso:1.5,precio:100,por:'kg',bonif:10,importe:135}]};
 r=await reg(JM,x1);assert.equal(r.detalle.length,2);assert.equal(+r.detalle[1].peso,1.5);let it=await items(p1);assert.equal(it.length,3);assert.deepEqual([+it[0].cantidad,+it[1].cantidad_entregada],[6,0]);
 assert.equal((await pedido(p1)).medio,'efectivo');await rpc('Oscar','retiro_anular',r.id,'Prueba');assert.deepEqual(await items(p1),antes);

 // ── Despachado desde Pedidos, sin anotar el cobro ──
 const ayer=await dia(-1),p2=await nuevoPedido('Cliente Dos',"estado='Despachado',fecha_despacho=op_hoy()-1"),v2={id:U(),pedido:p2,importe:800,efectivo:0,transferencia:800,fotos:[],items:await llevar(p2)};
 r=await reg(JM,v2);assert.equal(r.dia,ayer,'va al día en que salió');assert.deepEqual(await caja(ayer),[0,800]);assert.ok((await leido()).anotados.includes(p2));assert.equal((await pedido(p2)).medio,'transferencia');
 await rpc('Oscar','retiro_anular',r.id,'Mal cargado');assert.deepEqual(await pedido(p2),{estado:'Despachado',pago:false,medio:null,eliminado_en:null,despacho:ayer},'sigue despachado');
 // Marcado pagado en Pedidos: se anota igual cómo pagó y si se anula vuelve a figurar pagado
 await db.query("update pedidos set pago_confirmado=true,pago_medio='efectivo' where id=$1",[p2]);r=await reg(JM,{...v2,id:U(),importe:800,efectivo:800,transferencia:0});assert.equal(r.pago_pedido,true);await rpc('Oscar','retiro_anular',r.id,'x');assert.deepEqual([(await pedido(p2)).pago,(await pedido(p2)).medio],[true,'efectivo']);
 r=await reg(JM,{...v2,id:U(),pagado_antes:true,importe:null,transferencia:0});assert.deepEqual([r.pagado_antes,+r.importe,r.cobros.length],[true,0,0]);assert.equal((await pedido(p2)).pago,true);
 // Pagado de antes y todavía sin entregar
 const p3=await nuevoPedido('Cliente Tres','pago_confirmado=true');await falla(reg(JM,{id:U(),pedido:p3,importe:10,efectivo:10,fotos:[],items:await llevar(p3)}),/ya figura como pagado/);
 await reg(JM,{id:U(),pedido:p3,pagado_antes:true,importe:null,fotos:[],items:await llevar(p3)});assert.equal((await pedido(p3)).pago,true);

 // ── Un pedido de reparto no pasa por la regla nueva, en ningún estado ──
 assert.match((await uno("select pg_get_triggerdef(oid) d from pg_trigger where tgname='retiro_seguir_pedido'")).d,/WHEN \(\(old\.retiro AND \(/);
 await db.exec("create table public.pasos(id text);create function public.contar() returns trigger language plpgsql as $$ begin insert into public.pasos values(old.id);return new; end $$;create trigger retiro_testigo before update of estado,eliminado_en on public.pedidos for each row when (old.retiro and (old.estado='Despachado' and new.estado is distinct from 'Despachado' or old.eliminado_en is null and new.eliminado_en is not null)) execute function public.contar()");
 const rep=await nuevoPedido('Reparto',"retiro=false");for(const s of ["estado='Despachado'","estado='Pendiente'","estado='Despachado'","estado='Entregado'","eliminado_en=now()"])await db.query('update pedidos set '+s+' where id=$1',[rep]);
 assert.equal((await uno('select count(*)::int n from pasos')).n,0);await db.exec('drop trigger retiro_testigo on public.pedidos;drop function public.contar();drop table public.pasos');

 // ── Quién debe ──
 assert.equal((await leido()).deben.n,0);
 const s={id:U(),cliente:'Vecino del puesto',importe:5000,efectivo:2000,transferencia:0,fotos:[],items:[{producto:otro,cantidad:2,medida:'unidad'}]},base=await caja();
 r=await reg(JM,s);assert.equal(r.sin_pedido,true);assert.equal((await pedido(r.pedido_id)).pago,false);assert.deepEqual((await leido()).deben,{n:1,total:3000,sin_importe:0});
 // Falta un peso: queda sin importe, no en $ 0
 const s2={id:U(),cliente:'Otra vecina',importe:null,fotos:[],items:[{producto:prod,cantidad:1,medida:'unidad',precio:100,por:'kg'}]};r=await reg(JM,s2);assert.equal(r.importe,null);
 let d=await rpc(JM,'retiros_deben');assert.deepEqual(d.map(x=>x.cliente),['Vecino del puesto','Otra vecina']);assert.equal((await leido()).deben.sin_importe,1);
 // Cobrar en partes, otro día
 await db.query('update ventas_retiro set dia=dia-3 where id=$1',[s.id]);await db.query('update ventas_retiro_cobros set dia=dia-3 where retiro_id=$1',[s.id]);
 const c1={id:U(),retiro:s.id,efectivo:0,transferencia:1000};await falla(rpc(JM,'retiro_cobrar',{...c1,transferencia:3001}),/más de lo que debe/);await falla(rpc(JM,'retiro_cobrar',{...c1,transferencia:0}),/cuánto/);await falla(rpc('Mateo','retiro_cobrar',c1),/no permite/);
 r=await rpc(JM,'retiro_cobrar',c1);assert.deepEqual([+r.cobrado,r.cobros.length],[3000,2]);await rpc(JM,'retiro_cobrar',c1);assert.deepEqual(await caja(),[base[0],base[1]+1000],'la plata va al día en que entró y repetir no duplica');
 assert.deepEqual((await leido()).cobros.map(x=>[x.cliente,x.venta_dia]),[['Vecino del puesto',await dia(-3)]]);assert.equal((await pedido(r.pedido_id)).pago,false,'todavía debe');
 const c2={id:U(),retiro:s.id,efectivo:2000,transferencia:0};r=await rpc(JM,'retiro_cobrar',c2);assert.equal((await pedido(r.pedido_id)).pago,true);assert.equal((await rpc(JM,'retiros_deben')).length,1);
 // Dos personas cobran a la vez lo mismo
 await falla(rpc(TH,'retiro_cobrar',{...c2,id:U()}),/más de lo que debe/);
 // Anular un cobro: vuelve a deber
 await falla(rpc(JM,'retiro_cobro_anular',c2.id,'x'),/no permite/);await falla(rpc('Oscar','retiro_cobro_anular',c2.id,''),/motivo/);r=await rpc('Oscar','retiro_cobro_anular',c2.id,'Era de otro');assert.equal(+r.cobrado,3000);await rpc('Oscar','retiro_cobro_anular',c2.id,'Era de otro');assert.equal((await pedido(r.pedido_id)).pago,false);
 // Completar el peso y cobrar de una vez
 const c3={id:U(),retiro:s2.id,importe:250,efectivo:250,transferencia:0,detalle:[{n:0,peso:2.5,importe:250}]};await falla(rpc(JM,'retiro_cobrar',{...c3,importe:null}),/Falta el total/);await falla(rpc(JM,'retiro_cobrar',{...c3,detalle:[{n:7,peso:1}]}),/productos/);
 r=await rpc(JM,'retiro_cobrar',c3);assert.deepEqual([+r.importe,+r.detalle[0].peso,+r.cobrado],[250,2.5,250]);await falla(rpc(JM,'retiro_cobrar',{...c3,id:U(),importe:300}),/ya completó/);
 // Lo marcaron pagado en Pedidos: deja de figurar como deuda. Si acá está cobrado y en Pedidos no, se ve.
 r=(await rpc(JM,'retiros_deben'))[0];assert.equal(r.cliente,'Vecino del puesto');await db.query('update pedidos set pago_confirmado=true where id=$1',[r.pedido_id]);assert.equal((await rpc(JM,'retiros_deben')).length,0);assert.equal((await leido()).deben.n,0);
 await rpc(JM,'retiro_cobrar',{id:U(),retiro:s.id,efectivo:500,transferencia:0});assert.equal((await pedido(r.pedido_id)).pago,true,'un cobro parcial no desmarca lo que marcó Pedidos');await db.query('update pedidos set pago_confirmado=false where id=$1',[r.pedido_id]);
 await rpc(JM,'retiro_cobrar',{id:U(),retiro:s.id,efectivo:1500,transferencia:0});await db.query('update pedidos set pago_confirmado=false where id=$1',[r.pedido_id]);d=await rpc(JM,'retiros_deben');assert.deepEqual([d.length,+d[0].cobrado,d[0].pago_pedido],[1,5000,false]);

 // ── Dos personas anotan la misma venta ──
 const m={cliente:'Doña Repetida',importe:100,efectivo:100,transferencia:0,fotos:[],items:[{producto:otro,cantidad:2,medida:'unidad'},{producto:prod,cantidad:1,medida:'unidad'}]};await reg(JM,{...m,id:U()});
 const m2={...m,id:U(),cliente:'doña repetida',items:[...m.items].reverse()};await falla(reg(TH,m2),/Juan Marcos ya anotó lo mismo/,'MR001');await reg(TH,{...m2,repetir:true});await reg(TH,{...m2,repetir:true});assert.equal((await leido()).ventas.filter(x=>/repetida/i.test(x.cliente)).length,2);
 await reg(TH,{...m,id:U(),items:m.items.slice(1)});await reg(TH,{...m,id:U(),cliente:'Otro cliente'});

 // ── Anular una venta sin pedido la manda a la papelera ──
 r=await rpc('Oscar','retiro_anular',s2.id,'Prueba');assert.ok((await pedido(r.pedido_id)).eliminado_en);assert.equal(r.motivo,'Prueba');

 // ── Precios, acuerdos y pesos ya cargados ──
 const cat=(await db.query("select p.nombre,s.codigo,s.id sid,p.unidad from productos p join stock_vinculos v on v.producto_id=p.id join stock_productos s on s.id=v.stock_producto_id order by p.nombre limit 5")).rows,cl=(await uno('select id,nombre from clientes limit 1'));
 const uni=['kg','u','caja','u','u'];for(const [n,x] of cat.entries())await db.query('update stock_productos set unidad=$1 where id=$2',[uni[n],x.sid]);
 const fila=(x,venta,medida,codigo=x.codigo,descripcion='D '+x.codigo)=>({codigo,descripcion,venta,medida,costo:1,iva:21});
 await db.query("insert into marcial_roles.lista_control(id,catalogo,recibido) values(true,$1,now()) on conflict(id) do update set catalogo=excluded.catalogo,recibido=now()",[JSON.stringify([
  fila(cat[0],8875.4,'kg'),fila(cat[1],43516,'kg'),fila(cat[2],12110,'unidad'),fila(cat[3],700,'unidad','otro',cat[3].nombre.toUpperCase()),fila(cat[4],10,'unidad'),fila(cat[4],20,'unidad',cat[4].codigo,'Otra')])]);
 r=await rpc(JM,'retiro_precios',null);assert.deepEqual([0,1,2,3,4].map(n=>r.precios[cat[n].nombre]),[[8875,'kg',true],[43516,'unidad',true],[12110,'caja',false],[700,'unidad',false],undefined]);
 assert.ok(!/costo/.test(JSON.stringify(r)));assert.equal((await rpc(JM,'retiro_precios',r.revision)).igual,true);
 // El ajuste de velocidad deja los mismos precios y los mismos permisos.
 const permisos=()=>uno("select proacl::text a,prosecdef d,md5(prosrc) m from pg_proc where proname='retiro_precio_lista'"),lento=await permisos();
 for(let v=0;v<2;v++)await correr(leer('supabase/migrations/20261231160000_retiros_precios_rapidos.sql'));
 const rapido=await permisos();assert.deepEqual([rapido.a,rapido.d],[lento.a,lento.d]);assert.notEqual(rapido.m,lento.m);
 assert.equal((await rpc(JM,'retiro_precios',r.revision)).igual,true);await falla(como(TH,'select * from retiro_precio_lista()'),/permission denied/);
 await db.query("insert into bonif_acuerdos(destino,clave,producto,modo,porcentaje,objetivo,lista,version,autor,por_caja,lista_origen) values($1,'x','X','porcentaje',10,null,null,gen_random_uuid(),$2,true,'v'),($1,$3,'Y','precio',5,650,700,gen_random_uuid(),$2,false,null)",['c/'+cl.id,ids.Oscar,cat[3].nombre.toLowerCase()]);
 await db.query("insert into marcial_roles.lista_vinculos(destino,clave,codigo,descripcion,medida) values($1,'x',$2,'D','kg')",['c/'+cl.id,cat[0].codigo]);
 assert.deepEqual((await rpc(JM,'retiro_ficha',cl.nombre,null)),{bonif:{[cat[0].nombre]:{pct:10,precio:null,caja:true},[cat[3].nombre]:{pct:5,precio:650,caja:false}},pesos:{}});
 const p4=await nuevoPedido('Cliente Cuatro');it=await items(p4);await db.query("insert into prep_items(item_id,peso) values($1,3.25)",[it[0].id]);assert.deepEqual(await rpc(JM,'retiro_ficha','Alguien sin ficha',p4),{bonif:{},pesos:{[it[0].id]:3.25}});

 // ── Fotos: cada módulo ve solo las suyas ──
 const foto=c=>`${c}/${U()}/${U()}.jpg`,puede=(q,c)=>rpc(q,'op_foto_permitida',foto(c));
 assert.deepEqual([await puede(JM,'retiro'),await puede(JM,'compra'),await puede(JM,'feteo'),await puede('Oscar','compra'),await puede('Oscar','feteo'),await puede('Mateo','retiro')],[true,true,true,true,true,false]);
 for(const q of ['Mateo','PASILLO'])for(const c of ['retiro','compra','feteo'])assert.equal(await puede(q,c),false);await falla(rpc('PASILLO','retiros_leer',hoy),/no permite/);
 await falla(reg(JM,{...m,id:U(),repetir:true,fotos:[foto('compra')]}),/Foto/);

 // Se puede correr otra vez sin perder nada
 const n=(await uno('select count(*)::int n from ventas_retiro')).n;await correr(sql);assert.equal((await uno('select count(*)::int n from ventas_retiro')).n,n);
 await correr(leer('docs/retiros-deshacer.sql'));
 assert.equal((await uno("select to_regclass('public.ventas_retiro') t")).t,null);assert.equal((await uno("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' and proname ~ '^retiros?_' ")).n,0);
 await db.query("update pedidos set estado='Pendiente' where id=$1",[p2]);assert.equal(await puede('Oscar','feteo'),true);
 assert.equal(await reglas(),antes_,'deshacer deja los permisos como estaban');await correr(sql);assert.deepEqual((await leido()).ventas,[]);
 console.log('Ventas y retiros: OK');process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
