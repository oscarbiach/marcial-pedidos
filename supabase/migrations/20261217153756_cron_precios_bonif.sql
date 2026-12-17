create or replace function marcial_roles.solicitar_lista() returns bigint language plpgsql security definer set search_path='' as $$
declare c marcial_roles.lista_control; nonce text:=encode(extensions.gen_random_bytes(32),'hex'); solicitud bigint; llave text;
begin
 select * into c from marcial_roles.lista_control where id for update;
 if c.url is null or c.url !~ '^https://script[.]google[.]com/macros/s/[A-Za-z0-9_-]+/exec$' then raise exception 'URL no configurada';end if;
 llave:=encode(sha256(convert_to(c.secreto,'UTF8')),'hex');
 select net.http_post(url:=c.url,body:=jsonb_build_object('accion','bonif_lista','firma',encode(extensions.hmac('leer:'||nonce,llave,'sha256'),'hex'),'nonce',nonce),timeout_milliseconds:=45000) into solicitud;
 update marcial_roles.lista_control set reto=sha256(convert_to(encode(extensions.hmac('guardar:'||nonce,llave,'sha256'),'hex'),'UTF8')),pedido=clock_timestamp(),ultima=solicitud where id;
 return solicitud;
end $$;
revoke all on function marcial_roles.solicitar_lista() from public,anon,authenticated;
select cron.schedule('marcial-bonif-lista','*/5 * * * *', $cron$select marcial_roles.solicitar_lista() where exists(select 1 from marcial_roles.lista_control where id and url is not null);$cron$);
