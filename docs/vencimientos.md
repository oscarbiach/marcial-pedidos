# Vencimientos y Alertas

**Vencimientos** muestra todo lo anotado en cuatro colores: Vencidos, En 7 días, En 30 días y Después. **Alertas** muestra solo lo que pide hacer algo: qué sacar y qué vender ya.

- Cada ingreso es un lote distinto, aunque se repita el producto. El número sale solo, por producto, desde 000, y no se vuelve a usar (salvo que se borre el último, anotado por error).
- Se anota cuando se quiere: producto, fecha y cantidad. Si al controlar una compra se pone la fecha, el lote se anota solo.
- «Se terminó» lo pasa al historial. Si ya estaba vencido queda como «Se venció», con lo que quedaba, y el aviso deja cambiarlo a «Se vendió». Se deshace en el momento o, cuando se quiera, con «Devolver» desde el historial o la ficha: vuelve con su número, su fecha y lo que quedaba.
- Lo que queda es lo anotado menos lo vendido según Pedidos. Se corrige a mano con el lápiz de la ficha. Un lote nunca se va solo: lo tilda una persona.

## Qué entra en Alertas
Solo por la fecha: lo vencido va a «Sacar» y lo que vence dentro de los días de «Avisar» (20 para empezar, de 1 a 120, el mismo número para todos), a «Vender ya». No hay ritmo de venta ni estimaciones.

## La barra: lo vendido de verdad
`vencimientos_vendidos` cuenta los pedidos desde que se contó cada lote (`contado_en`).
- Cuenta lo cargado después de anotar el lote, salga cuando salga, y lo cargado antes que se despacha otro día. Lo despachado el mismo día no cuenta: no se sabe si fue antes de contar.
- El producto se reconoce por su nombre o por otro nombre ya vinculado en Productos. Un renglón escrito a mano que no está vinculado no descuenta.
- No cuenta lo cancelado, lo borrado ni lo que faltó (usa `cantidad_entregada` si está). Si un pedido se cancela, vuelve solo.
- Descuenta primero del lote que vence antes, si no estaba vencido el día de la venta; cuando se completa, sigue el próximo.
- Al corregir la cantidad se vuelve a contar desde ese momento. Un lote terminado se queda con sus ventas: no le pasan al que sigue.
- Cajas y unidades se comparan con las unidades por caja del producto. Lo vendido por kilo no se puede restar de piezas: se muestra aparte, «sin descontar».
- La app no lleva el stock: si había mercadería sin anotar, puede descontar de más. Se arregla con el lápiz.

«Quién lo lleva» aparece solo al abrir el producto: sale de los pedidos de los últimos cuatro meses, primero el que más veces lo pidió. El botón de WhatsApp deja el mensaje escrito y lo manda una persona. No propone precios.

## Archivos
- `vencimientos.js`: los datos y los avisos en vivo de los dos módulos, y la pantalla Vencimientos. `alertas.js`: la pantalla Alertas y su renglón en la campanita. `vencimientos.css`: los estilos de las dos.
- `supabase/migrations/20261230120000_vencimientos.sql`: la base. `docs/vencimientos-deshacer.sql`: la deshace.

## Permisos
`menu.vencimientos` (ver, anotar, terminar y corregir) y `menu.alertas` (ver Alertas, terminar y cambiar los días de aviso). Arrancan para Administrador y Soporte. La base los controla en cada función; las tablas están cerradas.

## Consultas
- Al entrar a la app: `vencimientos_resumen`, un renglón para la campanita, solo quien tiene Alertas.
- Abrir cualquiera de las dos: `vencimientos_leer`, una vez. Pasar de una a la otra, filtrar y buscar no consultan.
- Abrir un producto: `vencimientos_producto`. Abrir el historial: `vencimientos_historial` (los últimos 300).
- Anotar, corregir, terminar, deshacer o cambiar los días: un guardado que ya devuelve la pantalla al día.
- Cuando otro cambia algo: una lectura en cada equipo que lo tenga (`vencimientos_pulso`), corta si está en otra pantalla.
- Con una de las dos pantallas abierta, una lectura cuando cambia un pedido que lleva algo anotado, como mucho cada 30 segundos. Usa los pedidos que la app ya tiene para saber si cambió algo.
- Ninguna se repite por reloj. Al cambiar el día se lee una vez.

## Publicar y volver atrás
1. Primero la base y después la app. Necesita Feteo. Si Compras ya está, toma las fechas cargadas ahí que todavía no vencieron.
2. Para dejar de mostrarlos sin perder nada: sacarles el permiso a los puestos.
3. `docs/vencimientos-deshacer.sql` borra también los lotes anotados. No toca Compras.

## Pruebas
`node tests/vencimientos-db.cjs`, con la base descartable y datos inventados. Las pantallas se prueban en Marcial PRUEBA: `node pruebas/pantallas.cjs vencimientos,vencimientos-quieto,alertas`.
