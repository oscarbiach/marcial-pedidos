# Avisos en vivo para Pasillo (propuesta, sin aplicar)

De día, Pasillo pregunta cada 10 segundos (6 consultas por minuto) porque la pantalla entra con su propia clave, sin un usuario, y así no puede recibir los avisos que ya usa Reparto. Preguntar menos de día demoraría lo que se ve. Para bajar a 1 por minuto y verlo al instante hace falta un cambio en la base. **No está aplicado ni probado y necesita el OK de Oscar.**

## Cambio propuesto

La base manda un aviso vacío ("algo cambió") a un canal cuando cambian los pedidos, sus productos o los retiros. La pantalla, al recibirlo, vuelve a leer con su clave como hoy.

```sql
begin;
create function puesto_pasillo_privado.avisar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Un solo aviso por operación aunque cambien varias tablas.
  if coalesce(current_setting('marcial.pasillo_avisado', true), '') <> txid_current()::text then
    perform set_config('marcial.pasillo_avisado', txid_current()::text, true);
    perform realtime.send('{}'::jsonb, 'cambio', 'pasillo', false);
  end if;
  return null;
end $$;
revoke all on function puesto_pasillo_privado.avisar() from public, anon, authenticated;

create trigger pasillo_avisar after insert or update or delete on public.pedidos
  for each statement execute function puesto_pasillo_privado.avisar();
create trigger pasillo_avisar after insert or update or delete on public.pedido_items
  for each statement execute function puesto_pasillo_privado.avisar();
create trigger pasillo_avisar after insert or update or delete on puesto_pasillo_privado.retiros
  for each statement execute function puesto_pasillo_privado.avisar();
commit;
```

## Antes de aplicarlo

- El canal es público: quien tenga la clave pública de la app puede escucharlo o mandar avisos falsos. No revela datos, pero podría provocar lecturas de más. La pantalla tiene que limitarlas (por ejemplo, una cada 3 segundos como máximo).
- Hay que confirmar en la base que existe `realtime.send` y que el proyecto permite canales públicos.
- Hay que probar que guardar un pedido no tarda más ni falla si el aviso falla.
- La lista de retiros cambia sola a medianoche: la app conserva una lectura por minuto.
- Después hace falta otro cambio en `puesto-pasillo.js` para escuchar el canal.

## Cómo se deshace

```sql
begin;
drop trigger pasillo_avisar on public.pedidos;
drop trigger pasillo_avisar on public.pedido_items;
drop trigger pasillo_avisar on puesto_pasillo_privado.retiros;
drop function puesto_pasillo_privado.avisar();
commit;
```
