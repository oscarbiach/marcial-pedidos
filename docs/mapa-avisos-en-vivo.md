# Mapa: avisos en vivo de clientes y direcciones

**Estado: escrito, NO aplicado.** Requiere el OK de Oscar. No está en
`supabase/migrations` a propósito, para que nadie lo aplique por inercia.

## Para qué sirve

El Mapa ya recibe avisos de `pedidos` y `reparto_pulso`. Con este cambio también
los recibiría de `clientes` y `cliente_direcciones`, y un pin corregido por otra
persona se vería al instante.

Sin este cambio el Mapa funciona igual: relee clientes y direcciones al abrir, al
tocar «Actualizar», cuando un pedido nombra un cliente que no conoce y cada 10
minutos. La app intenta la conexión una vez al abrir y, si la base no publica esas
tablas, la cierra sin afectar los avisos de pedidos.

## Antes de aplicarlo

1. Confirmar qué tablas se publican hoy:
   `select tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public';`
2. Confirmar que las dos tablas tienen seguridad por fila activa y que sus reglas de
   lectura no muestran a un vendedor clientes fuera de su cartera. Los avisos
   respetan esas mismas reglas.
3. Evitar cargas masivas de clientes con el Mapa abierto: cada fila genera un aviso.

## Aplicar

```sql
do $$
declare t text;
begin
  foreach t in array array['clientes','cliente_direcciones'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
```

## Volver atrás

```sql
alter publication supabase_realtime drop table public.clientes;
alter publication supabase_realtime drop table public.cliente_direcciones;
```

No borra ni modifica datos. Si alguna de las dos ya se publicaba antes, no quitarla.
