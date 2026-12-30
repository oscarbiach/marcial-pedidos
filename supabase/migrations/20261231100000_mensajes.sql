-- Clientes, la parte de WhatsApp: guarda los chats, separa a cada persona que escribe (quiere comprar, ya es cliente, proveedor, nos quiere vender, transporte, equipo, personal) y junta lo que espera respuesta, los reclamos y los pedidos.
-- El grupo de cada uno y qué día le toca NO se calculan acá: salen, en la app, de los pedidos y de estas fichas (clientes-grupos.js). Acá se guarda solo lo que no se puede deducir.
-- Los mensajes se borran a los 90 días. De cada persona queda una ficha chica, sin sus mensajes: nombre, número, cuándo habló, qué pidió u ofrece y los datos para filtrar.
-- No contesta nada. No toca cómo entran los comprobantes ni los pedidos: recibe una copia del mensaje, al lado, y mira los pedidos ya cargados.
-- Queda apagado: se prende con «update public.wa_bus_modules set enabled=true,since_at=now() where module='crm'». Se deshace con docs/mensajes-deshacer.sql.
-- Todo vive en el esquema privado crm; desde la app se lee y se escribe solo por funciones. Se puede correr dos veces sin problema.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde
do $$ begin if to_regprocedure('public.op_hoy()') is null then raise exception 'Primero va el archivo de Feteo'; end if; end $$;

-- ── Permisos: lo ve todo el equipo, menos el puesto compartido PASILLO, que se va a sacar ──
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('menu.mensajes','WhatsApp en Clientes',null,'Ver y ordenar en Clientes a la gente que escribe por WhatsApp',false)
on conflict (clave) do nothing;
update marcial_roles.puesto set reglas=jsonb_build_object('menu.mensajes',nombre<>'Puesto PASILLO')||reglas where not reglas ? 'menu.mensajes';
update marcial_roles.control set version=version+1 where id;
insert into public.wa_bus_modules(module,enabled) values('crm',false) on conflict (module) do nothing;

-- ── Tablas ────────────────────────────────────────────────────────
create schema if not exists crm;
revoke all on schema crm from public,anon,authenticated;
-- tipo: vacío hasta que se lee. tipo_fijo: lo eligió una persona y la lectura no lo cambia. no_perdida: una persona la sacó de Perdida; la lectura no la devuelve ahí.
-- etapa: Nueva, En charla y Perdida, para las cuentas del mes y para saber por qué no compró.
-- reclamo y pedido: lo que falta resolver, {desde, que, dice}. Contestar no los cierra: se cierran al cargar el pedido o a mano. resuelto_en: lo anterior a esa hora ya no cuenta.
-- charlas: cada vez que habló, [{d: desde, h: hasta, c: si le contestamos, p: qué pidió}]. Si hacía 15 días que no escribía, empieza otra.
-- datos: lo que sirve para filtrar, {llego, zona, categorias, productos, volumen, frecuencia, pidio_precio, no_hay}. fijos: los que corrigió una persona; la lectura no los toca. no_insistir: pidió que no le escribamos más.
-- ofrece: qué vende o qué hace, para la agenda de proveedores y otros. vuelve: el día en que dijo que vuelve. duda: la lectura no está segura, así que se pregunta en Ordenar ('vende': ¿proveedor o cliente?; 'personal': ¿cliente o personal?).
-- cierre: lo último que una persona dio por cerrado a mano, {que, por, en, y cómo estaba antes}, para poder volver a dejarlo pendiente. tipo_antes: qué era antes de unirlo con un cliente, por si hay que separarlo.
-- desde: primer mensaje. espera_desde: primer mensaje sin contestar. leer_desde: llegó algo que falta leer. turno y vence: quién lo está leyendo, para no leerlo dos veces.
create table if not exists crm.chats(
 id uuid primary key default gen_random_uuid(), contacto text not null unique, nombre text,
 tipo text check(tipo in ('consulta','cliente','proveedor','vende','transporte','equipo','personal','otro')), tipo_fijo boolean not null default false,
 etapa text check(etapa in ('nueva','en_charla','perdida')), etapa_desde timestamptz, motivo_perdida text, no_perdida boolean not null default false,
 necesita text, rubro text, localidad text, resumen text, precios_en timestamptz,
 reclamo jsonb, pedido jsonb, resuelto_en timestamptz,
 charlas jsonb not null default '[]', datos jsonb not null default '{}', fijos text[] not null default '{}', no_insistir boolean not null default false,
 cierre jsonb, tipo_antes text, nombre_fijo text, ofrece text, nota text, vuelve date, duda text check(duda in ('vende','personal')),
 desde timestamptz, entrante_en timestamptz, saliente_en timestamptz, espera_desde timestamptz,
 leer_desde timestamptz, leido_en timestamptz, turno uuid, vence timestamptz, intentos smallint not null default 0,
 version integer not null default 1, creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now());
create index if not exists chats_por_leer on crm.chats(leer_desde) where leer_desde is not null;
create index if not exists chats_abiertos on crm.chats(espera_desde) where espera_desde is not null;
create table if not exists crm.mensajes(
 id text primary key, chat uuid not null references crm.chats(id) on delete cascade, entrante boolean not null, tipo text not null, texto text, ocurrido_en timestamptz not null);
create index if not exists mensajes_chat on crm.mensajes(chat,ocurrido_en desc);
create index if not exists mensajes_fecha on crm.mensajes(ocurrido_en);
create table if not exists crm.eventos(
 id bigint generated always as identity primary key, chat uuid not null references crm.chats(id) on delete cascade, que text not null, valor text, autor text not null, creado_en timestamptz not null default now());
create index if not exists eventos_chat on crm.eventos(chat,id);
create index if not exists eventos_fecha on crm.eventos(creado_en);
-- Cuánto tardamos en contestar, una fila por espera, en minutos de atención. nueva: era la primera respuesta a esa persona. Queda aunque los mensajes se borren.
create table if not exists crm.esperas(chat uuid not null references crm.chats(id) on delete cascade, desde timestamptz not null, hasta timestamptz not null, minutos integer not null, nueva boolean not null, primary key(chat,desde));
create index if not exists esperas_fecha on crm.esperas(desde);
-- A quién se le volvió a escribir para recuperarlo: alguien de WhatsApp que nunca compró (chat) o un cliente que dejó de comprar (cliente). enviado_en se anota solo cuando sale el mensaje; contesto_en, cuando responde.
create table if not exists crm.recuperos(id uuid primary key, chat uuid references crm.chats(id) on delete cascade, cliente uuid references public.clientes(id) on delete cascade, motivo text not null check(motivo in ('sin_respuesta','no_siguio','dejo')), autor text not null,
 creado_en timestamptz not null default now(), enviado_en timestamptz, contesto_en timestamptz, check((chat is null)<>(cliente is null)));
create index if not exists recuperos_chat on crm.recuperos(chat);
create index if not exists recuperos_cliente on crm.recuperos(cliente,creado_en) where cliente is not null;
-- Lo que se confirmó junto en Ordenar, con cómo estaba cada uno antes, para poder deshacerlo.
create table if not exists crm.lotes(id uuid primary key, autor text not null, creado_en timestamptz not null default now(), antes jsonb not null default '[]', deshecho_en timestamptz);
create table if not exists crm.excluidos(contacto text primary key, nombre text, autor text not null, creado_en timestamptz not null default now());
-- horario en minutos del día. tope: cuántas lecturas por día como mucho, para que el gasto no se escape.
create table if not exists crm.config(id boolean primary key default true check(id), minutos integer not null default 30, dias integer not null default 90, tope integer not null default 800,
 horario jsonb not null default '{"semana":[510,1020],"sabado":[540,780],"domingo":null}', dia date, lecturas integer not null default 0,
 -- Lo que se elige para filtrar sale de estas listas: las usan la lectura, la pantalla y la corrección a mano. zonas: donde se reparte; lo demás es «Fuera de zona».
 listas jsonb not null default '{"rubros":["Pizzería","Rotisería","Sandwichería","Hamburguesería","Bar o restaurante","Almacén o despensa","Kiosco","Fiambrería","Panadería","Comedor o catering","Revendedor","Particular","Otro"],
  "zonas":["Santa Fe","Colastiné","Rincón","Arroyo Leyes","Santo Tomé","Sauce Viejo"],"categorias":["Quesos","Fiambres","Lácteos","Almacén","Panificados","Congelados","Bebidas","Golosinas","Otros"],
  "volumenes":["Grande","Mediano","Chico"],"frecuencias":["Semanal","Quincenal","Mensual","Una vez"],"llegadas":["Publicidad","Página","Instagram","Facebook"]}',
 -- Todas las reglas de los grupos y de Recuperar, en un solo lugar: por_dia, cuántos se muestran por día; entre, días entre un mensaje y el siguiente; dejo y veces, dejó de comprar a los 45 días o 3 veces su ritmo, lo que sea más;
 -- primera, a cuántos días del primer pedido se busca el segundo; volvio, días que dura «Volvió»; tarde, atraso desde el que entra por el cupo; espera, días en que alguien sin contestar pasa a Recuperar; compra, en cuántos días tiene que comprar para contar como recuperado;
 -- tope, seguro para que WhatsApp no bloquee el número; esperas, días extra según por qué no compró.
 recuperar jsonb not null default '{"por_dia":10,"entre":9,"dejo":45,"veces":3,"primera":7,"volvio":30,"tarde":14,"espera":15,"compra":30,"tope":30,"esperas":{"Compró en otro lado":30,"No trabajamos el producto":90},"particulares":true,"fuera_de_zona":true}');
insert into crm.config(id) values(true) on conflict (id) do nothing;
-- Aviso en vivo: viaja con los totales y qué chats cambiaron, sin nombres ni textos. La campanita no consulta y la pantalla pide solo esos.
-- agenda: a qué cliente se le acaba de escribir o de cambiar el día, y quién fue. Llega a las demás pantallas sin otra consulta, para que dos personas no le escriban a la vez.
create table if not exists public.crm_pulso(id smallint primary key check(id=1), revision bigint not null, chats jsonb not null default '[]', resumen jsonb not null default '{}', agenda jsonb);
insert into public.crm_pulso(id,revision) values(1,1) on conflict (id) do nothing;

do $$ declare t text; begin
 foreach t in array array['crm.chats','crm.mensajes','crm.eventos','crm.esperas','crm.recuperos','crm.lotes','crm.excluidos','crm.config','public.crm_pulso'] loop
  execute format('alter table %s enable row level security',t);execute format('revoke all on %s from public,anon,authenticated',t);
 end loop;
end $$;
grant select on public.crm_pulso to authenticated;
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists crm_pulso_ver on public.crm_pulso;
create policy crm_pulso_ver on public.crm_pulso for select to authenticated using((select public.marcial_puede('menu.mensajes')));
do $$ begin
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='crm_pulso') then
  alter publication supabase_realtime add table public.crm_pulso;
 end if;
end $$;

