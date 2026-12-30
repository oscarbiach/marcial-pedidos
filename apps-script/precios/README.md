# Editor de precios

La vista Costos y márgenes lee la pestaña 1 y muestra en cada fila costo sin IVA (H), alícuota, costo con IVA (I), margen, precio sin IVA, precio con IVA (J) y último cambio. Los importes están en pesos. La app revisa la lista abierta cada 60 a 90 segundos si no hay borradores.

- Costo: se guarda en I, o en H cuando I calcula el IVA sobre H. J no se toca, así que el margen queda igual.
- Margen: es la ganancia sobre el costo con IVA (`recargo`), igual que en Dubix. Se guarda en J como `=I#+I#*r%`. La planilla puede seguir usando `=I#/0.8`: se lee como 25 %. El campo `margen` (sobre la venta) se conserva para versiones anteriores de la app; no se acepta junto con `recargo`.
- Precio: al escribirlo, la app calcula el recargo que da ese importe. No se guarda un precio suelto.
- IVA: solo 10,5 % o 21 %. Cambiarlo conserva costo y precio con IVA y mueve los importes sin IVA.
- Último cambio: sale de Historial precios app, en la misma lectura de la lista. Los cambios hechos a mano en Sheets no tienen fecha por producto.

Solo se reemplazan fórmulas reconocidas de la propia fila y solo si cambia ese dato. Las fórmulas especiales de costo, IVA o precio quedan bloqueadas y se editan en Sheets. Un precio escrito a mano en J, si no es menor que el costo, se puede editar: al guardar un margen o un precio pasa a ser una fórmula.

La vista Publicación escribe en G, H, I y K de la hoja Lista del archivo original. Los códigos Dubix y las presentaciones determinan la fila en cada guardado. Los productos sin código o con coincidencias idénticas repetidas requieren revisión en Sheets. Las celdas con fórmula se muestran y conservan su cálculo.

La lista abre bloqueada. El lápiz de cada producto habilita solo su renglón, que se vuelve a cerrar al guardar, descartar, buscar, cambiar de página o actualizar; con cambios sin guardar sigue abierto. Se pueden editar varias filas y guardarlas con un solo botón. Presenta 50 filas por página y conserva los borradores al filtrar, paginar y reabrir el panel con el mismo usuario. La carga se reutiliza hasta un minuto; Actualizar vuelve a leer Sheets. Cada fila conserva su versión y operación. El guardado valida todos los borradores primero, escribe secuencialmente y se detiene ante un error; las filas confirmadas se retiran del pendiente y los reintentos conservan la operación cuya respuesta se perdió. Los borradores quedan en memoria y no sobreviven a recargar la página.

El servicio verifica la sesión de Supabase y los permisos de precios de `marcial_mi_puesto` en cada solicitud. El código público de la app contiene únicamente la URL del servicio. La propiedad de Apps Script `SUPABASE_ANON_KEY` corresponde al mismo proyecto de la app.

Proyecto de Apps Script `1NtKGfw4oOhuPMh5VtAmF_nBc7KeC2khgjc_BbEUyXWaFo5W3RV90UjNt`.

La implementación web ejecuta como su propietario. Requiere los permisos del manifiesto y el servicio avanzado Sheets. La hoja Historial precios app tiene las columnas Operación, Fecha, Usuario, Autor, Código Dubix, Producto, Rubro, Antes, Después, Comprobación y Campos.

Cada solicitud conserva su identificador durante los reintentos. El bloqueo serializa los guardados de la app. Se comprueba la versión del producto antes de escribir y se graban el cambio y el historial en una sola llamada de Sheets. Una edición manual de Sheets no participa del bloqueo de Apps Script. Conviene evitar editar la misma celda simultáneamente desde ambos lugares.

La comprobación de publicación consulta el espejo Precios Públicos. El PDF y las tarjetas web mantienen sus actualizaciones programadas. El aviso de la app confirma el espejo y distingue un cambio posterior en la fuente.

Las pruebas del servicio se ejecutan con `npm run test:precios`. La prueba de interfaz está en `tests/precios-editor.spec.cjs`. Para probar escritura real, usar una copia privada con su propio historial y comprobar reintentos, cambios de posición y restauración antes de cambiar el archivo configurado en producción.

Aumento masivo usa la acción guardar y el permiso precios.editar. La selección incluye las versiones de todas las filas elegidas, incluso si se cambió de filtro. La búsqueda combina rubro, nombre y código porque la hoja no identifica al proveedor en una columna propia. Se excluyen costos protegidos o en cero. El servicio verifica la selección completa, aumenta el costo de entrada en H o I redondeando a centavos y envía un único batchUpdate con el historial. J conserva su fórmula. Una respuesta incierta se reintenta con la misma operación.

El historial agrupado conserva cada aumento completo, aunque exceda 50 filas. Al primer guardado se prepara Historial precios app si falta. Las operaciones nuevas incluyen cantidad y comprobación por fila. Deshacer exige edición e historial, verifica identidad, integridad, costo, margen y base de IVA de todas las filas antes de reponer los costos exactos y registrar la restauración en un batchUpdate. No se admite reconstruir aumentos sin respaldo íntegro. Una edición manual en Sheets durante el instante de escritura no participa en el bloqueo de la app.
En Publicación, tocar un importe vinculado abre el editor de los seis importes de Hoja 1. La búsqueda, página y posición se mantienen.
