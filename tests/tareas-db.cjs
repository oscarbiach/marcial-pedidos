// Tareas (supabase/migrations/20261230100000_tareas.sql) sobre una base descartable con datos inventados: quién puede, de una vez, fijas, del puesto, «Listo» y los días anteriores.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:U}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8');
const PUESTOS={Oscar:'Administrador',Joaquin:'Administrador',Thiago:'Administrador','Juan Marcos':'Soporte',Mateo:'Repartidor',PASILLO:'Pasillo'};
(async()=>{
 const db=new PGlite(),uno=async(s,p)=>(await db.query(s,p)).rows[0];
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema marcial_roles;create publication supabase_realtime;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;
 create table marcial_roles.catalogo(clave text primary key,titulo text not null,base text,ayuda text,sensible boolean not null default false);
 create table marcial_roles.puesto(id uuid primary key default gen_random_uuid(),nombre text unique,reglas jsonb not null);
 create table marcial_roles.cuentas(usuario uuid primary key,nombre text,baja timestamptz);
 create table marcial_roles.asignacion(usuario uuid primary key,puesto uuid references marcial_roles.puesto,excepciones jsonb not null default '{}');
 create table marcial_roles.control(id boolean primary key,version bigint not null);insert into marcial_roles.control values(true,7);
 insert into marcial_roles.puesto(nombre,reglas) values('Administrador','{"puestos.administrar":true}'),('Soporte','{}'),('Repartidor','{}'),('Pasillo','{}');
 create function marcial_roles.efectivos(u uuid) returns jsonb language sql stable set search_path='' as $$ select p.reglas||a.excepciones from marcial_roles.asignacion a join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u $$;
 create function public.marcial_puede(p text) returns boolean language sql stable security definer set search_path='' as $$ select coalesce((marcial_roles.efectivos(auth.uid())->>p)::boolean,false) $$;
 create function public.marcial_exigir(p text) returns void language plpgsql stable security definer set search_path='' as $$ begin
  if not public.marcial_puede(p) then raise insufficient_privilege using message='Tu puesto no permite esta acción: '||coalesce((select titulo from marcial_roles.catalogo where clave=p),p); end if; end $$;
 create function public.auditoria_usuario(u uuid) returns text language sql stable security definer set search_path='' as $$ select nombre from marcial_roles.cuentas where usuario=u $$;
 create table public.productos(nombre text primary key,eliminado_en timestamptz);`);
 const ids={};for(const [n,p] of Object.entries(PUESTOS)){ids[n]=U();await db.query('insert into marcial_roles.cuentas values($1,$2)',[ids[n],n]);await db.query('insert into marcial_roles.asignacion(usuario,puesto) select $1,id from marcial_roles.puesto where nombre=$2',[ids[n],p]);}
 const correr=async s=>{try{await db.exec(s)}catch(e){await db.exec('rollback').catch(()=>{});throw e}};
 await assert.rejects(correr(leer('supabase/migrations/20261230100000_tareas.sql')),/Primero va el archivo de Feteo/);
 for(const f of ['20261228200000_feteo.sql','20261230100000_tareas.sql'])await correr(leer('supabase/migrations/'+f));
 const como=(quien,q,par=[])=>db.transaction(async t=>{await t.query("select set_config('test.uid',$1,true)",[ids[quien]]);await t.exec('set local role authenticated');return (await t.query(q,par)).rows;});
 const rpc=async(q,f,...a)=>(await como(q,`select public.${f}(${a.map((_,i)=>'$'+(i+1))}) r`,a.map(x=>x&&typeof x==='object'?JSON.stringify(x):x)))[0].r;
 const falla=(p,re)=>assert.rejects(p,e=>{assert.match(e.message,re);return true});
 const dia=n=>uno('select (op_hoy()+$1::int)::text f',[n]).then(x=>x.f),hoy=await dia(0);

 const JM='Juan Marcos',sql=leer('supabase/migrations/20261230100000_tareas.sql');
 const pulso=()=>uno('select revision::int r from tareas_pulso').then(x=>x.r),poner=(q,mas)=>rpc(q,'tarea_guardar',{id:U(),tipo:'una',dia:hoy,texto:'Algo',...mas});
 const permiso=(q,o)=>db.query('update marcial_roles.asignacion set excepciones=excepciones||$2 where usuario=$1',[ids[q],JSON.stringify(o)]);
 const mias=()=>rpc(JM,'tareas_leer',false),equipo=()=>rpc('Oscar','tareas_leer',true),jm=async()=>(await equipo()).personas.find(p=>p.nombre===JM),textos=l=>l.map(x=>x.texto);
 const semana=n=>uno('select extract(isodow from op_hoy()+$1::int)::int d',[n]).then(x=>x.d);

 // Arranca apagado para todos, administradores incluidos
 for(const q of ['Oscar','Joaquin','Thiago',JM,'Mateo','PASILLO'])await falla(rpc(q,'tareas_leer',false),/no permite/);
 assert.equal((await como('Oscar','select revision from tareas_pulso')).length,0);
 // Se prende por persona, sin que el código nombre a nadie
 await permiso(JM,{'menu.tareas':true});await permiso('Oscar',{'menu.tareas':true,'tareas.dar':true});
 assert.deepEqual((await mias()).faltan,[]);await falla(rpc(JM,'tareas_leer',true),/Dar tareas/);await falla(rpc('Joaquin','tareas_leer',false),/no permite/);
 await falla(como(JM,'select * from tareas'),/permission denied/);await falla(como(JM,'select * from tareas_hechas'),/permission denied/);await falla(como(JM,'update tareas_pulso set revision=0'),/permission denied/);
 await falla(como(JM,"select tareas_de($1,current_date)",[ids.Oscar]),/permission denied/);await falla(rpc(JM,'tareas_anteriores',ids.Oscar),/Dar tareas/);
 assert.deepEqual((await equipo()).personas.map(p=>p.nombre),[JM],'solo se ofrece a quien lo tiene prendido');

 // Datos incompletos
 const para={persona:ids[JM]};
 await falla(poner('Oscar',{...para,texto:'  '}),/qué hay que hacer/);await falla(poner('Oscar',{...para,dia:null}),/Elegí el día/);await falla(poner('Oscar',{...para,dia:await dia(-1)}),/ya pasó/);await falla(poner('Oscar',{...para,dia:'2099-01-01'}),/Revisá el día/);
 await falla(poner('Oscar',{...para,tipo:'x'}),/para cuándo/);await falla(poner('Oscar',{...para,tipo:'fija',dias:[]}),/qué días/);await falla(poner('Oscar',{...para,tipo:'fija',dias:[8]}),/qué días/);await falla(poner('Oscar',{...para,tipo:'fija'}),/qué días/);
 await falla(poner('Oscar',{persona:ids.Mateo}),/prendido/);await falla(poner('Oscar',{tipo:'puesto',puesto:U()}),/puesto/);
 await falla(poner(JM,{persona:ids.Oscar}),/Dar tareas/);

 // De una vez: se carga una sola vez aunque se repita el envío, y guardar ya trae la pantalla
 let p0=await pulso();const a={id:U(),tipo:'una',dia:hoy,texto:'  Contar   la heladera 2 ',persona:ids[JM],equipo:true};
 let r=await rpc('Oscar','tarea_guardar',a);assert.equal(await pulso(),p0+1);assert.equal(r.resumen.revision,p0+1,'trae el número nuevo: no vuelve a consultar');assert.deepEqual(textos(r.personas[0].faltan),['Contar la heladera 2']);
 await rpc('Oscar','tarea_guardar',a);assert.equal(await pulso(),p0+1);
 const m=await poner('Oscar',{...para,dia:await dia(1),texto:'Mañana'});assert.equal(m.equipo,false);await poner('Oscar',{...para,dia:await dia(20),texto:'Lejos'});
 let s=await rpc(JM,'tareas_resumen');assert.deepEqual([s.atrasadas,s.para_hoy,s.textos],[0,1,['Contar la heladera 2']]);assert.equal(s.ultima.texto,'Lejos');assert.equal(s.ultima.autor,'Oscar');
 // Lo atrasado sigue hasta que se hace, y va primero
 await db.query('update tareas set dia=op_hoy()-3 where id=$1',[a.id]);r=await mias();assert.deepEqual(textos(r.faltan),['Contar la heladera 2','Mañana','Lejos']);assert.equal((await rpc(JM,'tareas_resumen')).atrasadas,1);
 // Listo: solo la persona, una sola vez, y se puede volver atrás
 const vieja=await dia(-3);await falla(rpc('Oscar','tarea_marcar',a.id,vieja,true),/otra persona/);await falla(rpc(JM,'tarea_marcar',a.id,hoy,true),/cambió/);
 r=await rpc(JM,'tarea_marcar',a.id,vieja,true);assert.deepEqual([textos(r.faltan),textos(r.hechas)],[['Mañana','Lejos'],['Contar la heladera 2']]);p0=await pulso();
 await rpc(JM,'tarea_marcar',a.id,vieja,true);assert.equal(await pulso(),p0,'tocar dos veces no cambia nada');assert.equal((await jm()).hechas.length,1);
 await falla(rpc('Oscar','tarea_guardar',{...a,texto:'Otra',version:1}),/ya está hecha/);
 r=await rpc(JM,'tarea_marcar',a.id,vieja,false);assert.equal(r.hechas.length,0);assert.equal(r.faltan.length,3);await rpc(JM,'tarea_marcar',a.id,vieja,true);
 // Dos personas a la vez
 const man=(await jm()).faltan[0];await rpc('Oscar','tarea_guardar',{...man,texto:'Mañana temprano',equipo:true});await falla(rpc('Oscar','tarea_guardar',{...man,texto:'Otra cosa'}),/Otro compañero/);
 await falla(rpc(JM,'tarea_guardar',{...man,version:2,texto:'La cambio yo'}),/Dar tareas/);await falla(rpc(JM,'tarea_eliminar',man.id,2,false),/Dar tareas/);
 // Lo que se anota cada uno lo maneja solo
 const mia=U();r=await rpc(JM,'tarea_guardar',{id:mia,tipo:'una',dia:hoy,texto:'La anoté yo'});assert.equal(r.faltan[0].propia,true);assert.equal((await rpc(JM,'tareas_resumen')).ultima.texto,'Lejos','lo propio no avisa');
 await rpc(JM,'tarea_guardar',{id:mia,version:1,tipo:'una',dia:hoy,texto:'La cambié'});r=await rpc(JM,'tarea_eliminar',mia,2,false);assert.ok(!textos(r.faltan).includes('La cambié'));p0=await pulso();await rpc(JM,'tarea_eliminar',mia,2,false);assert.equal(await pulso(),p0);
 await falla(rpc(JM,'tarea_marcar',mia,hoy,true),/ya no está/);await falla(rpc(JM,'tarea_guardar',{id:mia,version:3,tipo:'una',dia:hoy,texto:'x'}),/ya se eliminó/);
 for(const x of (await mias()).faltan)await rpc('Oscar','tarea_eliminar',x.id,x.version,true);

 // Fijas: todos los días. Aparece sola cada mañana y no se amontona
 const f=U();await rpc('Oscar','tarea_guardar',{id:f,tipo:'fija',dias:[7,1,2,3,4,5,6,1],texto:'Heladera',...para});r=await mias();assert.deepEqual(r.faltan.map(x=>[x.texto,x.toca,x.dias.length]),[['Heladera',hoy,7]]);
 await rpc(JM,'tarea_marcar',f,hoy,true);assert.equal((await mias()).faltan.length,0);
 await db.query('update tareas set dia=op_hoy()-5 where id=$1',[f]);await db.query("update tareas_hechas set dia=op_hoy()-2,hecha_en=hecha_en-interval '2 days' where tarea=$1",[f]);
 r=await mias();assert.deepEqual(r.faltan.map(x=>x.toca),[hoy],'cinco días después sigue siendo una sola');assert.deepEqual(textos(r.hechas),['Contar la heladera 2']);
 let d=await rpc('Oscar','tareas_anteriores',ids[JM]);assert.deepEqual(d.map(x=>[x.dia,textos(x.hechas.map(texto=>({texto}))),x.faltaron]),await Promise.all([[-1,[],['Heladera']],[-2,['Heladera'],[]],[-3,[],['Heladera']],[-4,[],['Heladera']],[-5,[],['Heladera']]].map(async([n,h,x])=>[await dia(n),h,x])));
 await falla(rpc(JM,'tarea_marcar',f,await dia(1),true),/cambió/);
 // Semanal: la de anteayer sigue pendiente; la que toca mañana todavía no aparece
 const w=U(),z=U();await rpc('Oscar','tarea_guardar',{id:w,tipo:'fija',dias:[await semana(-2)],texto:'Semanal',...para});assert.equal((await mias()).faltan.length,1,'recién cargada no reclama la semana pasada');
 await db.query('update tareas set dia=op_hoy()-20 where id=$1',[w]);assert.deepEqual((await mias()).faltan.map(x=>[x.texto,x.toca]),[['Semanal',await dia(-2)],['Heladera',hoy]]);
 assert.ok(!(await rpc('Oscar','tareas_anteriores',ids[JM])).some(x=>x.faltaron.includes('Semanal')),'todavía la puede hacer: no cuenta como faltante');
 await rpc(JM,'tarea_marcar',w,await dia(-2),true);assert.equal((await mias()).faltan.length,1);await rpc('Oscar','tarea_guardar',{id:z,tipo:'fija',dias:[await semana(1)],texto:'De mañana',...para});assert.equal((await mias()).faltan.length,1);
 assert.deepEqual(textos((await jm()).fijas),['Heladera','Semanal','De mañana']);
 // Cambiar el texto no toca lo que ya se hizo; cambiar los días empieza de nuevo
 const fx=(await jm()).fijas[0];await rpc('Oscar','tarea_guardar',{...fx,texto:'Heladera y freezer'});assert.equal((await uno('select dia::text d from tareas where id=$1',[f])).d,await dia(-5));assert.ok((await rpc('Oscar','tareas_anteriores',ids[JM])).some(x=>x.hechas.includes('Heladera')));
 await rpc('Oscar','tarea_guardar',{...fx,version:2,texto:'Heladera y freezer',dias:[await semana(0),await semana(3)]});assert.equal((await uno('select dia::text d from tareas where id=$1',[f])).d,hoy);
 // De fija a una sola vez: lo que ya se hizo otros días no la da por hecha
 const zx=(await jm()).fijas.find(x=>x.id===w);await rpc('Oscar','tarea_guardar',{...zx,tipo:'una',dias:null,dia:await dia(2)});r=await mias();assert.deepEqual(r.faltan.filter(x=>x.id===w).map(x=>x.toca),[await dia(2)]);
 // Una fija propia para otro día no se pierde de vista, y la maneja quien se la anotó
 const pr=U();r=await rpc(JM,'tarea_guardar',{id:pr,tipo:'fija',dias:[await semana(2)],texto:'Fija mía'});assert.ok(!textos(r.faltan).includes('Fija mía'));assert.deepEqual(r.fijas.filter(x=>x.propia).map(x=>x.texto),['Fija mía']);await rpc(JM,'tarea_eliminar',pr,1,false);

 // Responsabilidades: van con el puesto, no con la persona
 const pu=(await jm()).puesto,q=U();await falla(rpc(JM,'tarea_guardar',{id:q,tipo:'puesto',puesto:pu,texto:'x'}),/Dar tareas/);
 r=await rpc('Oscar','tarea_guardar',{id:q,tipo:'puesto',puesto:pu,texto:'Contestar los reclamos',equipo:true});assert.deepEqual(r.puestos.map(x=>[x.id,textos(x.tareas)]),[[pu,['Contestar los reclamos']]]);
 r=await mias();assert.deepEqual(textos(r.puesto.tareas),['Contestar los reclamos']);assert.ok(!textos(r.faltan).includes('Contestar los reclamos'));await falla(rpc(JM,'tarea_marcar',q,hoy,true),/otra persona/);
 const antes=await uno('select puesto from marcial_roles.asignacion where usuario=$1',[ids.Mateo]);await permiso('Mateo',{'menu.tareas':true});await db.query('update marcial_roles.asignacion set puesto=$2 where usuario=$1',[ids.Mateo,pu]);
 assert.deepEqual(textos((await rpc('Mateo','tareas_leer',false)).puesto.tareas),['Contestar los reclamos'],'la hereda quien entra al puesto');assert.deepEqual((await rpc('Mateo','tareas_leer',false)).faltan,[],'no ve las tareas de otro');
 await db.query('update marcial_roles.asignacion set puesto=$2 where usuario=$1',[ids.Mateo,antes.puesto]);

 // Si se lo apagan, deja de entrar, pero lo que le quedó no se pierde y se puede pasar a otro
 await permiso(JM,{'menu.tareas':false});await falla(rpc(JM,'tareas_leer',false),/no permite/);r=(await jm());assert.equal(r.prendido,false);assert.ok(r.faltan.length);
 await rpc('Oscar','tarea_guardar',{...r.faltan[0],persona:ids.Mateo});assert.deepEqual(textos((await rpc('Mateo','tareas_leer',false)).faltan),[r.faltan[0].texto]);await falla(poner('Oscar',para),/prendido/);
 await permiso(JM,{'menu.tareas':true});

 // Se puede correr otra vez sin perder nada, y sacar
 const n=(await uno('select count(*)::int n from tareas')).n;await correr(sql);assert.equal((await uno('select count(*)::int n from tareas')).n,n);assert.equal((await mias()).hoy,hoy);
 await correr(leer('docs/tareas-deshacer.sql'));
 assert.equal((await uno("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname='public' and proname ~ '^tareas?_'")).n,0);assert.equal((await uno("select to_regclass('public.tareas') t")).t,null);
 assert.equal((await uno("select count(*)::int n from marcial_roles.puesto where reglas ?| array['menu.tareas','tareas.dar']")).n,0);assert.equal((await uno("select count(*)::int n from marcial_roles.asignacion where excepciones ?| array['menu.tareas','tareas.dar']")).n,0);
 await correr(sql);await falla(rpc(JM,'tareas_leer',false),/no permite/);
 console.log('Tareas: todo bien');process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