-- ── Piezas internas ───────────────────────────────────────────────
-- Nunca se guardan tarjetas, CBU, alias ni claves: se tapan antes de escribir.
create or replace function crm.limpiar(t text) returns text language sql immutable set search_path='' as $$
 select nullif(left(btrim(regexp_replace(regexp_replace(regexp_replace(coalesce(t,''),
  '(\d[ .\-]?){13,}\d','[número oculto]','g'),
  '\m(alias)\M((\s+(de|del|es|mi|cvu|cbu|mp|mercado|pago))*\s*:?\s*)[a-z0-9\-]+(\.[a-z0-9\-]+)+','\1\2[oculto]','gi'),
  '\m(clave|contrase[nñ]a|password|pin|token|c[oó]digo de seguridad)\M((\s+(es|de|del|fiscal|la|mi|banco))*\s*:?\s*)\S*\d\S*','\1\2[oculto]','gi')),2000),'') $$;
-- Un «gracias» no espera respuesta ni gasta una lectura.
create or replace function crm.trivial(t text) returns boolean language sql immutable set search_path='' as $$
 select regexp_replace(translate(lower(coalesce(t,'')),'áéíóú','aeiou'),'[^a-z0-9?]+',' ','g') ~ '^ *((muchas|muchisimas|mil|ok|oki|okey|buenisimo|genial|perfecto|barbaro) +)*(gracias|graciass|igualmente|de nada|ok|oki|okey)?( +(gracias|igualmente|saludos|buen dia|buenas tardes|buenas noches|buen finde|a vos|a ustedes|che|genia|genio))* *$' $$;
-- Lo que contestamos se vuelve a leer solo si puede cerrar la consulta: un «no llegamos» o «no trabajamos».
create or replace function crm.cierra(t text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(lower(t) ~ '\mno (llegamos|repartimos|entregamos|trabajamos|tenemos|hacemos|vendemos)\M',false) $$;
-- Cómo llegó, según lo primero que escribió: las frases armadas de los anuncios y del catálogo, o si nombra la red. Si no lo dice, queda sin dato.
create or replace function crm.llego_de(t text) returns text language sql immutable set search_path='' as $$
 select case when x ~ 'publicidad|\manuncio|(quiero|quisiera|me gustaria (conseguir|tener|recibir)) mas (info|informacion)' then 'Publicidad' when x ~ '(desde|en|de|por) (la|su) (pagina|web)\M|\m(desde|por|en|del) (el )?catalogo\M' then 'Página'
  when x ~ 'instagram|\minsta\M|\m(por|en|de) ig\M' then 'Instagram' when x ~ 'facebook|marketplace|\m(por|en) face\M' then 'Facebook' end from (select regexp_replace(translate(lower(t),'áéíóú','aeiou'),'\s+',' ','g') x) z $$;
-- Si le pasamos un precio o un archivo (la lista). Es solo una marca en la tarjeta: no hace falta que lo lea la IA.
create or replace function crm.con_precio(t text,tipo text) returns boolean language sql immutable set search_path='' as $$
 select tipo='document' or coalesce(lower(t) ~ '\$ ?\d|\m\d{1,3}(\.\d{3})+\M|\m[1-9]\d{4,5}\M|\m(sale|salen|está|esta|están|estan|precio|queda|quedan|cuesta|vale)\M[^0-9]{0,25}\d{3,}',false) $$;
-- Un cliente vinculado se reconoce acá, siempre al momento: vincularlo desde cualquier lado lo cambia de lista solo.
create or replace function crm.vinculados() returns table(contacto text,cliente uuid,cliente_nombre text) language sql stable set search_path='' as $$
 select w.k,(array_agg(c.id))[1],(array_agg(c.nombre))[1]
  from (select distinct public.wa_ar_clave(case when phone_number is null then contact_key else phone_number_id||':'||phone_number end) k,lower(btrim(linked_client_name)) n
   from public.whatsapp_contacts where nullif(btrim(linked_client_name),'') is not null) w
  join public.clientes c on c.nombre_key=w.n and c.eliminado_en is null and c.fusionado_en is null group by w.k having count(*)=1 $$;
-- Lo que no es de comprar va aparte, a la agenda. Un cliente vinculado nunca se aparta solo.
create or replace function crm.aparte(c crm.chats,es boolean) returns boolean language sql immutable set search_path='' as $$
 select coalesce(c.tipo in ('proveedor','vende','transporte','equipo','personal','otro'),false) and (c.tipo_fijo or not es) $$;
-- Lo que todavía no se leyó y no es de un cliente se muestra como consulta, para que nada quede escondido si la lectura no anda.
create or replace function crm.etapa_de(c crm.chats) returns text language sql immutable set search_path='' as $$
 select coalesce(c.etapa,case when c.saliente_en is null then 'nueva' else 'en_charla' end) $$;
-- Minutos de atención entre dos momentos: de noche y los días cerrados no cuentan.
create or replace function crm.minutos(a timestamptz,b timestamptz) returns integer language sql stable set search_path='' as $$
 select coalesce(sum(greatest(0,extract(epoch from least(b,cierra)-greatest(a,abre))/60)),0)::integer from (select (d::date+make_interval(mins=>(h->>0)::integer)) at time zone z.z abre,(d::date+make_interval(mins=>(h->>1)::integer)) at time zone z.z cierra
  from (select 'America/Argentina/Buenos_Aires' z) z cross join lateral generate_series((a at time zone z.z)::date::timestamp,least((b at time zone z.z)::date,(a at time zone z.z)::date+120)::timestamp,interval '1 day') d
   cross join lateral (select horario->(case extract(dow from d) when 0 then 'domingo' when 6 then 'sabado' else 'semana' end) h from crm.config) x where jsonb_typeof(h)='array') y $$;
-- Suma un mensaje suyo a la charla, o empieza otra si hacía 15 días que no escribía.
create or replace function crm.charla(l jsonb,ts timestamptz) returns jsonb language sql immutable set search_path='' as $$
 select case when l='[]' or ts>(l->-1->>'h')::timestamptz+interval '15 days' then (case when jsonb_array_length(l)>=24 then l-1 else l end)||jsonb_build_array(jsonb_build_object('d',ts,'h',ts,'c',false))
  else jsonb_set(l,'{-1,h}',to_jsonb(greatest(ts,(l->-1->>'h')::timestamptz))) end $$;
-- Junta dos listas sin repetir, lo nuevo primero.
create or replace function crm.juntar(viejo jsonb,nuevo jsonb,tope integer) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_agg(v order by o),'[]') from (select v,min(o) o from (select v,o from jsonb_array_elements_text(case when jsonb_typeof(nuevo)='array' then nuevo else '[]' end) with ordinality n(v,o)
  union all select v,1000+o from jsonb_array_elements_text(case when jsonb_typeof(viejo)='array' then viejo else '[]' end) with ordinality n(v,o)) x group by v order by 2 limit tope) y $$;
create or replace function crm.nombre_de(c crm.chats) returns text language sql stable set search_path='' as $$ select coalesce(c.nombre_fijo,pt.nombre(c.contacto),c.nombre) $$;
-- «549…» y un número de teléfono; quien escribe sin mostrar el número queda sin teléfono.
create or replace function crm.telefono_de(c crm.chats) returns text language sql immutable set search_path='' as $$ select substring(c.contacto from ':([0-9]{8,15})$') $$;

-- Lo último que escribió, sin los «gracias»: desde nuestra respuesta anterior, hasta tres mensajes.
create or replace function crm.dice(p_chat uuid) returns text language sql stable set search_path='' as $$
 with m as (select * from crm.mensajes where chat=p_chat),u as (select max(ocurrido_en) t from m where entrante and not (texto is not null and crm.trivial(texto)))
 select left(string_agg(t,E'\n' order by ocurrido_en),400) from (select ocurrido_en,coalesce(texto,'['||case tipo when 'audio' then 'Audio' when 'voice' then 'Audio' when 'image' then 'Foto' when 'video' then 'Video' when 'document' then 'Archivo' when 'location' then 'Ubicación' when 'contacts' then 'Contacto' else 'Mensaje sin texto' end||']') t
   from m,u where entrante and ocurrido_en<=u.t and not (texto is not null and crm.trivial(texto)) and ocurrido_en>coalesce((select max(o.ocurrido_en) from m o where not o.entrante and o.ocurrido_en<u.t),'-infinity') order by ocurrido_en desc limit 3) x $$;

-- Los pedidos de verdad de un cliente, sin cancelados, papelera ni reposiciones. antes: ya compraba cuando escribió por primera vez, así que no es un cliente nuevo.
create or replace function crm.compras(p_cliente text,p_desde timestamptz) returns table(antes boolean,n integer,primero timestamptz) language sql stable set search_path='' as $$
 select coalesce(bool_or(creado_en<p_desde),false),count(*)::integer,min(creado_en) from public.pedidos
  where lower(btrim(cliente))=p_cliente and eliminado_en is null and estado<>'Cancelado' and coalesce(notas,'') not like '🔁 REPOSICIÓN%' $$;

-- Todos los que escribieron, uno por número. De los apartados va lo justo para la agenda; de un chat personal, ni de qué hablaron. La conversación no viaja nunca: solo lo último que escribió, si falta contestarle.
create or replace function crm.personas(p_ids uuid[] default null) returns jsonb language sql stable set search_path='' as $$
 with a as materialized (select c,c.id,case when not x.ap then v.cliente_nombre end cli,x.ap,v.cliente is not null or c.tipo is not distinct from 'cliente' es from crm.chats c left join crm.vinculados() v using(contacto) cross join lateral (select crm.aparte(c,v.cliente is not null) ap) x
   where (p_ids is null or c.id=any(p_ids)) and c.entrante_en is not null and (c.tipo is not null or c.espera_desde is not null or c.leer_desde is not null or c.charlas<>'[]' or v.cliente is not null) order by c.entrante_en desc limit 6000),
 r as (select r.chat,jsonb_build_object('n',count(enviado_en),'ultimo',max(enviado_en),'contesto',max(contesto_en),'por',(array_agg(r.autor order by creado_en desc))[1],'abierto',(array_agg(r.id) filter(where enviado_en is null))[1],'abierto_en',max(creado_en) filter(where enviado_en is null)) j from crm.recuperos r where chat in (select id from a) group by 1),
 k as (select distinct on (e.chat) e.chat,jsonb_build_object('que',e.valor,'por',e.autor,'en',e.creado_en) j from crm.eventos e where e.que='contesto' and e.chat in (select id from a) order by e.chat,e.id desc)
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',a.id,'version',(a.c).version,'nombre',coalesce(cli,crm.nombre_de(a.c)),'telefono',crm.telefono_de(a.c),'cliente',cli,'tipo',(a.c).tipo,'fijo',nullif((a.c).tipo_fijo,false),'duda',(a.c).duda,'nota',(a.c).nota,'ofrece',(a.c).ofrece,
   'resumen',(a.c).resumen,'desde',(a.c).desde,'entrante_en',(a.c).entrante_en,'saliente_en',(a.c).saliente_en,'no_insistir',nullif((a.c).no_insistir,false),'sin_leer',nullif((a.c).leido_en is null,false)))
  ||case when ap then '{}' else jsonb_strip_nulls(jsonb_build_object('etapa',case when not es then crm.etapa_de(a.c) end,'motivo_perdida',(a.c).motivo_perdida,'contestada_en',case when (a.c).etapa='en_charla' then (a.c).etapa_desde end,'necesita',(a.c).necesita,'rubro',(a.c).rubro,'localidad',(a.c).localidad,'precios',nullif((a.c).precios_en is not null,false),
    'espera_desde',(a.c).espera_desde,'vuelve',(a.c).vuelve,'contacto',k.j,'cierre',case when (a.c).cierre is not null then jsonb_build_object('que',(a.c).cierre->'que','por',(a.c).cierre->'por','en',(a.c).cierre->'en') end,'recupero',r.j,'reclamo',case when es then (a.c).reclamo end,'pedido',(a.c).pedido,'dice',case when (a.c).espera_desde is not null or (a.c).reclamo is not null or (a.c).pedido is not null then crm.dice(a.id) end))
    ||jsonb_build_object('charlas',(a.c).charlas,'datos',(a.c).datos) end order by (a.c).entrante_en desc),'[]') from a left join r on r.chat=a.id left join k on k.chat=a.id $$;

