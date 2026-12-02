const {PGlite}=require('@electric-sql/pglite'),fs=require('fs'),assert=require('node:assert/strict');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
(async()=>{
 const db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function admin_exigir() returns void language plpgsql as $$begin if auth.uid() is null or auth.uid() not in ('${id(1)}','${id(2)}') then raise exception 'Sin permiso' using errcode='42501';end if;end$$;
 create function gestion_key(text) returns text language sql immutable as $$select lower(trim($1))$$;
 create table clientes(id uuid primary key,nombre text,eliminado_en timestamptz,fusionado_en timestamptz);
 create table productos(id uuid primary key,nombre text,unidad text,activo boolean);
 create table stock_productos(id uuid primary key,codigo text,nombre text,unidad text,activo boolean,producto_id uuid references productos(id));
 create function seg_clientes_aliases() returns table(alias text,nombre text,cliente_id uuid) language sql as $$select null::text,null::text,null::uuid where false$$;
 insert into clientes values('${id(10)}','Cliente',null,null),('${id(11)}','Consumidor Final',null,null);
 insert into productos values('${id(20)}','Carne','kg',true),('${id(21)}','Pan','u',true),('${id(22)}','Sin cargo','u',true);
 grant usage on schema public to authenticated;
 `);
 const migration=fs.readFileSync('supabase/migrations/20261127_bonificaciones_clientes.sql','utf8');await db.exec(migration);await db.exec(migration);
 const as=n=>db.query("select set_config('test.uid',$1,false)",[n?id(n):'']);
 const call=async(f,a)=>(await db.query(`select ${f}(${a.map((_,i)=>'$'+(i+1)).join(',')}) r`,a)).rows[0].r;
 const ref={lista_con_iva:'11050',iva:'10.5'},row=(n,extra={})=>({clave:String(n).padStart(64,'0'),cliente:'Cliente',producto:'Carne',unidad:'kg',fecha:'2026-11-20',comprobante:'Factura A '+n,renglon:'1',cantidad:'2',subtotal_con_iva:'20995',referencia:ref,...extra});
 const rows=[row(1),row(2,{fecha:'2026-11-21',referencia:null,motivo:'Sin IVA cobrado'}),row(3,{producto:'Pan',unidad:'u',subtotal_con_iva:'200',referencia:{lista_con_iva:'100',iva:'21'}}),row(4,{producto:'Sin cargo',unidad:'u',subtotal_con_iva:'0',referencia:null,motivo:'Sin cargo'}),row(5,{cliente:'Consumidor Final'}),row(6,{producto:'Desconocido'})];
 const imp=()=>call('admin_bonificaciones_importar',['prueba.xlsx','a'.repeat(64),JSON.stringify(rows)]);
 await as(1);await db.exec('set role authenticated');await imp();await imp();
 let data=await call('admin_bonificaciones_cliente',[id(10)]);
 const carne=data.productos.find(x=>x.producto==='Carne');assert.equal(carne.porcentaje,5);assert.equal(carne.fecha,'2026-11-20');assert.equal(carne.cobrado_con_iva,10497.5);
 assert.equal(data.productos.find(x=>x.producto==='Pan').porcentaje,0);
 assert.equal(data.productos.find(x=>x.producto==='Sin cargo').estado,'Sin referencia verificada');
 await assert.rejects(db.query('select * from bonif_ventas'),e=>e.code==='42501');
 await db.exec('reset role');assert.equal((await db.query('select count(*) n from bonif_ventas')).rows[0].n,6);
 assert.equal((await db.query('select cliente_id from bonif_ventas where clave=$1',[rows[4].clave])).rows[0].cliente_id,null);
 await as(2);assert.equal((await call('admin_bonificaciones_cliente',[id(10)])).productos.length,3);
 const stats=await call('admin_bonificaciones_resumen',[]);assert.equal(stats.referencias_visibles,2);assert.equal(stats.renglones_pendientes_vinculacion,2);
 // Ni un código reutilizado ni nombres duplicados pueden adjudicar una referencia.
 await db.exec(`insert into stock_productos values('${id(30)}','REUSADO','Producto anterior','u',true,'${id(21)}');
 insert into productos values('${id(23)}','Duplicado','u',true),('${id(24)}','Duplicado','u',true);`);
 const ambiguous=[row(7,{codigo:'REUSADO',producto:'Producto nuevo',unidad:'u'}),row(8,{producto:'Duplicado',unidad:'u'})];
 await call('admin_bonificaciones_importar',['prueba.xlsx','a'.repeat(64),JSON.stringify(ambiguous)]);
 assert.equal((await db.query('select count(*) n from bonif_ventas where clave=any($1) and producto_id is null',[ambiguous.map(x=>x.clave)])).rows[0].n,2);
 await call('admin_bonificaciones_importar',['prueba.xlsx','a'.repeat(64),JSON.stringify([row(9,{fecha:'2026-11-22',subtotal_con_iva:'23205'})])]);
 assert.equal((await call('admin_bonificaciones_cliente',[id(10)])).productos.find(x=>x.producto==='Carne').estado,'Sobre lista');
 await db.exec(`insert into stock_productos values('${id(31)}','STOCK1','Producto de stock','kg',true,null);`);
 const stockRows=[row(10,{codigo:'STOCK1',producto:'Producto de stock'}),row(11,{codigo:'STOCK1',producto:'Producto de stock',unidad:'u'})];
 await call('admin_bonificaciones_importar',['prueba.xlsx','a'.repeat(64),JSON.stringify(stockRows)]);
 const stockRef=(await call('admin_bonificaciones_cliente',[id(10)])).productos.find(x=>x.producto==='Producto de stock');
 assert.equal(stockRef.stock_producto_id,id(31));assert.equal(stockRef.porcentaje,5);
 assert.equal((await db.query('select stock_producto_id from bonif_ventas where clave=$1',[stockRows[1].clave])).rows[0].stock_producto_id,null);
 for(const n of [3,4,null]){await as(n);await db.exec('set role authenticated');await assert.rejects(imp(),e=>e.code==='42501');await assert.rejects(call('admin_bonificaciones_cliente',[id(10)]),e=>e.code==='42501');await assert.rejects(call('admin_bonificaciones_resumen',[]),e=>e.code==='42501');await assert.rejects(db.query('select * from bonif_ventas'),e=>e.code==='42501');await db.exec('reset role');}
 for(const f of ['20261202_bonificaciones_fichas_sheet.sql','20261202_fichas_acuerdos.sql']){
   await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
 }
 await db.exec(`insert into bonif_fichas_ediciones(edicion,reglas) values ('original','[]');
 insert into bonif_fichas_actual values(true,'original');
 insert into bonif_fichas_sheet values ('original',1,'Cliente','Cliente','${id(10)}',
 '[{"producto":"Carne","tipo":"historial","porcentaje":12,"fecha":"2026-12-01","fila":10}]'),
 ('original',2,'Sin vincular','Sin vincular',null,'[]');`);
 const guardar=(p={})=>call('admin_bonif_guardar',Object.values({
   cliente:id(10),gid:null,edicion:'original',producto:'Carne',modo:'precio',iva:10.5,lista:10000,neta:true,
   valor:9945,previa:null,version:id(51),...p
 }));
 const ficha=(cliente,gid=null)=>call('admin_bonif_ficha_sheet',[cliente,gid]);
 const filtrados=()=>call('admin_clientes_con_bonif',[]);
 await as(1);await db.exec('set role authenticated');
 assert.deepEqual(await filtrados(),[id(10)]);
 await guardar();await guardar();
 let acuerdo=(await ficha(null,1)).acuerdos[0];
 assert.equal(acuerdo.porcentaje,10);assert.equal(acuerdo.lista,11050);assert.equal(acuerdo.objetivo,9945);
 await assert.rejects(guardar({version:id(52)}),/Otra persona/);
 await guardar({modo:'porcentaje',iva:21,neta:false,lista:12100,valor:0,previa:id(51),version:id(52)});
 assert.deepEqual(await filtrados(),[]);
 assert.equal((await ficha(id(10))).acuerdos[0].objetivo,12100);
 await guardar({cliente:id(11),producto:'Pote',iva:21,lista:73015.40,neta:false,valor:60000,version:id(53)});
 acuerdo=(await ficha(id(11))).acuerdos[0];
 assert.equal(acuerdo.porcentaje.toFixed(6),'17.825555');
 assert.deepEqual(await filtrados(),[id(11)]);
 await guardar({cliente:null,gid:2,producto:'Pan',modo:'porcentaje',iva:null,lista:null,neta:false,valor:5,version:id(54)});
 assert.equal((await ficha(null,2)).acuerdos[0].porcentaje,5);
 for(const cambios of [{iva:0},{valor:0},{lista:null},{iva:null},{valor:-2},{edicion:'anterior'}]){
   await assert.rejects(guardar({...cambios,previa:id(52),version:id(55)}));
 }
 await assert.rejects(db.query('select * from bonif_acuerdos'),e=>e.code==='42501');
 await as(3);
 for(const op of [guardar,filtrados,()=>ficha(id(10))])await assert.rejects(op(),e=>e.code==='42501');
 await db.exec('reset role');
 console.log('OK: descuentos privados, IVA, precios acordados, filtro y conflictos de edición.');await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
