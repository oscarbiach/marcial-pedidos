-- Reserva previa, compartida por todos los dispositivos. Solo el servidor puede consumir.
create table marcial_roles.transito_cupo(
 mes date not null, tipo text not null, usado int not null check(usado>0), primary key(mes,tipo)
);
alter table marcial_roles.transito_cupo enable row level security;
revoke all on marcial_roles.transito_cupo from public,anon,authenticated;
create function public.transito_reservar(p_tipo text,p_n int) returns boolean
language plpgsql security definer set search_path='' as $$
declare limite int; costo int;
begin
 if p_tipo not in ('matriz','ruta') or p_tipo is null or p_n is null or p_n not between 2 and 50 then return false;end if;
 limite:=case when p_tipo='matriz' then 2300 else 18000 end;
 costo:=case when p_tipo='matriz' then least(p_n,5)*p_n else 1 end;
 insert into marcial_roles.transito_cupo as c values(date_trunc('month',now() at time zone 'UTC')::date,p_tipo,costo)
 on conflict(mes,tipo) do update set usado=c.usado+costo where c.usado+costo<=limite;
 return found;
end $$;
revoke all on function public.transito_reservar(text,int) from public,anon,authenticated;
grant execute on function public.transito_reservar(text,int) to service_role;