-- Lo de la campanita: cuántas personas hay para contestar (las mismas que la columna Contestar de Clientes: una por cliente, aunque escriba desde dos números), desde cuándo esperan y los reclamos.
-- Quien nunca compró y espera hace más de quince días ya no apura: está en Recuperar.
create or replace function crm.resumir() returns jsonb language sql stable set search_path='' as $$
 with a as (select coalesce(lower(btrim(v.cliente_nombre)),c.id::text) quien,c.pedido is not null pedido,x.cli and c.reclamo is not null reclamo,
    case when x.cli or c.no_insistir or public.op_hoy()-(c.espera_desde at time zone 'America/Argentina/Buenos_Aires')::date<=(select (recuperar->>'espera')::integer from crm.config) then c.espera_desde end espera
   from crm.chats c left join crm.vinculados() v using(contacto) cross join lateral (select v.cliente is not null or c.tipo is not distinct from 'cliente' cli) x
   where c.entrante_en is not null and (c.espera_desde is not null or c.reclamo is not null or c.pedido is not null) and not crm.aparte(c,v.cliente is not null)),
 q as (select min(espera) espera,bool_or(reclamo) reclamo from a where reclamo or pedido or espera is not null group by quien)
 select jsonb_build_object('contestar',count(*),'reclamos',count(*) filter(where reclamo),
  -- Desde cuándo espera cada uno (hasta 60): cada equipo saca la cuenta solo, sin volver a preguntar.
  'esperan',coalesce((select jsonb_agg(e order by e) from (select extract(epoch from espera)::bigint e from q where espera is not null order by 1 limit 60) x),'[]'),
  'minutos',(select minutos from crm.config),'horario',(select horario from crm.config)) from q $$;
create or replace function crm.avisar(p_ids uuid[]) returns void language sql set search_path='' as $$
 update public.crm_pulso set revision=revision+1,chats=to_jsonb(p_ids),resumen=crm.resumir(),agenda=null where id=1 $$;
create or replace function crm.anotar_evento(p_chat uuid,p_que text,p_valor text,p_autor text) returns void language sql set search_path='' as $$
 insert into crm.eventos(chat,que,valor,autor) values(p_chat,p_que,p_valor,p_autor) $$;

