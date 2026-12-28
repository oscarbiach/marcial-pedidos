// Avisos de Pasillo (docs/pasillo-avisos.sql) sobre una base descartable.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict');
const leer=f=>fs.readFileSync(f,'utf8');
(async()=>{
 const db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create schema puesto_pasillo_privado; create publication supabase_realtime;
 create table pedidos(id text primary key,cliente text,estado text default 'Pendiente');
 create table pedido_items(id bigint generated always as identity primary key,pedido_id text references pedidos on delete cascade,producto text);
 create table puesto_pasillo_privado.retiros(pedido_id text primary key,listo boolean);
 insert into pedidos(id,cliente) values('viejo','Cliente ficticio');
 grant usage on schema public to anon,authenticated;grant all on pedidos,pedido_items to authenticated;grant usage on sequence pedido_items_id_seq to authenticated;`);
 for(let i=0;i<2;i++)await db.exec(leer('docs/pasillo-avisos.sql')); // repetirlo no cambia nada
 const total=async()=>Number((await db.query('select coalesce(sum(revision),0) n from pasillo_avisos')).rows[0].n);
 assert.equal(await total(),0);
 // Quien guarda pedidos no necesita permiso sobre los avisos. Un pedido con sus productos es un solo aviso.
 await db.exec("set role authenticated; begin; insert into pedidos(id,cliente) values('p1','Otro'); insert into pedido_items(pedido_id,producto) values('p1','Pan'),('p1','Queso'); commit;");
 assert.equal(await total(),1);
 await db.exec("update pedidos set estado='Despachado' where id='p1'");assert.equal(await total(),2);
 await db.exec("delete from pedido_items where producto='Queso'");assert.equal(await total(),3);
 await db.exec("reset role; insert into puesto_pasillo_privado.retiros values('p1',true)");assert.equal(await total(),4);
 // Una operación que se deshace no deja aviso, y la siguiente avisa normalmente.
 await db.exec("begin; update pedidos set cliente='x'; rollback;");assert.equal(await total(),4);
 await db.exec("update pedidos set cliente='y' where id='p1'");assert.equal(await total(),5);
 for(const rol of ['anon','authenticated']){
  await db.exec('set role '+rol);assert.equal(await total(),5);
  await assert.rejects(db.exec('update pasillo_avisos set revision=0'),/permission denied/);
  await assert.rejects(db.exec('delete from pasillo_avisos'),/permission denied/);await db.exec('reset role');
 }
 assert.deepEqual((await db.query("select column_name c from information_schema.columns where table_name='pasillo_avisos' order by 1")).rows.map(x=>x.c),['id','revision']);
 assert.deepEqual((await db.query("select tablename t from pg_publication_tables where pubname='supabase_realtime'")).rows,[{t:'pasillo_avisos'}]);
 // Si el aviso falla, el pedido se guarda igual.
 await db.exec("alter table pasillo_avisos rename to roto; insert into pedidos(id,cliente) values('p2','Guardado'); alter table roto rename to pasillo_avisos;");
 assert.equal((await db.query("select count(*)::int n from pedidos where id='p2'")).rows[0].n,1);
 const t=Date.now();await db.exec("insert into pedidos(id,cliente) select 'm'||g,'Muchos' from generate_series(1,2000) g");
 assert.equal(await total(),6);console.log('2.000 pedidos juntos: 1 aviso,',Date.now()-t,'ms');
 await db.exec(leer('docs/pasillo-avisos-deshacer.sql'));
 await db.exec("insert into pedidos(id,cliente) values('p3','Después')");
 assert.equal((await db.query("select count(*)::int n from pg_trigger where tgname='pasillo_avisar'")).rows[0].n,0);
 console.log('Avisos de Pasillo: ok');await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
