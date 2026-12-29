# Tareas

Lo que cada persona tiene para hacer, en tarjetas grandes con un botón «Listo».

- De una vez: para hoy, mañana u otro día. Si no se hace, queda en rojo hasta que se haga.
- Fijas: vuelven solas todos los días o los días elegidos. No se amontonan: se ve una sola, la última que tocaba, hasta una semana.
- Siempre, del puesto: a la vista, sin «Listo». Va con el puesto: si cambia la persona, la recibe quien entra.

## Archivos
- `tareas.js`, `tareas.css`: la pantalla y su renglón en la campanita. Usan las piezas de `operacion.js`.
- `supabase/migrations/20261230100000_tareas.sql`: la base. `docs/tareas-deshacer.sql`: la deshace.

## Permisos
`menu.tareas` (ver las propias, terminarlas y anotarse otras) y `tareas.dar` (cargarle al equipo y ver qué hizo cada uno).
Arrancan apagados para todos, administradores incluidos. Se prenden por persona en Administración, Puestos y permisos, Usuarios. El código no nombra a nadie.
La base los controla en cada función; las tablas están cerradas. «Listo» solo lo marca la persona a la que le toca.

## Consultas
- Al entrar a la app, solo quien lo tiene prendido: `tareas_resumen`, una vez.
- Abrir Tareas: `tareas_leer`, una vez. «Días anteriores»: `tareas_anteriores`, solo al abrirlo.
- Dar, cambiar, eliminar o marcar: un guardado que ya devuelve la pantalla al día.
- Cuando otro cambia una tarea: una lectura en cada equipo conectado que lo tenga prendido, por aviso en vivo (`tareas_pulso`).
- Ninguna se repite por reloj. Al cambiar el día, el primer toque lee una vez.

## Publicar y volver atrás
1. Primero la base y después la app. Sin la base, Tareas no aparece y el resto sigue igual.
2. Para dejar de mostrarlo sin perder nada: apagarlo a cada persona.
3. `docs/tareas-deshacer.sql` borra también las tareas cargadas.

## Pruebas
`node tests/tareas-db.cjs`, sobre una base descartable con datos inventados. Las pantallas se prueban en Marcial PRUEBA.
