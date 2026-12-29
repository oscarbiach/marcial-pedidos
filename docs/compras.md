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
Por ahora lee solo el lector gratuito que ya usa la app, en el propio equipo: propone proveedor, número, fecha y total. Los productos se cargan a mano.
El lector del servidor (`compra-lectura`) todavía no está publicado: `sinLector` en `compras.js` evita llamarlo. Cuando esté, va en `false`.

## Consultas
- Celular: `compras_cargadas`, una al abrir. Guardar la foto es una sola y ya devuelve el renglón.
- PC: `compras_leer`, una al abrir, con las últimas 30. «Ver más» y buscar son una cada vez.
- Con la pantalla abierta en la PC, una lectura cuando alguien carga o cambia algo, por aviso en vivo (`compras_pulso`).
- Controlar: baja la foto una vez y pide `compra_reconocer` solo si el lector trajo productos.
- Ninguna se repite por reloj. Con Compras cerrado no consulta nada.

## Publicar y volver atrás
1. Primero la base y después la app. Sin la base, Compras no aparece y el resto sigue igual.
2. Para dejar de mostrarlo sin perder nada: quitar `menu.compras` a los puestos.
3. `docs/compras-deshacer.sql` borra también las compras cargadas. Las fotos quedan en la carpeta privada.

## Pruebas
`node tests/compras-db.cjs`, sobre una base descartable con datos inventados. Las pantallas se prueban en Marcial PRUEBA.
