-- El receptor usa un desafío aleatorio de un uso. El navegador nunca recibe las credenciales.
create extension if not exists pg_net with schema extensions;
create table marcial_roles.lista_control(
 id boolean primary key default true check(id), url text,
 secreto text not null default encode(extensions.gen_random_bytes(32),'hex'),
 reto bytea, pedido timestamptz, recibido timestamptz, ultima bigint, errores int
);
create table marcial_roles.lista_vinculos(
 destino text not null, clave text not null, codigo text not null, descripcion text not null,
 medida text not null check (medida in ('kg','unidad','caja')), grupo boolean not null default false,
 primary key(destino,clave)
);
alter table marcial_roles.lista_control enable row level security;
alter table marcial_roles.lista_vinculos enable row level security;
revoke all on marcial_roles.lista_control,marcial_roles.lista_vinculos from anon,authenticated,public;
insert into marcial_roles.lista_control(id) values(true);
alter table public.bonif_acuerdos add column lista_origen text, add column lista_alerta boolean;
create function marcial_roles.solicitar_lista() returns bigint language plpgsql security definer set search_path='' as $$
declare c marcial_roles.lista_control; nonce text:=encode(extensions.gen_random_bytes(32),'hex'); solicitud bigint;
begin
 select * into c from marcial_roles.lista_control where id for update;
 if c.url is null or c.url !~ '^https://script[.]google[.]com/macros/s/[A-Za-z0-9_-]+/exec$' then raise exception 'URL no configurada';end if;
 select net.http_post(url:=c.url,body:=jsonb_build_object('accion','bonif_lista','firma',c.secreto,'nonce',nonce),timeout_milliseconds:=45000) into solicitud;
 update marcial_roles.lista_control set reto=sha256(convert_to(nonce,'UTF8')),pedido=clock_timestamp(),ultima=solicitud where id;
 return solicitud;
end $$;
revoke all on function marcial_roles.solicitar_lista() from public,anon,authenticated;
