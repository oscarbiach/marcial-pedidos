# Avisos en vivo para Comprobantes y Pretomas (propuesta, sin aplicar)

Estas dos pantallas no reciben avisos cuando algo cambia: tienen que preguntar. Para bajar de unas 2 consultas por minuto a 1, y enterarse al instante, hace falta un cambio en la base. **No está aplicado ni probado y necesita el OK de Oscar.**

## Cambio propuesto

Una tabla con un número por pantalla. No guarda clientes, importes ni textos: solo avisa que hay que volver a leer.

```sql
begin;
create table public.avisos_pantalla(
  modulo text primary key check (modulo in ('comprobantes','pretomas')),
  revision bigint not null default 0
);
insert into public.avisos_pantalla(modulo) values ('comprobantes'),('pretomas');
alter table public.avisos_pantalla enable row level security;
revoke all on public.avisos_pantalla from anon, authenticated;
grant select on public.avisos_pantalla to authenticated;
create policy avisos_pantalla_leer on public.avisos_pantalla for select to authenticated using (true);

create function public.avisar_pantalla() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.avisos_pantalla set revision = revision + 1 where modulo = tg_argv[0];
  return null;
end $$;
revoke all on function public.avisar_pantalla() from public, anon, authenticated;

create trigger avisar_comprobantes after insert or update or delete on public.marcial_comprobantes
  for each statement execute function public.avisar_pantalla('comprobantes');
create trigger avisar_pretomas after insert or update or delete on pt.fichas
  for each statement execute function public.avisar_pantalla('pretomas');

alter publication supabase_realtime add table public.avisos_pantalla;
commit;
```

## Antes de aplicarlo

- La definición de `pt.fichas` y la de `cp_resumen` no están en este repositorio. Hay que mirarlas en la base: `cp_resumen` también cuenta archivos en cola y errores, y esa cola necesita su propio aviso.
- Todas las escrituras de una pantalla pasan por la misma fila. Si WhatsApp guarda muchas juntas, se esperan entre sí: conviene medirlo en una copia.
- Una pretoma deja de estar "En uso" por el paso del tiempo, sin que nadie escriba. Por eso la app tiene que conservar una lectura por minuto.
- Después hace falta otro cambio en la app para escuchar estos avisos.

## Cómo se deshace

```sql
begin;
drop trigger avisar_comprobantes on public.marcial_comprobantes;
drop trigger avisar_pretomas on pt.fichas;
alter publication supabase_realtime drop table public.avisos_pantalla;
drop function public.avisar_pantalla();
drop table public.avisos_pantalla;
commit;
```
