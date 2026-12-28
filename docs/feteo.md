# Feteo

Pedidos propios de feteo, peso antes y después, chips de panceta ahumada, paquetitos listos y faltantes (guantes, alcohol, bolsas, etiquetas, film).
Los chips salen de la merma de todos los pedidos del día: hay un solo total por día, con fotos, que se puede corregir.
No suma ni descuenta stock y no cambia pedidos ni repartos. De la carga general solo muestra la panceta para fetear.

## Archivos
- `feteo.js`, `feteo.css`: la pantalla. `operacion.js`, `operacion.css`: piezas compartidas para los próximos módulos de Operación.
- `feteo-avisos.js`: lo que falta, en la campanita de los administradores.
- `supabase/migrations/20261228200000_feteo.sql`: la base. `20261228210000_feteo_chips.sql`: los chips, va después. `docs/feteo-deshacer.sql`: deshace las dos.
- Si se vuelve a correr la primera, hay que volver a correr la segunda: las dos definen `feteo_jornada`.

## Permisos
`menu.feteo` (Administrador y Soporte) y `feteo.tiempos` (Administrador). Se cambian en Administración → Permisos.
La base los controla en cada función; las tablas están cerradas.

## Consultas
- Abrir Feteo o volver a la app con Feteo abierto: `feteo_jornada`. Si nada cambió, contesta solo eso.
- Alguien guarda: cada equipo con Feteo abierto lee una vez, por aviso en vivo (`feteo_pulso`).
- Campanita: `feteo_faltantes_leer` al entrar y cuando cambia un faltante, solo administradores.
- Ninguna se repite por reloj.
- Los chips viajan en `feteo_jornada`: abrir Feteo no suma consultas. Guardarlos es una sola (`feteo_chips_guardar`).

## Publicar y volver atrás
1. Primero la base y después la app. Sin la base, Feteo no aparece y el resto sigue igual.
2. Para dejar de mostrarlo sin perder nada: quitar `menu.feteo` a los puestos.
3. `docs/feteo-deshacer.sql` borra también lo cargado en Feteo. Las fotos quedan en la carpeta privada.

## Pruebas
`node tests/feteo-db.cjs` y `npx playwright test feteo`.