-- ── Lo que usa el servidor ────────────────────────────────────────
-- Recibe mensajes: [{id,telefono,nombre,entrante,tipo,texto,at,grupo}]. Repetir el mismo envío no duplica. Devuelve cuántos eran nuevos.
create or replace function public.crm_recibir(p_phone text,p_events jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare e jsonb; c crm.chats; k text; ts timestamptz; tx text; en boolean; ti text; n integer:=0; tocados uuid[]:='{}'; prendido timestamptz;
begin
 select since_at into prendido from public.wa_bus_modules where module='crm' and enabled;
 if prendido is null then return 0; end if;
 perform pg_advisory_xact_lock(hashtext('crm_recibir'));
 for e in select value from jsonb_array_elements(p_events) order by value->>'at' loop
  ts:=(e->>'at')::timestamptz; k:=public.wa_ar_clave(p_phone||':'||(e->>'telefono')); en:=(e->>'entrante')::boolean; ti:=coalesce(e->>'tipo','text');
  if k is null or en is null or nullif(e->>'id','') is null or ts is null or ts<prendido or ts<now()-interval '7 days' or ts>now()+interval '5 minutes' or coalesce((e->>'grupo')::boolean,false)
   or exists(select from crm.excluidos where contacto=k) then continue; end if;
  -- Los proveedores conocidos se apartan sin gastar una lectura.
  insert into crm.chats(contacto,nombre,desde,tipo) values(k,public.op_texto(e->>'nombre',120),ts,case when pt.excluido(k) and not exists(select from pt.exclusiones where contacto=k) then 'proveedor' end) on conflict(contacto) do nothing;
  select * into c from crm.chats where contacto=k for update;
  tx:=crm.limpiar(e->>'texto');
  insert into crm.mensajes(id,chat,entrante,tipo,texto,ocurrido_en) values(p_phone||':'||(e->>'id'),c.id,en,left(ti,40),tx,ts) on conflict(id) do nothing;
  if not found then continue; end if;
  n:=n+1;
  if en then
   -- Fotos y documentos siguen su camino de siempre (comprobantes): solos no quedan esperando respuesta.
   if ts>coalesce(c.saliente_en,'-infinity') and (tx is not null and not crm.trivial(tx) or ti in ('audio','voice','video','location','contacts')) then
    if c.espera_desde is null or ts<c.espera_desde then c.espera_desde:=ts;tocados:=tocados||c.id;end if;
   end if;
   if tx is not null and not crm.trivial(tx) or ti in ('audio','voice','video','location','contacts') then
    c.charlas:=crm.charla(c.charlas,ts);
    update crm.recuperos set contesto_en=ts where chat=c.id and contesto_en is null and enviado_en<ts and enviado_en>ts-interval '30 days';
   end if;
   -- Cómo llegó sale solo de su primera charla. Si vino de un anuncio lo dice WhatsApp; si no, lo que escribió.
   if c.datos->>'llego' is null and 'llego'<>all(c.fijos) and jsonb_array_length(c.charlas)<2 and (c.saliente_en is null or c.saliente_en>c.desde) then
    c.datos:=c.datos||jsonb_strip_nulls(jsonb_build_object('llego',coalesce((select e->>'llego' from crm.config where listas->'llegadas' ? (e->>'llego')),crm.llego_de(tx))));
   end if;
   if tx is not null and not crm.trivial(tx) and (coalesce(c.tipo,'consulta') in ('consulta','cliente') or not c.tipo_fijo and (c.tipo='otro' or coalesce(c.leido_en,c.creado_en)<now()-interval '7 days')) then c.leer_desde:=clock_timestamp();c.intentos:=0; end if;
   c.entrante_en:=greatest(c.entrante_en,ts); c.nombre:=coalesce(public.op_texto(e->>'nombre',120),c.nombre);
  else
   -- Un audio de alguien sin leer: con lo que contestamos ya se puede entender qué quería.
   if c.tipo is null and c.espera_desde is not null and tx is not null and ts>=c.espera_desde then c.leer_desde:=coalesce(c.leer_desde,clock_timestamp()); end if;
   if ts>=c.espera_desde then
    insert into crm.esperas(chat,desde,hasta,minutos,nueva) values(c.id,c.espera_desde,ts,crm.minutos(c.espera_desde,ts),c.saliente_en is null) on conflict do nothing;
    c.espera_desde:=null;tocados:=tocados||c.id;
   end if;
   if c.charlas<>'[]' and ts<(c.charlas->-1->>'h')::timestamptz+interval '15 days' then c.charlas:=jsonb_set(c.charlas,'{-1,c}','true'); end if;
   -- El mensaje que se abrió desde Para recuperar ya salió.
   update crm.recuperos set enviado_en=ts where chat=c.id and enviado_en is null and creado_en between ts-interval '2 days' and ts+interval '2 minutes';
   if found then tocados:=tocados||c.id; end if;
   if c.etapa='nueva' and ts>=c.entrante_en then c.etapa:='en_charla';c.etapa_desde:=ts;perform crm.anotar_evento(c.id,'etapa','en_charla','Al contestar');tocados:=tocados||c.id; end if;
   if c.precios_en is null and c.entrante_en is not null and crm.con_precio(tx,ti) then c.precios_en:=ts;tocados:=tocados||c.id; end if;
   if c.tipo='consulta' and c.etapa='en_charla' and crm.cierra(tx) then c.leer_desde:=clock_timestamp();c.intentos:=0; end if;
   c.saliente_en:=greatest(c.saliente_en,ts);
  end if;
  update crm.chats set nombre=c.nombre,desde=least(desde,ts),entrante_en=c.entrante_en,saliente_en=c.saliente_en,espera_desde=c.espera_desde,etapa=c.etapa,etapa_desde=c.etapa_desde,precios_en=c.precios_en,charlas=c.charlas,datos=c.datos,leer_desde=c.leer_desde,intentos=c.intentos,
   version=version+case when c.id=any(tocados) then 1 else 0 end,actualizado_en=now() where id=c.id;
 end loop;
 if tocados<>'{}' then perform crm.avisar((select array_agg(distinct x) from unnest(tocados) x)); end if;
 return n;
end $$;

-- Da los chats que hay que leer, cuando pasaron unos segundos sin mensajes nuevos. La primera vez de cada día, además, borra lo que ya cumplió el plazo.
create or replace function public.crm_tomar(p_cuantos integer default 10,p_quieto integer default 60) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg crm.config; r jsonb; n integer; viejas uuid[];
begin
 if not exists(select from public.wa_bus_modules where module='crm' and enabled) then return '[]'; end if;
 select * into cfg from crm.config where id for update;
 if cfg.dia is distinct from public.op_hoy() then
  delete from crm.mensajes where ocurrido_en<now()-make_interval(days=>cfg.dias);
  -- De toda persona que nos habló queda la ficha chica, sin sus mensajes. Se borra solo quien nunca dijo nada y no tiene nada anotado.
  delete from crm.chats where greatest(entrante_en,saliente_en,creado_en-interval '7 days')<now()-make_interval(days=>cfg.dias) and charlas='[]' and not tipo_fijo and nota is null and ofrece is null and nombre_fijo is null;
  update crm.chats set resumen=null,reclamo=null,pedido=null,leer_desde=null where greatest(entrante_en,saliente_en)<now()-make_interval(days=>cfg.dias) and (resumen is not null or reclamo is not null or pedido is not null or leer_desde is not null);
  update crm.chats set cierre=null where (cierre->>'en')::timestamptz<now()-make_interval(days=>cfg.dias);
  -- Quince días sin contestar: pasa sola a Perdida, para que En charla muestre solo lo que está vivo. Si vuelve a escribir, se reabre.
  with q as (update crm.chats c set etapa='perdida',etapa_desde=now(),motivo_perdida='No contestó',version=version+1,actualizado_en=now() where etapa='en_charla' and tipo in ('consulta','cliente') and espera_desde is null and pedido is null and greatest(entrante_en,saliente_en)<now()-interval '15 days'
    and not exists(select from crm.vinculados() v cross join lateral crm.compras(lower(btrim(v.cliente_nombre)),c.desde) k where v.contacto=c.contacto and k.n>0) returning id),
   e as (insert into crm.eventos(chat,que,valor,autor) select id,'etapa','perdida','Sin respuesta en 15 días' from q)
  select array_agg(id) into viejas from q;
  if viejas is not null then perform crm.avisar(viejas); end if;
  update crm.config set dia=public.op_hoy(),lecturas=0 where id;cfg.lecturas:=0;
 end if;
 with e as (select id from crm.chats where leer_desde<=clock_timestamp()-make_interval(secs=>greatest(p_quieto,0)) and intentos<5 and (vence is null or vence<now())
   order by leer_desde limit least(greatest(p_cuantos,0),25,greatest(cfg.tope-cfg.lecturas,0)) for update skip locked),
 t as (update crm.chats c set turno=gen_random_uuid(),vence=now()+interval '3 minutes',intentos=c.intentos+1 from e where c.id=e.id returning c.*)
 select count(*),coalesce(jsonb_agg(jsonb_build_object('id',t.id,'turno',t.turno,'visto',t.leer_desde,'nombre',crm.nombre_de(t::crm.chats),'es_cliente',v.cliente is not null,'tipo',t.tipo,'resuelto',t.resuelto_en,'listas',cfg.listas,
   'mensajes',(select jsonb_agg(jsonb_build_object('entrante',m.entrante,'tipo',m.tipo,'texto',m.texto,'at',m.ocurrido_en) order by m.ocurrido_en,m.id)
    from (select * from crm.mensajes where chat=t.id and ocurrido_en>now()-interval '15 days' order by ocurrido_en desc,id desc limit 15) m)) order by t.leer_desde),'[]') into n,r from t left join crm.vinculados() v using(contacto);
 if n>0 then update crm.config set lecturas=lecturas+n where id; end if;
 return r;
end $$;

-- Guarda lo leído. Lo que decidió una persona queda como lo dejó.
create or replace function public.crm_anotar(p_id uuid,p_turno uuid,p_visto timestamptz,p jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare c crm.chats; es boolean; nuevo boolean; espera boolean:=coalesce((p->>'espera')::boolean,true); m text:=p->>'motivo'; per text:=public.op_texto(p->>'perdida',80); t jsonb; d jsonb; f text; quien text:='Lectura automática';
begin
 select * into c from crm.chats where id=p_id and turno=p_turno for update;
 if not found then return false; end if;
 es:=exists(select from crm.vinculados() v where v.contacto=c.contacto); nuevo:=c.leer_desde is distinct from p_visto;
 -- Quien consulta y después pide sigue siendo un cliente nuevo: solo un reclamo dice que ya compraba.
 if not c.tipo_fijo then c.tipo:=case when es then 'cliente' when c.tipo='consulta' and p->>'tipo'='cliente' and m is distinct from 'reclamo' then c.tipo when p->>'tipo' in ('consulta','cliente','proveedor','vende','transporte','equipo','personal','otro') then p->>'tipo' else c.tipo end;
  c.duda:=case when not es and p->>'duda' in ('vende','personal') then p->>'duda' end; end if;
 -- Pidió que no le escribamos más. Si una persona ya decidió otra cosa, queda lo de la persona.
 if coalesce((p->>'no_escribir')::boolean,false) and 'no_insistir'<>all(c.fijos) then c.no_insistir:=true; end if;
 c.leido_en:=now();c.leer_desde:=case when nuevo then c.leer_desde end;
 -- A quien consulta y nunca se le contestó, la lectura no lo saca de los que esperan: eso lo decide una persona.
 if not espera and not nuevo and (es or c.tipo<>'consulta' or c.no_insistir or coalesce((c.charlas->-1->>'c')::boolean,true)) then c.espera_desde:=null; end if;
 -- De un chat personal no queda ni el resumen.
 if c.tipo='personal' then c.resumen:=null;c.necesita:=null;c.ofrece:=null;c.datos:='{}';c.charlas:=coalesce((select jsonb_agg(x-'p') from jsonb_array_elements(c.charlas) x),'[]');
 else
  c.resumen:=public.op_texto(p->>'resumen',160);c.necesita:=coalesce(public.op_texto(p->>'necesita',120),c.necesita);
  if 'ofrece'<>all(c.fijos) then c.ofrece:=coalesce(public.op_texto(p->>'ofrece',80),c.ofrece); end if;
  if 'rubro'<>all(c.fijos) then c.rubro:=coalesce(c.rubro,public.op_texto(p->>'rubro',60)); end if;
  c.localidad:=coalesce(c.localidad,public.op_texto(p->>'localidad',60));
  -- Los datos para filtrar se van sumando. Lo que corrigió una persona no se toca.
  d:=c.datos;
  foreach f in array array['zona','volumen','frecuencia'] loop if f<>all(c.fijos) and nullif(p->>f,'') is not null then d:=d||jsonb_build_object(f,p->f); end if; end loop;
  if 'categorias'<>all(c.fijos) then d:=d||jsonb_build_object('categorias',crm.juntar(d->'categorias',p->'categorias',9)); end if;
  if 'pidio_precio'<>all(c.fijos) and coalesce((p->>'pidio_precio')::boolean,false) then d:=d||'{"pidio_precio":true}'; end if;
  -- Lo que pidió y le dijimos que no trabajamos: se cuenta una vez por persona.
  for f in select x from jsonb_array_elements_text(crm.juntar(null,p->'no_hay',8)) x where not coalesce(d->'no_hay' ? x,false) loop perform crm.anotar_evento(c.id,'no_hay',f,quien); end loop;
  c.datos:=d||jsonb_build_object('productos',crm.juntar(d->'productos',p->'productos',12),'no_hay',crm.juntar(d->'no_hay',p->'no_hay',12));
  if c.charlas<>'[]' and public.op_texto(p->>'necesita',120) is not null then c.charlas:=jsonb_set(c.charlas,'{-1,p}',to_jsonb(c.necesita)); end if;
 end if;
 -- Lo que ya se cargó o se dio por resuelto no vuelve a aparecer si no escribió nada después.
 if c.tipo in ('cliente','consulta') and m in ('reclamo','pedido') and c.entrante_en>coalesce(c.resuelto_en,'-infinity') then
  t:=jsonb_build_object('que',coalesce(public.op_texto(p->>'necesita',120),c.resumen),'dice',crm.dice(c.id));
  if m='pedido' then c.pedido:=t||jsonb_build_object('desde',coalesce(c.pedido->'desde',to_jsonb(coalesce(c.espera_desde,c.entrante_en))));
  elsif c.tipo='cliente' then c.reclamo:=t||jsonb_build_object('dice',coalesce(c.reclamo->'dice',t->'dice'),'desde',coalesce(c.reclamo->'desde',to_jsonb(coalesce(c.espera_desde,c.entrante_en)))); end if;
 elsif c.tipo not in ('cliente','consulta') then c.reclamo:=null;c.pedido:=null; end if;
 if c.tipo='consulta' or es and c.etapa is not null then
  if c.etapa is null then
   c.etapa:=crm.etapa_de(c);c.etapa_desde:=coalesce(c.entrante_en,now());
   perform crm.anotar_evento(c.id,'etapa','nueva',quien);if c.etapa<>'nueva' then perform crm.anotar_evento(c.id,'etapa',c.etapa,quien); end if;
  end if;
  if per is not null and not es and c.etapa='en_charla' and not c.no_perdida then c.etapa:='perdida';c.etapa_desde:=now();c.motivo_perdida:=per;c.espera_desde:=case when nuevo then c.espera_desde end;c.pedido:=null;perform crm.anotar_evento(c.id,'etapa','perdida',quien);
  elsif per is null and c.etapa='perdida' and espera then c.etapa:='en_charla';c.etapa_desde:=now();c.motivo_perdida:=null;perform crm.anotar_evento(c.id,'etapa','en_charla',quien); end if;
 end if;
 update crm.chats set tipo=c.tipo,cierre=case when c.tipo<>'personal' then cierre end,duda=c.duda,ofrece=c.ofrece,no_insistir=c.no_insistir,etapa=c.etapa,etapa_desde=c.etapa_desde,motivo_perdida=c.motivo_perdida,necesita=c.necesita,rubro=c.rubro,localidad=c.localidad,resumen=c.resumen,charlas=c.charlas,datos=c.datos,reclamo=c.reclamo,pedido=c.pedido,espera_desde=c.espera_desde,
  leer_desde=c.leer_desde,leido_en=c.leido_en,turno=null,vence=null,intentos=0,version=version+1,actualizado_en=now() where id=c.id;
 perform crm.avisar(array[c.id]);
 return true;
end $$;
-- La lectura falló: se reintenta después. Sin crédito no cuenta como intento, así al volver el crédito sigue sola.
create or replace function public.crm_soltar(p_id uuid,p_turno uuid,p_minutos integer,p_cuenta boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 update crm.chats set turno=null,vence=now()+make_interval(mins=>least(greatest(p_minutos,1),720)),intentos=case when p_cuenta then intentos else greatest(intentos-1,0) end where id=p_id and turno=p_turno;
 if found and not p_cuenta then update crm.config set lecturas=greatest(lecturas-1,0) where id; end if;
end $$;

-- ── Lo que usa la app ─────────────────────────────────────────────
create or replace function crm.exigir() returns void language plpgsql stable set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.mensajes');
end $$;
-- Sin p_ids trae a todos, una sola vez al abrir Clientes; con p_ids, solo esos (el que no vuelve ya no va).
create or replace function public.crm_leer(p_ids uuid[] default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform crm.exigir();
 return jsonb_build_object('revision',(select revision from public.crm_pulso),'gente',crm.personas(p_ids))||case when p_ids is null then jsonb_build_object('resumen',(select resumen from public.crm_pulso),
  'listas',(select listas from crm.config),'recuperar',(select recuperar from crm.config),'guardado_desde',(select min(desde) from crm.chats),
  'prendido',coalesce((select enabled from public.wa_bus_modules where module='crm'),false),'demorada',exists(select from crm.chats where leer_desde<now()-interval '30 minutes' and coalesce(tipo,'consulta') in ('consulta','cliente')),
  'puede_configurar',public.marcial_puede('puestos.administrar'),'puede_vincular',public.marcial_puede('whatsapp.vincular'),'puede_crear',public.marcial_puede('clientes.crear')) else '{}' end;
end $$;
create or replace function public.crm_excluidos() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform crm.exigir();perform public.marcial_exigir('puestos.administrar');
 return coalesce((select jsonb_agg(jsonb_build_object('contacto',contacto,'nombre',coalesce(nombre,split_part(contacto,':',2)),'autor',autor,'at',creado_en) order by creado_en desc) from crm.excluidos),'[]');
end $$;

-- Quien hizo el cambio recibe la ficha ya cambiada y el número del aviso que salió: así no vuelve a preguntar cuando le llega.
create or replace function crm.respuesta(p_ids uuid[],p_cambio boolean) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('ids',to_jsonb(p_ids),'revision',case when p_cambio then (select revision from public.crm_pulso) end,'gente',crm.personas(p_ids)) $$;
create or replace function crm.respuesta(p_id uuid,p_cambio boolean) returns jsonb language sql stable set search_path='' as $$ select crm.respuesta(array[p_id],p_cambio) $$;
-- Cambia qué es: lo usan el botón de la ficha y Ordenar. Lo que eligió una persona no lo cambia la lectura.
create or replace function crm.con_tipo(c crm.chats,t text) returns crm.chats language plpgsql stable set search_path='' as $$
begin
 if t is null or t not in ('consulta','cliente','proveedor','vende','transporte','equipo','personal','otro') then raise exception 'Elegí qué es'; end if;
 c.tipo:=t;c.tipo_fijo:=true;c.duda:=null;c.no_insistir:=false;
 if t<>'consulta' then c.etapa:=null;c.etapa_desde:=null;c.motivo_perdida:=null; elsif c.etapa is null then c.etapa:=crm.etapa_de(c);c.etapa_desde:=now(); end if;
 if t<>'cliente' then c.reclamo:=null; end if;if t not in ('cliente','consulta') then c.pedido:=null; end if;
 if t='personal' then c.resumen:=null;c.necesita:=null;c.ofrece:=null;c.datos:='{}';c.cierre:=null; end if;
 return c;
end $$;
-- Escribe en la tabla lo que cambió y deja anotado quién fue.
create or replace function crm.guardar(a crm.chats,c crm.chats,quien text) returns void language plpgsql set search_path='' as $$
begin
 if c.etapa is distinct from a.etapa and c.etapa is not null then
  if a.etapa is null then perform crm.anotar_evento(c.id,'etapa','nueva',quien); end if;
  if a.etapa is not null or c.etapa<>'nueva' then perform crm.anotar_evento(c.id,'etapa',c.etapa,quien); end if;
 end if;
 if c.tipo is distinct from a.tipo then perform crm.anotar_evento(c.id,'tipo',c.tipo,quien); end if;
 if c.no_insistir is distinct from a.no_insistir then
  if 'no_insistir'<>all(c.fijos) then c.fijos:=c.fijos||'no_insistir'::text; end if;
  perform crm.anotar_evento(c.id,'no_insistir',c.no_insistir::text,quien);
 end if;
 update crm.chats set tipo=c.tipo,tipo_fijo=c.tipo_fijo,cierre=c.cierre,tipo_antes=c.tipo_antes,duda=c.duda,etapa=c.etapa,etapa_desde=c.etapa_desde,motivo_perdida=c.motivo_perdida,no_perdida=c.no_perdida,necesita=c.necesita,resumen=c.resumen,reclamo=c.reclamo,pedido=c.pedido,resuelto_en=c.resuelto_en,espera_desde=c.espera_desde,
  rubro=c.rubro,localidad=c.localidad,datos=c.datos,charlas=c.charlas,fijos=c.fijos,no_insistir=c.no_insistir,nombre_fijo=c.nombre_fijo,ofrece=c.ofrece,nota=c.nota,vuelve=c.vuelve,version=a.version+1,actualizado_en=now() where id=c.id;
end $$;
-- Los cambios de una persona sobre un chat. Repetir el mismo no hace nada; si otro lo cambió antes, avisa.
create or replace function public.crm_operar(p_id uuid,p_version integer,p_op text,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; l jsonb; c crm.chats; a crm.chats; dia date:=nullif(p->>'dia','')::date; et text:=p->>'etapa'; mp text:=public.op_texto(p->>'motivo_perdida',80); quien text:=public.auditoria_usuario(auth.uid());
begin
 perform crm.exigir();
 select * into c from crm.chats where id=p_id for update;
 if not found then raise exception 'Ese chat ya no está guardado'; end if;
 a:=c;
 if p_op='etapa' then
  if et in ('primer_pedido','recompra') then raise exception 'Se pasa sola al cargar el pedido'; end if;
  if et is null or et not in ('nueva','en_charla','perdida') then raise exception 'Elegí la etapa'; end if;
  if et='perdida' and mp is null then raise exception 'Elegí por qué se perdió'; end if;
  -- Moverlo a mano también dice que es una consulta. Una consulta perdida no espera a nadie.
  c.tipo:=coalesce(c.tipo,'consulta');c.etapa:=et;c.motivo_perdida:=case when et='perdida' then mp end;c.no_perdida:=c.no_perdida and et<>'perdida' or a.etapa='perdida' and et<>'perdida';
  if et='perdida' then c.espera_desde:=null;c.pedido:=null; end if;
  if et is distinct from a.etapa then c.etapa_desde:=now(); end if;
 elsif p_op='tipo' then
  c:=crm.con_tipo(c,p->>'tipo');
 elsif p_op='listo' then
  if p->>'que'='reclamo' then c.reclamo:=null; elsif p->>'que'='pedido' then c.pedido:=null; else raise exception 'Acción inválida'; end if;
  if c.reclamo is null and c.pedido is null then c.espera_desde:=null; end if;
  if c is distinct from a then c.resuelto_en:=now();c.cierre:=jsonb_build_object('que',p->>'que','reclamo',a.reclamo,'pedido',a.pedido,'resuelto',a.resuelto_en); end if;
 -- No hace falta contestarle: lo resolvieron por teléfono, o cerró la charla. Esa charla cuenta como contestada.
 elsif p_op='sin_espera' then if a.espera_desde is not null then c.espera_desde:=null;c.cierre:='{"que":"espera"}';if c.charlas<>'[]' then c.charlas:=jsonb_set(c.charlas,'{-1,c}','true'); end if; end if;
 -- Se cerró por error: vuelve a quedar como estaba, aunque hayan pasado días. Si después ya se le contestó, no queda esperando de nuevo.
 elsif p_op='pendiente' then
  if c.cierre is not null then
   if c.cierre->>'que'='espera' and c.saliente_en>(c.cierre->>'en')::timestamptz then raise exception 'Después ya le contestaron. Si hace falta, escribile de nuevo.'; end if;
   if c.espera_desde is null and c.cierre->>'espera' is not null and coalesce(c.saliente_en,'-infinity')<=(c.cierre->>'en')::timestamptz then
    c.espera_desde:=(c.cierre->>'espera')::timestamptz;if c.charlas<>'[]' then c.charlas:=jsonb_set(c.charlas,'{-1,c}',coalesce(c.cierre->'c','false')); end if;
   end if;
   if c.cierre->>'que'='reclamo' then c.reclamo:=coalesce(c.reclamo,nullif(c.cierre->'reclamo','null')); elsif c.cierre->>'que'='pedido' then c.pedido:=coalesce(c.pedido,nullif(c.cierre->'pedido','null')); end if;
   if c.cierre->>'que'<>'espera' then c.resuelto_en:=(c.cierre->>'resuelto')::timestamptz; end if;
   c.cierre:=null;
  end if;
 elsif p_op='no_insistir' then c.no_insistir:=coalesce((p->>'si')::boolean,true);
 -- Qué contestó. Cualquiera de estas cierra la espera; las que dicen un día lo dejan en pausa hasta entonces, sin cambiarlo de grupo.
 elsif p_op='contesto' then
  k:=coalesce(p->>'que','');
  if k not in ('stock','vuelve','no_contesto','otro_lado','no_quiere') then raise exception 'Elegí qué contestó'; end if;
  if k='no_quiere' then c.no_insistir:=true;c.pedido:=null;
  else -- El día que se ve en la pantalla. Si no viene, el de las reglas.
   select coalesce(dia,case k when 'no_contesto' then public.op_hoy()+(recuperar->>'entre')::integer when 'otro_lado' then public.op_hoy()+coalesce((recuperar->'esperas'->>'Compró en otro lado')::integer,30) end) into dia from (select recuperar from crm.config) g;
   if dia is null or dia<=public.op_hoy() or dia>public.op_hoy()+366 then raise exception 'Elegí un día, desde mañana'; end if;c.vuelve:=dia;
  end if;
  if k='otro_lado' then if c.etapa is distinct from 'perdida' then c.etapa:='perdida';c.etapa_desde:=now(); end if;c.motivo_perdida:='Compró en otro lado';c.pedido:=null; end if;
  c.tipo:=coalesce(c.tipo,'consulta');c.espera_desde:=null;if c.charlas<>'[]' then c.charlas:=jsonb_set(c.charlas,'{-1,c}','true'); end if;
  if c.etapa='nueva' then c.etapa:='en_charla';c.etapa_desde:=now(); end if;
 -- El nombre, qué ofrece y la nota, escritos a mano.
 elsif p_op='anotar' then
  if p ? 'nombre' then c.nombre_fijo:=public.op_texto(p->>'nombre',120); end if;
  if p ? 'ofrece' then c.ofrece:=public.op_texto(p->>'ofrece',80);if 'ofrece'<>all(c.fijos) then c.fijos:=c.fijos||'ofrece'::text; end if; end if;
  if p ? 'nota' then c.nota:=public.op_texto(p->>'nota',500); end if;
 -- Corregir a mano lo que sirve para filtrar. Vacío es «sin dato», y también queda.
 elsif p_op='datos' then
  select listas into l from crm.config;
  for k in select jsonb_object_keys(p) loop
   if k='rubro' then if nullif(p->>k,'') is not null and not l->'rubros' ? (p->>k) then raise exception 'Elegí el rubro de la lista'; end if;c.rubro:=nullif(p->>k,'');
   elsif k in ('zona','volumen','frecuencia','llego') then if nullif(p->>k,'') is not null and not (l->(case k when 'zona' then 'zonas' when 'volumen' then 'volumenes' when 'llego' then 'llegadas' else 'frecuencias' end) ? (p->>k) or k='zona' and p->>k='Fuera de zona') then raise exception 'Elegí una opción de la lista'; end if;c.datos:=(c.datos-k)||case when nullif(p->>k,'') is not null then jsonb_build_object(k,p->k) else '{}' end;
   elsif k='categorias' then if jsonb_typeof(p->k)<>'array' or exists(select from jsonb_array_elements_text(p->k) x where not l->'categorias' ? x) then raise exception 'Elegí qué le interesa de la lista'; end if;c.datos:=c.datos||jsonb_build_object(k,p->k);
   elsif k='pidio_precio' then c.datos:=c.datos||jsonb_build_object(k,coalesce((p->>k)::boolean,false));
   else raise exception 'Acción inválida'; end if;
   if k<>all(c.fijos) then c.fijos:=c.fijos||k; end if;
  end loop;
 else raise exception 'Acción inválida'; end if;
 if c is not distinct from a then return crm.respuesta(p_id,false); end if;
 -- Lo que se perdió en el camino y se repite llega igual a lo ya guardado: por eso la versión se mira recién acá.
 if a.version is distinct from p_version then raise exception 'Otro compañero cambió este chat recién. Cerralo y abrilo de nuevo.' using errcode='40001'; end if;
 if p_op in ('listo','sin_espera') then c.cierre:=c.cierre||jsonb_build_object('por',quien,'en',now(),'espera',a.espera_desde,'c',a.charlas->-1->'c'); end if;
 if p_op='listo' then perform crm.anotar_evento(p_id,'listo',p->>'que',quien); elsif p_op='sin_espera' then perform crm.anotar_evento(p_id,'listo','espera',quien); elsif p_op='pendiente' then perform crm.anotar_evento(p_id,'pendiente',a.cierre->>'que',quien);
 -- Cambiar el día no es otro contacto: queda anotado una vez.
 elsif p_op='contesto' and not exists(select from crm.eventos where chat=p_id and que='contesto' and valor=k and autor=quien and (creado_en at time zone 'America/Argentina/Buenos_Aires')::date=public.op_hoy()) then perform crm.anotar_evento(p_id,'contesto',k,quien); end if;
 perform crm.guardar(a,c,quien);
 perform crm.avisar(array[p_id]);
 return crm.respuesta(p_id,true);
end $$;

-- Volver a escribirle a quien nunca compró: se anota al abrir WhatsApp con el mensaje escrito. El Enter lo toca una persona; cuando el mensaje sale, crm_recibir lo da por enviado.
-- p_id lo pone quien toca el botón: repetir el mismo no anota dos.
create or replace function public.crm_recuperar(p_id uuid,p_chat uuid,p_op text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c crm.chats; r jsonb; ult timestamptz; hoy timestamptz:=public.op_hoy()::timestamp at time zone 'America/Argentina/Buenos_Aires';
begin
 perform crm.exigir();perform pg_advisory_xact_lock(hashtext('crm_recuperar'));
 select * into c from crm.chats where id=p_chat for update;
 if not found then raise exception 'Ese chat ya no está guardado'; end if;
 if p_op='abrir' then
  if exists(select from crm.recuperos where id=p_id) then return crm.respuesta(p_chat,false); end if;
  select recuperar into r from crm.config;
  select max(enviado_en) into ult from crm.recuperos where chat=p_chat;
  if c.no_insistir then raise exception 'Pidió que no le escribamos más'; end if;
  if (ult at time zone 'America/Argentina/Buenos_Aires')::date>public.op_hoy()-(r->>'entre')::integer then raise exception 'Ya le escribieron el %. Conviene esperar.',to_char(ult at time zone 'America/Argentina/Buenos_Aires','DD/MM'); end if;
  if (select count(*) from crm.recuperos where creado_en>=hoy and chat is distinct from p_chat)>=(r->>'tope')::integer then raise exception 'Hoy ya les escribieron a %. Seguí mañana, para que WhatsApp no bloquee el número.',r->>'tope'; end if;
  -- Dos personas tocaron «Escribirle» al mismo tiempo: la segunda se entera antes de mandarlo.
  if exists(select from crm.recuperos where chat=p_chat and enviado_en is null and autor<>public.auditoria_usuario(auth.uid()) and creado_en>now()-interval '10 minutes') then
   raise exception '% le está escribiendo en este momento.',(select autor from crm.recuperos where chat=p_chat and enviado_en is null order by creado_en desc limit 1); end if;
  delete from crm.recuperos where chat=p_chat and enviado_en is null;
  insert into crm.recuperos(id,chat,motivo,autor) values(p_id,p_chat,case when c.espera_desde is null then 'no_siguio' else 'sin_respuesta' end,public.auditoria_usuario(auth.uid()));
 elsif p_op='enviado' then update crm.recuperos set enviado_en=now() where id=p_id and chat=p_chat and enviado_en is null;if not found then return crm.respuesta(p_chat,false); end if;
 elsif p_op='anular' then delete from crm.recuperos where id=p_id and chat=p_chat and enviado_en is null;if not found then return crm.respuesta(p_chat,false); end if;
 else raise exception 'Acción inválida'; end if;
 perform crm.avisar(array[p_chat]);
 return crm.respuesta(p_chat,true);
end $$;

-- Une el chat con una ficha de Clientes, siempre elegida por una persona. Si ya compraba antes de escribir, deja de ser un cliente nuevo; si no, sigue su recorrido. Devuelve la fila de WhatsApp que quedó unida.
create or replace function crm.vincular(c crm.chats,p_cliente text,p_nuevo boolean,quien text) returns text language plpgsql set search_path='' as $$
declare w public.whatsapp_contacts; n text:=public.op_texto(p_cliente,120);
begin
 if n is null then raise exception 'Elegí el cliente'; end if;
 if p_nuevo then
  perform public.marcial_exigir('clientes.crear');
  if exists(select from public.clientes where nombre_key=lower(n)) then raise exception 'Ya hay un cliente con ese nombre. Elegilo de la lista.'; end if;
  -- Quien sigue solo a los suyos se queda con el que crea: si no, dejaría de verlo.
  insert into public.clientes(nombre,vendedor) values(n,case when public.seg_es_ve_todo() or public.seg_ve_sin_vendedor() then null else public.seg_nombre() end);
 else select nombre into n from public.clientes where nombre_key=lower(n) and eliminado_en is null and fusionado_en is null;
  if n is null then raise exception 'Elegí un cliente de la lista'; end if;
 end if;
 select * into w from public.whatsapp_contacts where public.wa_ar_clave(case when phone_number is null then contact_key else phone_number_id||':'||phone_number end)=c.contacto order by linked_client_name nulls last,contact_key limit 1 for update;
 if found then
  if nullif(btrim(w.linked_client_name),'') is not null and lower(btrim(w.linked_client_name))<>lower(n) then raise exception 'Ese número ya está vinculado con %',w.linked_client_name using errcode='40001'; end if;
  update public.whatsapp_contacts set linked_client_name=n,updated_at=now() where contact_key=w.contact_key and linked_client_name is distinct from n;
 else insert into public.whatsapp_contacts(contact_key,phone_number_id,phone_number,display_name,linked_client_name) values(c.contacto,split_part(c.contacto,':',1),crm.telefono_de(c),c.nombre,n); end if;
 insert into public.whatsapp_link_log(contact_key,client_name,action,done_by) values(coalesce(w.contact_key,c.contacto),n,'vincular',auth.uid());
 -- Una consulta que se une antes de leerse también empieza su recorrido. Quien ya compraba antes de escribir no es un cliente nuevo.
 if (select k.antes from crm.compras(lower(n),c.desde) k) then c.etapa:=null;
 elsif c.etapa is null and coalesce(c.tipo,'consulta')='consulta' then c.etapa:=crm.etapa_de(c);perform crm.anotar_evento(c.id,'etapa','nueva',quien);if c.etapa<>'nueva' then perform crm.anotar_evento(c.id,'etapa',c.etapa,quien); end if; end if;
 update crm.chats set tipo='cliente',tipo_fijo=false,tipo_antes=case when c.tipo is distinct from 'cliente' then coalesce(c.tipo,'consulta') else tipo_antes end,duda=null,etapa=c.etapa,etapa_desde=case when c.etapa is not null then coalesce(etapa_desde,now()) end,version=version+1,actualizado_en=now() where id=c.id;
 perform crm.anotar_evento(c.id,'cliente',n,quien);
 return coalesce(w.contact_key,c.contacto);
end $$;
create or replace function public.crm_vincular(p_id uuid,p_version integer,p_cliente text,p_nuevo boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare c crm.chats;
begin
 perform crm.exigir();perform public.marcial_exigir('whatsapp.vincular');
 select * into c from crm.chats where id=p_id for update;
 if not found then raise exception 'Ese chat ya no está guardado'; end if;
 if exists(select from crm.vinculados() v where v.contacto=c.contacto and lower(btrim(v.cliente_nombre))=lower(public.op_texto(p_cliente,120))) then return crm.respuesta(p_id,false); end if;
 if c.version is distinct from p_version then raise exception 'Otro compañero cambió este chat recién. Cerralo y abrilo de nuevo.' using errcode='40001'; end if;
 perform crm.vincular(c,p_cliente,p_nuevo,public.auditoria_usuario(auth.uid()));
 perform crm.avisar(array[p_id]);
 return crm.respuesta(p_id,true);
end $$;

-- Se unió por error: el número deja de ser de ese cliente y vuelve a lo que era. Si no se sabe, queda en «Falta unir» para elegir bien. Los pedidos y la ficha del cliente no se tocan.
create or replace function public.crm_separar(p_id uuid,p_version integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare a crm.chats; c crm.chats; w record; era text; quien text:=public.auditoria_usuario(auth.uid());
begin
 perform crm.exigir();perform public.marcial_exigir('whatsapp.vincular');
 select * into a from crm.chats where id=p_id for update;
 if not found then raise exception 'Ese chat ya no está guardado'; end if;
 if not exists(select from public.whatsapp_contacts where public.wa_ar_clave(case when phone_number is null then contact_key else phone_number_id||':'||phone_number end)=a.contacto and nullif(btrim(linked_client_name),'') is not null) then return crm.respuesta(p_id,false); end if;
 if a.version is distinct from p_version then raise exception 'Otro compañero cambió este chat recién. Cerralo y abrilo de nuevo.' using errcode='40001'; end if;
 for w in select contact_key,linked_client_name from public.whatsapp_contacts where public.wa_ar_clave(case when phone_number is null then contact_key else phone_number_id||':'||phone_number end)=a.contacto and nullif(btrim(linked_client_name),'') is not null for update loop
  era:=w.linked_client_name;
  update public.whatsapp_contacts set linked_client_name=null,updated_at=now() where contact_key=w.contact_key;
  insert into public.whatsapp_link_log(contact_key,client_name,action,done_by) values(w.contact_key,w.linked_client_name,'desvincular',auth.uid());
 end loop;
 c:=a;
 if coalesce(a.tipo,'cliente')='cliente' then c:=crm.con_tipo(a,coalesce(a.tipo_antes,'cliente'));c.tipo_fijo:=false;c.no_insistir:=a.no_insistir; end if;
 c.tipo_antes:=null;
 perform crm.anotar_evento(p_id,'separar',era,quien);
 perform crm.guardar(a,c,quien);
 perform crm.avisar(array[p_id]);
 return crm.respuesta(p_id,true);
end $$;

-- Ordenar: confirma varios juntos, cada uno {id, cliente} (es ese cliente) o {id, tipo} (es proveedor, personal…). Repetir el mismo lote no hace nada.
-- A quien otra persona ya resolvió mientras tanto se lo saltea y se avisa; los demás se guardan igual.
create or replace function public.crm_ordenar(p_lote uuid,p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e jsonb; a crm.chats; antes jsonb:='[]'; ids uuid[]:='{}'; fila text; mal jsonb:='[]'; quien text:=public.auditoria_usuario(auth.uid());
begin
 perform crm.exigir();
 if p_lote is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Elegí a quién confirmar'; end if;
 perform pg_advisory_xact_lock(hashtext('crm_ordenar'));
 if exists(select from crm.lotes where id=p_lote) then return crm.respuesta((select coalesce(array_agg((x->>'id')::uuid),'{}') from crm.lotes l,jsonb_array_elements(l.antes) x where l.id=p_lote),false); end if;
 if exists(select from jsonb_array_elements(p_items) x where x ? 'cliente') then perform public.marcial_exigir('whatsapp.vincular'); end if;
 for e in select value from jsonb_array_elements(p_items) loop
  select * into a from crm.chats where id=(e->>'id')::uuid for update;
  if not found or a.version is distinct from (e->>'version')::integer then mal:=mal||jsonb_build_array(jsonb_build_object('id',e->'id','por','Lo cambió otro compañero'));continue; end if;
  fila:=null;
  begin
   if e ? 'cliente' then fila:=crm.vincular(a,e->>'cliente',false,quien); else perform crm.guardar(a,crm.con_tipo(a,e->>'tipo'),quien); end if;
  exception when others then mal:=mal||jsonb_build_array(jsonb_build_object('id',e->'id','por',sqlerrm));continue; end;
  antes:=antes||jsonb_build_array(jsonb_build_object('id',a.id,'fila',fila,'cliente',e->'cliente','chat',to_jsonb(a)-array['contacto','nombre','creado_en']));ids:=ids||a.id;
 end loop;
 if ids='{}' then return jsonb_build_object('mal',mal)||crm.respuesta(array(select (x->>'id')::uuid from jsonb_array_elements(p_items) x),false); end if;
 insert into crm.lotes(id,autor,antes) values(p_lote,quien,antes);
 perform crm.avisar(ids);
 return crm.respuesta(ids,true)||jsonb_build_object('mal',mal);
end $$;
-- Vuelve atrás un lote entero. A quien se tocó después no se le cambia nada.
create or replace function public.crm_ordenar_deshacer(p_lote uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare l crm.lotes; e jsonb; a crm.chats; c crm.chats; ids uuid[]:='{}'; quien text:=public.auditoria_usuario(auth.uid());
begin
 perform crm.exigir();perform pg_advisory_xact_lock(hashtext('crm_ordenar'));
 select * into l from crm.lotes where id=p_lote for update;
 if not found then raise exception 'Eso ya no se puede deshacer'; end if;
 if l.deshecho_en is not null then return crm.respuesta((select coalesce(array_agg((x->>'id')::uuid),'{}') from jsonb_array_elements(l.antes) x),false); end if;
 if exists(select from jsonb_array_elements(l.antes) x where x->>'fila' is not null) then perform public.marcial_exigir('whatsapp.vincular'); end if;
 for e in select value from jsonb_array_elements(l.antes) loop
  select * into a from crm.chats where id=(e->>'id')::uuid for update;
  if not found or a.version<>(e->'chat'->>'version')::integer+1 then continue; end if;
  if e->>'fila' is not null then
   update public.whatsapp_contacts set linked_client_name=null,updated_at=now() where contact_key=e->>'fila' and lower(btrim(linked_client_name))=lower(btrim(e->>'cliente'));
   if found then insert into public.whatsapp_link_log(contact_key,client_name,action,done_by) values(e->>'fila',e->>'cliente','desvincular',auth.uid()); end if;
  end if;
  c:=jsonb_populate_record(a,(e->'chat')-array['desde','entrante_en','saliente_en','espera_desde','leer_desde','leido_en','turno','vence','intentos','charlas','precios_en']);
  perform crm.guardar(a,c,quien);ids:=ids||a.id;
 end loop;
 update crm.lotes set deshecho_en=now() where id=p_lote;
 if ids='{}' then return crm.respuesta('{}'::uuid[],false); end if;
 perform crm.avisar(ids);
 return crm.respuesta(ids,true);
end $$;

-- La nota de un cliente es la observación de su ficha, la misma que se ve en Administración, y pide el mismo permiso. p_antes: cómo estaba cuando se abrió, para no pisar lo que escribió otro.
create or replace function public.crm_nota(p_cliente text,p_texto text,p_antes text) returns void language plpgsql security definer set search_path='' as $$
declare k uuid; o text; n text:=nullif(btrim(p_texto),'');
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('clientes.editar');
 if length(n)>500 then raise exception 'La nota es demasiado larga (máximo 500 letras)'; end if;
 select id,nullif(btrim(observaciones),'') into k,o from public.clientes where nombre_key=lower(btrim(p_cliente)) and eliminado_en is null and fusionado_en is null for update;
 if k is null then raise exception 'Ese cliente ya no figura'; end if;
 if o is not distinct from n then return; end if;
 if o is distinct from nullif(btrim(p_antes),'') then raise exception 'Otro compañero cambió esta nota recién. Cerrá y abrí de nuevo la ficha.' using errcode='40001'; end if;
 update public.clientes set observaciones=n where id=k;
end $$;

-- Cuando se le escribe a un cliente que había dejado de comprar, queda anotado para saber a cuántos se recuperó. Lo hace la base, sin otra consulta de la app. Si se deshace en el día, se borra.
-- Nunca frena el seguimiento: si algo falla, lo que marcó la persona se guarda igual.
create or replace function crm.al_escribir() returns trigger language plpgsql security definer set search_path='' set lock_timeout='2s' as $$
declare hoy date:=public.op_hoy(); u date; ritmo numeric; r jsonb;
begin
 if tg_op='UPDATE' and new.escrito_en is not distinct from old.escrito_en then return null; end if;
 if new.escrito_en is null then
  -- Anotar qué contestó también borra la marca de «escrito»: ahí el intento queda.
  if not exists(select from public.seg_contactos where cliente_id=new.cliente_id and creado_en=now()) then delete from crm.recuperos where cliente=new.cliente_id and contesto_en is null and (creado_en at time zone 'America/Argentina/Buenos_Aires')::date=hoy; end if;
  return null;
 end if;
 if new.escrito_en<>hoy or exists(select from crm.recuperos where cliente=new.cliente_id and (creado_en at time zone 'America/Argentina/Buenos_Aires')::date=hoy) then return null; end if;
 select recuperar into r from crm.config;
 with f as (select distinct p.fecha::date d from public.pedidos p join public.clientes c on lower(btrim(p.cliente))=c.nombre_key where c.id=new.cliente_id and p.eliminado_en is null and p.estado<>'Cancelado' and coalesce(p.notas,'') not like '🔁 REPOSICIÓN%' and p.fecha::date between hoy-180 and hoy),
  g as (select d,d-lag(d) over(order by d) n from f)
 select max(d),percentile_cont(.5) within group(order by n) into u,ritmo from g;
 if hoy-coalesce(u,hoy-181)>=greatest((r->>'dejo')::integer,ceil((r->>'veces')::numeric*coalesce(ritmo,0))) then
  insert into crm.recuperos(id,cliente,motivo,autor,enviado_en) values(gen_random_uuid(),new.cliente_id,'dejo',coalesce(new.actualizado_por,'Seguimiento'),now());
 end if;
 return null;
exception when others then raise warning 'recuperar: %',sqlerrm;return null;
end $$;
drop trigger if exists crm_escribir on public.seg_agenda;
create trigger crm_escribir after insert or update of escrito_en on public.seg_agenda for each row execute function crm.al_escribir();
-- Lo que se anota de un cliente (se le escribió, no contestó, se lo pasó de día) llega en el momento a las demás pantallas abiertas. La nota viaja solo si es una de las que pone la app. Nunca frena el seguimiento.
create or replace function crm.al_agendar() returns trigger language plpgsql security definer set search_path='' set lock_timeout='2s' as $$
begin
 if tg_op='UPDATE' and (new.fecha,new.ciclo,new.escrito_en) is not distinct from (old.fecha,old.ciclo,old.escrito_en) then return null; end if;
 update public.crm_pulso set revision=revision+1,chats='[]',agenda=jsonb_build_object('cliente',new.cliente_id,'fecha',new.fecha,'ciclo',new.ciclo,'escrito',new.escrito_en,'por',new.actualizado_por,
  'contacto',(select jsonb_build_object('resultado',k.resultado,'volver_el',k.volver_el,'nota',case when k.nota in ('No contestó','Pidió tiempo','Compra en otro lado','Le escribimos') then k.nota end,'autor',k.autor,'creado_en',k.creado_en)
   from public.seg_contactos k where k.cliente_id=new.cliente_id and k.creado_en=now() limit 1)) where id=1;
 return null;
exception when others then raise warning 'agenda: %',sqlerrm;return null;
end $$;
drop trigger if exists crm_agendar on public.seg_agenda;
create trigger crm_agendar after insert or update on public.seg_agenda for each row execute function crm.al_agendar();

-- Al cargar un pedido de ese cliente se cierra lo que había pedido por WhatsApp; una reposición cierra el reclamo.
-- Nunca frena un pedido: si algo falla, o la base está ocupada más de dos segundos, el pedido se guarda igual.
create or replace function crm.al_pedido() returns trigger language plpgsql security definer set search_path='' set lock_timeout='2s' as $$
declare l uuid[]; repone boolean:=coalesce(new.notas,'') like '🔁 REPOSICIÓN%';
begin
 select array_agg(distinct c.id) into l from public.whatsapp_contacts w join crm.chats c on c.contacto=public.wa_ar_clave(case when w.phone_number is null then w.contact_key else w.phone_number_id||':'||w.phone_number end)
  where w.linked_client_name is not null and public.wa_name_key(w.linked_client_name)=public.wa_name_key(new.cliente) and case when repone then c.reclamo is not null else c.pedido is not null end;
 if l is null then return null; end if;
 update crm.chats set pedido=case when repone then pedido end,reclamo=case when repone then null else reclamo end,resuelto_en=now(),version=version+1,actualizado_en=now() where id=any(l);
 perform crm.avisar(l);
 return null;
exception when others then raise warning 'mensajes: %',sqlerrm;return null;
end $$;
drop trigger if exists crm_pedido_nuevo on public.pedidos;
create trigger crm_pedido_nuevo after insert on public.pedidos for each row execute function crm.al_pedido();

-- Deja de guardar un chat y borra lo que había. Es del administrador porque no se puede recuperar.
create or replace function public.crm_excluir(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare c crm.chats;
begin
 perform crm.exigir();perform public.marcial_exigir('puestos.administrar');
 select * into c from crm.chats where id=p_id for update;if not found then return; end if;
 insert into crm.excluidos(contacto,nombre,autor) values(c.contacto,crm.nombre_de(c),public.auditoria_usuario(auth.uid())) on conflict(contacto) do nothing;
 delete from crm.chats where id=p_id;
 perform crm.avisar(array[p_id]);
end $$;
create or replace function public.crm_incluir(p_contacto text) returns void language plpgsql security definer set search_path='' as $$
begin perform crm.exigir();perform public.marcial_exigir('puestos.administrar');delete from crm.excluidos where contacto=p_contacto; end $$;

-- ── Las cuentas ───────────────────────────────────────────────────
-- Todos los que nos escribieron por el negocio, con su primera compra. antes: ya compraba cuando escribió por primera vez.
create or replace function crm.gente_medida() returns table(id uuid,desde timestamptz,charlas jsonb,espera_desde timestamptz,rubro text,zona text,datos jsonb,cliente text,cli boolean,antes boolean,primero timestamptz) language sql stable set search_path='' as $$
 with p as materialized (select lower(btrim(cliente)) k,min(creado_en) t from public.pedidos where eliminado_en is null and estado<>'Cancelado' and coalesce(notas,'') not like '🔁 REPOSICIÓN%' group by 1)
 select c.id,c.desde,c.charlas,c.espera_desde,c.rubro,c.datos->>'zona',c.datos,lower(btrim(v.cliente_nombre)),v.cliente is not null or c.tipo is not distinct from 'cliente',coalesce(p.t<c.desde,false) or v.cliente is null and c.tipo is not distinct from 'cliente',case when p.t>=c.desde then p.t end
  from crm.chats c left join crm.vinculados() v using(contacto) left join p on p.k=lower(btrim(v.cliente_nombre)) where c.entrante_en is not null and c.charlas<>'[]' and not crm.aparte(c,v.cliente is not null) $$;
-- Un mes en números: cuánto tardamos, cuántos quedaron sin contestar, a qué hora escriben y qué pasó con los que se quiso recuperar.
create or replace function crm.medir(a timestamptz,b timestamptz) returns jsonb language sql stable set search_path='' as $$
 with g as materialized (select * from crm.gente_medida()),
 e as (select s.minutos,s.nueva,s.desde from crm.esperas s join g on g.id=s.chat where s.desde>=a and s.desde<b),
 q as (select g.*,g.desde>=a nuevo from g where not antes and exists(select from jsonb_array_elements(charlas) x where (x->>'d')::timestamptz>=a and (x->>'d')::timestamptz<b)),
 -- Recuperado: le escribimos para que compre o vuelva a comprar y se le cargó un pedido dentro de los días de crm.config. Un cliente contestó si nos escribió después.
 r as (select coalesce(r.chat,r.cliente) quien,r.motivo,x.n,x.ids,r.contesto_en is not null or r.cliente is not null and exists(select from g o cross join lateral jsonb_array_elements(o.charlas) z where o.cliente=q.nombre_key and (z->>'h')::timestamptz>r.enviado_en) contesto
   from crm.recuperos r left join g on g.id=r.chat left join public.clientes q on q.id=r.cliente left join lateral (select count(*) n,array_agg(p.id) ids from public.pedidos p where lower(btrim(p.cliente))=coalesce(g.cliente,q.nombre_key) and p.eliminado_en is null and p.estado<>'Cancelado' and coalesce(p.notas,'') not like '🔁 REPOSICIÓN%'
    and p.creado_en>r.enviado_en and p.creado_en<r.enviado_en+make_interval(days=>(select (recuperar->>'compra')::integer from crm.config))) x on true where (g.id is not null or q.id is not null) and r.enviado_en>=a and r.enviado_en<b)
 select jsonb_build_object('respondidos',(select count(*) from e),'minutos',(select round(percentile_cont(.5) within group(order by minutos)) from e),'minutos_nuevos',(select round(percentile_cont(.5) within group(order by minutos)) from e where nueva),
  'a_tiempo',(select count(*) from e where minutos<=(select minutos from crm.config)),'sin_contestar',(select count(*) from g where espera_desde>=a and espera_desde<b),
  'horas',(select coalesce(jsonb_agg(jsonb_build_array(h,n) order by h),'[]') from (select extract(hour from t at time zone 'America/Argentina/Buenos_Aires')::integer h,count(*) n from (select desde t from e union all select espera_desde from g where espera_desde>=a and espera_desde<b) x group by 1) y),
  'primera_vez',(select count(*) from q where nuevo),'volvieron',(select count(*) from q where not nuevo),
  'recuperar',(select coalesce(jsonb_object_agg(motivo,jsonb_build_object('escritos',es,'contestaron',co,'compraron',cp)),'{}') from (select motivo,count(distinct quien) es,count(distinct quien) filter(where contesto) co,count(distinct quien) filter(where n>0) cp from r group by 1) x),
  'recuperados',(select count(distinct quien) from r where n>0),'pedidos',(select count(distinct x) from r,unnest(ids) x),
  'llevaron',(select coalesce(jsonb_agg(jsonb_build_object('m',m,'q',q) order by q desc),'[]') from (select case when i.fetear then 'kg' else coalesce(i.medida,case when i.en_unidades then 'unidad' end,'unidad') end m,sum(i.cantidad) q from public.pedido_items i where i.pedido_id in (select x from r,unnest(ids) x) group by 1) y),
  'no_hay',(select coalesce(jsonb_agg(jsonb_build_object('v',v,'n',n) order by n desc,v),'[]') from (select v.valor v,count(distinct v.chat) n from crm.eventos v join g on g.id=v.chat where v.que='no_hay' and v.creado_en>=a and v.creado_en<b group by 1 order by 2 desc,1 limit 12) x)) $$;
-- De quienes escribieron entre dos fechas y no eran clientes: cuántos hay de cada clase y cuántos compraron. v vacío es «sin dato».
create or replace function crm.desglosar(a timestamptz,b timestamptz) returns jsonb language sql stable set search_path='' as $$
 with q as materialized (select * from crm.gente_medida() g where not antes and exists(select from jsonb_array_elements(charlas) x where (x->>'d')::timestamptz>=a and (x->>'d')::timestamptz<b)),
 d as (select 'rubro' k,rubro v,primero from q union all select 'zona',zona,primero from q union all select 'volumen',datos->>'volumen',primero from q union all select 'llego',datos->>'llego',primero from q
  union all select 'categoria',x,primero from q left join lateral jsonb_array_elements_text(coalesce(datos->'categorias','[]')) x on true union all select 'producto',x,primero from q left join lateral jsonb_array_elements_text(coalesce(datos->'productos','[]')) x on true)
 select coalesce(jsonb_object_agg(k,l),'{}') from (select k,jsonb_agg(jsonb_build_object('v',v,'n',n,'c',c) order by v is null,n desc,c desc,v) l from (select *,row_number() over(partition by k order by v is null,n desc,c desc,v) i from (select k,v,count(*) n,count(primero) c from d group by 1,2) x) y where i<=15 or v is null group by k) z $$;

-- Cuántas consultas pasaron por cada etapa entre dos fechas. Quien resultó ser cliente de antes no cuenta. El primer pedido es el que está cargado de verdad.
create or replace function crm.consultas(a timestamptz,b timestamptz) returns jsonb language sql stable set search_path='' as $$
 with c as (select c.id,c.etapa,c.etapa_desde,c.motivo_perdida,c.precios_en,coalesce(k.n,0) n,k.primero from crm.chats c left join crm.vinculados() v using(contacto) left join lateral crm.compras(lower(btrim(v.cliente_nombre)),c.desde) k on v.cliente is not null
   where c.etapa is not null and not crm.aparte(c,v.cliente is not null) and not coalesce(k.antes,false)),
  x as (select e.chat,e.valor from crm.eventos e join c on c.id=e.chat where e.que='etapa' and e.creado_en>=a and e.creado_en<b)
 select jsonb_build_object('nuevas',(select count(distinct chat) from x where valor='nueva'),'contestadas',(select count(distinct chat) from x where valor='en_charla'),'cotizadas',count(*) filter(where precios_en>=a and precios_en<b),
  'primer_pedido',count(*) filter(where primero>=a and primero<b),'perdidas',count(*) filter(where n=0 and etapa='perdida' and etapa_desde>=a and etapa_desde<b),
  'motivos',coalesce((select jsonb_agg(jsonb_build_object('motivo',m,'n',q) order by q desc,m) from (select coalesce(motivo_perdida,'Otro') m,count(*) q from c where n=0 and etapa='perdida' and etapa_desde>=a and etapa_desde<b group by 1) z),'[]')) from c $$;
create or replace function public.crm_mes(p_mes date default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d date:=date_trunc('month',coalesce(p_mes,public.op_hoy()))::date; a timestamptz:=d::timestamp at time zone 'America/Argentina/Buenos_Aires'; b timestamptz:=(d+interval '1 month') at time zone 'America/Argentina/Buenos_Aires'; z timestamptz:=(d-interval '1 month') at time zone 'America/Argentina/Buenos_Aires';
begin
 perform crm.exigir();
 return crm.consultas(a,b)||jsonb_build_object('mes',d,'medidas',crm.medir(a,b),'antes',crm.medir(z,a)||crm.consultas(z,a),'desglose',crm.desglosar(a,b),'desglose_todo',crm.desglosar('-infinity','infinity'),
  'minutos',(select minutos from crm.config),'dias_compra',(select (recuperar->>'compra')::integer from crm.config));
end $$;

create or replace function public.crm_configurar(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare k text; h jsonb:='{}'; v jsonb; mi integer:=(p->>'minutos')::integer;
begin
 perform crm.exigir();perform public.marcial_exigir('puestos.administrar');
 if mi is null or mi not between 5 and 600 then raise exception 'Los minutos van de 5 a 600'; end if;
 foreach k in array array['semana','sabado','domingo'] loop
  v:=p->'horario'->k;
  if jsonb_typeof(v)='array' then
   if jsonb_array_length(v)<>2 or (v->>0)::integer not between 0 and 1440 or (v->>1)::integer not between 0 and 1440 or (v->>0)::integer>=(v->>1)::integer then raise exception 'Revisá los horarios: la hora de cierre va después de la de apertura'; end if;
  else v:='null'; end if;
  h:=h||jsonb_build_object(k,v);
 end loop;
 if h='{"semana":null,"sabado":null,"domingo":null}' then raise exception 'Dejá al menos un día con horario'; end if;
 update crm.config set minutos=mi,horario=h where id;
 perform crm.avisar('{}');
end $$;

-- ── Quién puede llamar cada función ───────────────────────────────
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='crm' or n.nspname='public' and p.proname ~ '^crm_' loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  if f::text ~ '^(public\.)?crm_(recibir|tomar|anotar|soltar)\(' then execute format('grant execute on function %s to service_role',f);
  elsif f::text ~ '^(public\.)?crm_' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
update public.crm_pulso set resumen=crm.resumir() where id=1;
notify pgrst,'reload schema';
commit;
