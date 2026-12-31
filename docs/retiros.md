# Ventas y retiros

Anotar en la puerta qué se llevó el cliente, cuánto es, cómo pagó y quién quedó debiendo.

- **Un retiro con pedido:** se toca el pedido, se corrige lo que se llevó y se cobra. El pedido queda despachado.
- **Una venta sin pedido:** se elige el cliente y los productos. Crea un pedido de retiro ya despachado.
- **Cobro:** efectivo, transferencia, parte y parte, o todavía no pagó. Se puede cobrar en varias veces y en días distintos; cada peso va al día en que entró.
- **Precio:** sale solo de la lista y del acuerdo del cliente, si el producto está vinculado con la lista. Si no, o si falta un peso, se escribe a mano.
- **Volver atrás desde Pedidos:** si un retiro ya anotado vuelve a Pendiente, se cancela o va a la papelera, su cobro se anula solo y el pedido recupera el pago que tenía.

## Archivos
- `retiros.js`, `retiros.css`: la pantalla. Usan las piezas de `operacion.js`.
- `supabase/migrations/20261231140000_retiros.sql`: la base. `docs/retiros-deshacer.sql`: la deshace.
- `supabase/migrations/20261231160000_retiros_precios_rapidos.sql`: la lista de precios contesta en 0,05 s en vez de 1,7 s, con los mismos precios.

## Permisos
`menu.retiros` (anotar y cobrar) arranca prendido en Administrador y Soporte. `retiros.anular` (anular una venta o un cobro) sigue a `puestos.administrar`.
La base los controla en cada función; las tablas están cerradas.

## La regla sobre los pedidos
`retiro_seguir_pedido` se ejecuta solo cuando un pedido **de retiro** deja de estar despachado o se elimina. Los pedidos de reparto no pasan por ella: ni el armado ni la entrega hacen nada nuevo.

## Consultas
- Al entrar a la app: ninguna.
- Abrir Ventas y retiros: dos cortas (`retiro_precios`, que contesta «igual» si la lista no cambió, y `retiros_leer`).
- Elegir un cliente o un pedido: una (`retiro_ficha`). «No cobrados»: una (`retiros_deben`), solo al abrirlo.
- Anotar o cobrar: un guardado.
- Con la pantalla abierta, una lectura cuando cambia un retiro. Ninguna se repite por reloj: cada minuto solo se mira, sin consultar, si cambió el día.

## Publicar y volver atrás
1. Primero la base y después la app. Sin la base, Ventas y retiros no aparece y el resto sigue igual.
2. Para dejar de mostrarlo sin perder nada: sacarle `menu.retiros` a los puestos.
3. `docs/retiros-deshacer.sql` borra también las ventas y los cobros anotados. Los pedidos quedan como están.

## Pruebas
`node tests/retiros-db.cjs`, sobre una base descartable con datos inventados. Las pantallas se prueban en Marcial PRUEBA.
