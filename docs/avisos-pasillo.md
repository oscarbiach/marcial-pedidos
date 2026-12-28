# Avisos en vivo para Pasillo

De día, Pasillo pregunta cada 10 segundos (6 consultas por minuto por pantalla) porque entra con su propia clave, sin un usuario, y no recibe los avisos que ya usa Reparto. **El cambio en la base se aplicó el 28/12/2026 a las 10:31, con el OK de Oscar.**

- `pasillo-avisos.sql`: el cambio. `pasillo-avisos-deshacer.sql`: cómo se vuelve atrás.
- `tests/pasillo-avisos-db.cjs`: la prueba en una base descartable.

## Qué hace

- Crea una tabla chica que solo tiene números, sin pedidos, clientes ni productos. Cuando cambia un pedido, sus productos o un retiro, el número sube.
- La pantalla recibe ese aviso y vuelve a leer con su clave, como hoy. Con avisos: 1 lectura de respaldo por minuto en calma, y nunca más de una cada 10 segundos.
- Si la base no tiene los avisos, o la conexión se corta, la pantalla sigue cada 10 segundos como hoy. Por eso la app se puede publicar antes o después que el cambio de la base.

## Riesgos

- Agrega un paso muy corto a cada guardado de pedidos. Si ese paso falla, el pedido se guarda igual. Las 16 filas evitan que dos personas que guardan a la vez se esperen; dos conexiones pueden coincidir en la misma fila y esperar a que la otra termine.
- Se aplica con la app tranquila: toca las tablas de pedidos un instante. Si están ocupadas, a los 3 segundos falla entero y no deja nada a medias.
- Cualquiera con la clave pública de la app puede ver que hubo un cambio, pero no cuál. No puede modificar los números.

## Comprobado en la base real el 28/12/2026 (solo lectura)

- Los avisos en vivo están activados, por tabla elegida y no para todas. `pasillo_avisos` ya está incluida.
- `pedidos`, `pedido_items` y `puesto_pasillo_privado.retiros` existen, y no hay otro disparador con el mismo nombre.
- La conexión de avisos responde bien desde la dirección de la app.
- Nadie puede cambiar los números desde afuera, con o sin usuario.
