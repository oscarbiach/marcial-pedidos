# Compras

Facturas y remitos de proveedores. Quien recibe la mercadería manda la foto; un administrador la controla en la PC, con la foto al lado, y ahí elige si es factura o remito.
No suma ni descuenta stock y no cambia pedidos, precios de venta ni pagos a proveedores.

- En el celular, y para quien no controla también en la PC: sacar la foto, guardar y ver si salió bien.
- En la PC, quien controla ve «Para controlar» y las compras ya cargadas, con el aumento de cada producto contra la compra anterior.
- La misma foto y el mismo número del mismo proveedor no entran dos veces. Si se parece a otra, pregunta.
- Una fecha rara avisa y deja guardar.

## Archivos
- `compras.js`: la pantalla. Usa las piezas de `operacion.js` y `operacion.css`.
- `supabase/migrations/20261229190000_compras.sql`: la base. `docs/compras-deshacer.sql`: la deshace.

## Permisos
- `menu.compras` (Administrador y Soporte): mandar la foto. Ve solo las propias y ningún costo.
- `compras.controlar` (Administrador): ver todas las fotos, los datos, los precios y los totales.

Se cambian en Administración, Puestos y permisos. La base los controla en cada función y en cada foto; las tablas están cerradas.

## Lector
Al abrir «Controlar», la función `compra-lectura` transcribe la foto con IA: proveedor, número, fecha, total y todos los productos. Solo propone: siempre se revisa contra la foto.
Si no contesta en un minuto, lee el lector gratuito del propio equipo, que solo propone los datos de arriba.

- `supabase/functions/compra-lectura/`: recibe `{id, fotos}` y devuelve `{lectura}`. Pide `compras.controlar`, porque la lectura muestra costos.
- `supabase/functions/_shared/lector/`: `ia.mjs` es la única puerta a la IA (OpenAI o Claude), `remito.mjs` dice qué copiar y controla las cuentas, `leer.mjs` decide cuándo alcanza el modelo económico y cuándo entra el preciso.
- La IA solo copia lo que ve. Los números, las fechas, los CUIT y las sumas los resuelve `numeros.mjs`. Lo que no cierra queda marcado para revisar.
- Las mismas fotos no se leen ni se pagan dos veces. Tope: 200 lecturas por día.
- Cambiar de proveedor: cargar `ANTHROPIC_API_KEY` en los secretos de Supabase y poner `LECTOR_IA=claude`. Si el elegido se queda sin crédito, sigue solo con el otro cuando su clave está cargada.
- Cada lectura queda en `lecturas_ia`, con lo que costó. `select lecturas_ia_resumen(30)` y `select compra_lectura_aciertos(60)` dicen cuánto se gastó y qué hubo que corregir, por proveedor. Se corren a pedido.

## Consultas
- Celular: `compras_cargadas`, una al abrir. Guardar la foto es una sola y ya devuelve el renglón.
- PC: `compras_leer`, una al abrir, con las últimas 30. «Ver más» y buscar son una cada vez.
- Con la pantalla abierta en la PC, una lectura cuando alguien carga o cambia algo, por aviso en vivo (`compras_pulso`).
- Controlar: baja la foto una vez y pide `compra_reconocer` solo si el lector trajo productos. El lector suma una consulta (`compra_lectura_previa`) y una escritura (`lecturas_ia`) por compra leída.
- Ninguna se repite por reloj. Con Compras cerrado no consulta nada.

## Publicar y volver atrás
1. Primero la base y después la app. Sin la base, Compras no aparece y el resto sigue igual.
2. Para dejar de mostrarlo sin perder nada: quitar `menu.compras` a los puestos.
3. Para volver al lector gratuito: `sinLector=true` en `compras.js`. `docs/lector-deshacer.sql` borra el registro de lecturas y va antes que el de Compras.
4. `docs/compras-deshacer.sql` borra también las compras cargadas. Las fotos quedan en la carpeta privada.

## Pruebas
`node tests/compras-db.cjs` y `node tests/lector.mjs` (con la IA simulada, sin internet), sobre una base descartable con datos inventados. Las pantallas se prueban en Marcial PRUEBA.
