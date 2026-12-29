// Permisos de la pretoma (supabase/migrations/20261229150000_permisos_pretoma.sql) sobre una base descartable con datos inventados.
// Entra como cada puesto, antes y después, y comprueba que solo cambie Soporte, y solo en la pretoma.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:U}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8'),SUBE=leer('supabase/migrations/20261229150000_permisos_pretoma.sql'),BAJA=leer('docs/permisos-pretoma-deshacer.sql');
const ACCIONES=['cargar','borrar','restaurar','vaciar','ignorar','vincular'],NUEVAS=ACCIONES.map(a=>'pedido.pretoma_'+a);
const GENTE={Administración:['Administrador',true],Soporte:['Soporte',false],Reparto:['Repartidor',false],Ventas:['Ventas',false]};
(async()=>{
 const db=new PGlite(),filas=async(s,p)=>(await db.query(s,p)).rows;
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema pt;create schema marcial_roles;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;
 create table auth.users(id uuid primary key,banned_until timestamptz,deleted_at timestamptz);
 create table marcial_roles.catalogo(clave text primary key,titulo text not null,base text,ayuda text,sensible boolean not null default false);
 create table marcial_roles.puesto(id uuid primary key default gen_random_uuid(),nombre text unique not null,reglas jsonb not null default '{}');
 create table marcial_roles.asignacion(usuario uuid primary key,puesto uuid,excepciones jsonb not null default '{}');
 create table marcial_roles.cuentas(usuario uuid primary key,nombre text,nueva boolean,baja timestamptz);
 create table marcial_roles.control(id boolean primary key,version bigint not null);insert into marcial_roles.control values(true,7);
 create table marcial_roles.historial(version bigint,fecha timestamptz default now(),autor uuid,tipo text,destino uuid,antes jsonb,despues jsonb);
 create table public.stock_acceso(user_id uuid primary key,nombre text);create table public.seg_usuarios(user_id uuid);create table public.notas_acceso(user_id uuid);
 create table public.proveedores_pagos_acceso(user_id uuid);create table public.bitacora_acceso(cuenta_id uuid,rol text);
 create function public.auditoria_usuario(u uuid) returns text language sql stable security definer set search_path='' as $$ select nombre from marcial_roles.cuentas where usuario=u $$;
 create table public.wa_bus_modules(module text primary key,enabled boolean);insert into public.wa_bus_modules values('pretoma',true);
 create table public.wa_bus_jobs(module text,mensaje text,estado text,turno uuid,motivo text);create table public.wa_bus_events(k text,contact text);
 create table public.clientes(id uuid primary key,nombre text,eliminado_en timestamptz,fusionado_en uuid);create table public.pedidos(id text primary key);
 create table pt.fichas(id uuid primary key,cliente uuid,contacto text,inicio timestamptz,datos jsonb,operador uuid,limite timestamptz,reserva uuid,pedido text,cerrada boolean not null default false,
  asignado uuid,papelera boolean not null default false,libre text,conciliado text,conservar boolean not null default false,reabierta timestamptz,archivo_auto text);
 create table pt.exclusiones(contacto text primary key,autor uuid);create table pt.cola(k text,cuerpo text,sesion uuid,vence timestamptz);
 create table pt.alias_chat(contacto text,alias text,producto text,creado timestamptz);create table pt.agenda_chat(contacto text,agendado text,perfil text,verificado text);
 create function pt.fin_revision(t timestamptz) returns timestamptz language sql as $$ select t+interval '10 hours' $$;
 create function pt.excluido(t text) returns boolean language sql as $$ select exists(select from pt.exclusiones where contacto=t) $$;
 create table public.whatsapp_contacts(contact_key text primary key,phone_number_id text,phone_number text,linked_client_name text,updated_at timestamptz);
 create table public.whatsapp_access(user_id uuid,can_manage boolean);create table public.wa_client_order_activity(nombre text);
 create table public.whatsapp_link_log(contact_key text,client_name text,action text,done_by uuid);create table public.whatsapp_client_review(client_name text,deferred boolean);
 create function pt.cliente(t text) returns uuid language sql as $$ select id from public.clientes where 'chat '||nombre=t or nombre=(select linked_client_name from public.whatsapp_contacts where phone_number_id||':'||phone_number=t) $$;
 create function pt.existente(c uuid,i timestamptz) returns boolean language sql as $$ select false $$;
 create function pt.nombre(t text) returns text language sql as $$ select 'Contacto'::text $$;
 create function pt.contexto(c uuid,d timestamptz) returns jsonb language sql as $$ select '{}'::jsonb $$;
 set check_function_bodies=off;`);
 await db.exec(leer('tests/pretoma-previa.sql'));
 await db.exec(`revoke all on function pt.permiso(),public.pt_bandeja(),public.pt_accion(uuid,text,uuid,text,boolean),public.pt_vaciar_papelera(uuid[]) from public;
 revoke all on function public.pt_chat_para_vincular(uuid),public.pt_vincular(text,text) from public;grant execute on function public.pt_chat_para_vincular(uuid),public.pt_vincular(text,text) to authenticated;
 grant execute on function public.pt_bandeja(),public.pt_accion(uuid,text,uuid,text,boolean),public.pt_vaciar_papelera(uuid[]) to authenticated;
 insert into marcial_roles.catalogo values('menu.cargar','Cargar',null,null,false),('pedido.crear','Crear pedidos',null,null,false),('pedido.papelera','Papelera',null,null,false),('pedido.restaurar','Restaurar',null,null,false),
  ('pedido.pretoma_ver','Ver pedidos en pretoma','todos',null,false),('whatsapp.vincular','Vincular WhatsApp',null,null,false),('puestos.administrar','Administrar',null,null,true);`);
 const ids={};for(const [n,[p,admin]] of Object.entries(GENTE)){
  const id=ids[n]=U();await db.query('insert into auth.users(id) values($1)',[id]);await db.query('insert into marcial_roles.cuentas values($1,$2,false,null)',[id,n]);
  await db.query('insert into marcial_roles.puesto(nombre,reglas) values($1,$2)',[p,{'pedido.crear':true,'pedido.papelera':true,'pedido.restaurar':true,'whatsapp.vincular':admin,'puestos.administrar':admin}]);
  await db.query('insert into marcial_roles.asignacion(usuario,puesto) select $1,id from marcial_roles.puesto where nombre=$2',[id,p]);
  if(admin){await db.query('insert into public.stock_acceso values($1,$2)',[id,n]);await db.query('insert into public.whatsapp_access values($1,true)',[id]);await db.query('insert into public.seg_usuarios values($1)',[id]);}
 }
 const cli=U(),fic={flotante:U(),borrada:U(),enuso:U(),suelta:U()},datos={lineas:[{producto:'Queso ficticio',cantidad:1,unidad:'unidad'}]};
 await db.query("insert into public.clientes values($1,'Cliente ficticio',null,null)",[cli]);
 for(const [n,id] of Object.entries(fic))await db.query("insert into pt.fichas(id,cliente,contacto,inicio,datos) values($1,$2,$3,now(),$4)",[id,n==='suelta'?null:cli,n==='suelta'?'linea:100':'chat Cliente ficticio',datos]);
 // Un contacto con un pedido flotante sin cliente y otro sin ninguno.
 await db.exec("insert into public.wa_client_order_activity values('Cliente ficticio');insert into public.whatsapp_client_review values('Cliente ficticio',true);insert into public.whatsapp_contacts(contact_key,phone_number_id,phone_number) values('con pretoma','linea','100'),('sin pretoma','linea','200')");
 await db.query('update pt.fichas set papelera=true where id=$1',[fic.borrada]);
 await db.query("update pt.fichas set operador=$2,limite=now()+interval '10 minutes',reserva=gen_random_uuid() where id=$1",[fic.enuso,U()]);

 // Cada intento se deshace: todos arrancan de los mismos datos.
 const como=async(quien,fn)=>{let r;await db.exec('begin');
  try{await db.query("select set_config('test.uid',$1,true)",[ids[quien]||'']);await db.exec('set local role '+(ids[quien]?'authenticated':'anon'));r=await fn(filas)}
  catch(e){r=/insufficient_privilege|permission denied|Management permission/.test(e.message)?'no':e.message}finally{await db.exec('rollback')}return r;};
 const op=(id,o)=>async t=>{await t('select public.pt_accion($1,$2)',[id,o]);return 'sí'};
 const PRUEBA={
  ver:async t=>{const l=(await t('select public.pt_bandeja() r'))[0].r;return l.length+(l.some(x=>x.papelera)?' con papelera':'')+(l[0]?.soloLectura?' solo lectura':'')},
  cargar:async t=>{const k=(await t("select public.pt_accion($1,'iniciar') r",[fic.flotante]))[0].r.token;await t("select public.pt_accion($1,'renovar',$2)",[fic.flotante,k]);
   const n=(await t("select public.pt_accion($1,'tomar',$2,'Cliente ficticio') r",[fic.flotante,k]))[0].r.token;return (await t("select public.pt_accion($1,'guardar',$2,'Cliente ficticio') r",[fic.flotante,n]))[0].r.id?'sí':'no'},
  borrar:op(fic.flotante,'descartar'),restaurar:op(fic.borrada,'restaurar'),ignorar:op(fic.flotante,'ignorar'),
  vaciar:async t=>(await t('select public.pt_vaciar_papelera($1) r',[[fic.borrada]]))[0].r.length?'sí':'no',
  vincular:async t=>{const [x]=await t('select public.pt_chat_para_vincular($1) r',[fic.suelta]);await t("select public.pt_vincular('con pretoma','Cliente ficticio')");return x.r?.id==='con pretoma'?'sí':'no'},
  'vincular fuera de la pretoma':async t=>{await t("select public.pt_vincular('sin pretoma','Cliente ficticio')");return 'sí'},
  'borrar uno en uso':op(fic.enuso,'descartar')};
 const quienes=[...Object.keys(GENTE),'sin entrar'];
 const tabla=async()=>{const m={};for(const q of quienes){m[q]={};for(const a in PRUEBA)m[q][a]=await como(q,PRUEBA[a])}return m};
 const foto=async()=>({f:await filas("select p.oid::regprocedure::text f,md5(pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'')) m from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','pt','marcial_roles') order by 1"),
  e:await filas('select nombre,marcial_roles.efectivos(usuario) e from marcial_roles.cuentas order by 1'),c:await filas('select * from marcial_roles.catalogo order by clave'),
  p:await filas('select * from marcial_roles.puesto order by nombre'),a:await filas('select * from marcial_roles.asignacion order by usuario'),x:await filas('select * from pt.fichas order by id')});
 const m0=await tabla(),f0=await foto();
 const NADA={ver:'3 solo lectura',cargar:'no',borrar:'no',restaurar:'no',ignorar:'no',vaciar:'no',vincular:'no','vincular fuera de la pretoma':'no','borrar uno en uso':'no'};
 const TODO={ver:'4 con papelera',cargar:'sí',borrar:'sí',restaurar:'sí',ignorar:'sí',vaciar:'sí',vincular:'sí','vincular fuera de la pretoma':'sí','borrar uno en uso':'ocupado'},PRETOMA={...TODO,'vincular fuera de la pretoma':'no'};
 assert.deepEqual(m0,{Administración:TODO,Soporte:NADA,Reparto:NADA,Ventas:NADA,'sin entrar':{...NADA,ver:'no'}},'punto de partida: Soporte tiene pedido.papelera y aun así no puede');

 for(let i=0;i<2;i++){ // repetirlo no cambia nada
  await db.exec(SUBE);const f=await foto();
  assert.deepEqual(await tabla(),{...m0,Soporte:PRETOMA},'lo único nuevo es que Soporte hace todo lo de la pretoma, y nada fuera de ella');
  for(const {nombre,e} of f.e){const viejos=Object.fromEntries(Object.entries(e).filter(([k])=>!NUEVAS.includes(k)));assert.deepEqual(viejos,f0.e.find(x=>x.nombre===nombre).e,'los demás permisos no cambian');
   assert.deepEqual(NUEVAS.map(k=>e[k]),ACCIONES.map(()=>['Administración','Soporte'].includes(nombre)));}
  assert.deepEqual(f.p.filter(p=>p.nombre!=='Soporte'),f0.p.filter(p=>p.nombre!=='Soporte'));assert.deepEqual(f.a,f0.a);assert.deepEqual(f.x,f0.x,'no se toca ninguna pretoma');
  assert.deepEqual(f.c.filter(c=>!NUEVAS.includes(c.clave)),f0.c);
 }
 assert.ok((await filas('select version v from marcial_roles.control'))[0].v>7,'un panel abierto antes no puede pisar los permisos');

 // Dar y sacar cada permiso desde Puestos y permisos.
 const guardar=async(tipo,id,nombre,puesto,reglas)=>{await db.query("select set_config('test.uid',$1,false)",[ids.Administración]);
  await db.query('select marcial_roles.marcial_guardar_puesto((select version from marcial_roles.control),$1,$2,$3,$4,$5)',[tipo,id,nombre,puesto,reglas]);await db.exec("select set_config('test.uid','',false)");};
 const pu=async n=>(await filas('select * from marcial_roles.puesto where nombre=$1',[n]))[0];
 const so=await pu('Soporte'),ve=await pu('Ventas');
 for(const a of ACCIONES){
  const previo=a==='vaciar'?{'pedido.pretoma_restaurar':true}:{};
  await guardar('puesto',ve.id,'Ventas',null,{...ve.reglas,...previo,['pedido.pretoma_'+a]:true});
  const r=(await tabla()).Ventas;for(const b of ACCIONES)assert.equal(r[b],b===a||previo['pedido.pretoma_'+b]?'sí':'no',`dar ${a} habilita solo ${a} (${b})`);
  assert.equal(r.ver,a==='restaurar'||a==='vaciar'?'4 con papelera solo lectura':a==='cargar'?'3':'3 solo lectura');assert.equal(r['vincular fuera de la pretoma'],'no');
 }
 await guardar('puesto',ve.id,'Ventas',null,{...ve.reglas,'pedido.pretoma_vaciar':true});assert.equal((await tabla()).Ventas.vaciar,'no','vaciar requiere ver la papelera');
 await guardar('puesto',ve.id,'Ventas',null,ve.reglas);assert.deepEqual((await tabla()).Ventas,NADA);
 await guardar('usuario',ids.Administración,null,(await pu('Administrador')).id,{'pedido.pretoma_borrar':false});
 assert.deepEqual((await tabla()).Administración,{...TODO,borrar:'no','borrar uno en uso':'no'},'sacárselo a una persona no le saca lo demás');
 await guardar('usuario',ids.Administración,null,(await pu('Administrador')).id,{});
 await guardar('puesto',so.id,'Soporte',null,{...so.reglas,'pedido.pretoma_ver':false});assert.deepEqual((await tabla()).Soporte,{...NADA,ver:'0'},'sin ver la pretoma tampoco se borra');
 await guardar('puesto',so.id,'Soporte',null,{...so.reglas,'pedido.pretoma_borrar':false});await db.exec(SUBE);
 assert.equal((await tabla()).Soporte.borrar,'no','repetir el archivo respeta lo que se eligió en Puestos');
 await guardar('puesto',so.id,'Soporte',null,so.reglas);
 await db.exec("update public.wa_bus_modules set enabled=false");for(const a of ACCIONES)assert.equal(await como('Administración',PRUEBA[a]),'no','con la pretoma apagada nadie opera');
 await db.exec("update public.wa_bus_modules set enabled=true");
 // Vincular desde la pretoma deja lo mismo que la función general de WhatsApp, y no pisa un vínculo que ya existe.
 const vinculo=async q=>{let r;await db.exec('begin');await db.query("select set_config('test.uid',$1,true)",[ids[q]]);await db.exec("set local role authenticated;select public.pt_vincular('con pretoma','Cliente ficticio');reset role");
  r=[await filas('select contact_key,linked_client_name from public.whatsapp_contacts order by 1'),await filas('select contact_key,client_name,action,done_by=auth.uid() yo from public.whatsapp_link_log'),await filas('select * from public.whatsapp_client_review'),await filas('select * from pt.fichas order by id')];
  assert.match(await db.exec("select pt.vincular_ficha('Cliente ficticio','con pretoma')").then(()=>'pasó',e=>e.message),/already linked/);await db.exec('rollback');return r};
 assert.deepEqual(await vinculo('Soporte'),await vinculo('Administración'));
 for(const f of ["pt.puede('descartar')","pt.vincular_ficha('Cliente ficticio','sin pretoma')"]){await assert.rejects(db.exec('begin;set local role authenticated;select '+f),/permission denied/);await db.exec('rollback');}

 // Deshacer deja todo como estaba; con una función distinta de la esperada no se aplica nada.
 await db.exec(BAJA);assert.deepEqual(await foto(),f0);assert.deepEqual(await tabla(),m0);
 await db.exec(`do $$ begin execute replace(pg_get_functiondef('public.pt_vaciar_papelera(uuid[])'::regprocedure),'not pt.permiso()','not (pt.permiso())'); end $$`);
 const raro=await foto();await assert.rejects(db.exec(SUBE),/cambió: revisar/);await db.exec('rollback');assert.deepEqual(await foto(),raro);
 console.log('Pretoma: permisos por puesto, antes y después, y vuelta atrás correctos.');process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
