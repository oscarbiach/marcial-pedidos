# Editor de precios

La pestaña Lista de precios de Administración escribe en G, H, I y K de la hoja Lista del archivo original. Los códigos Dubix y las presentaciones determinan la fila en cada guardado. Los productos sin código o con coincidencias idénticas repetidas requieren revisión en Sheets. Las celdas con fórmula se muestran y conservan su cálculo.

El servicio verifica la sesión de Supabase y `stock_es_admin` en cada solicitud. El código público de la app contiene únicamente la URL del servicio. La propiedad de Apps Script `SUPABASE_ANON_KEY` corresponde al mismo proyecto de la app.

Proyecto de Apps Script `1NtKGfw4oOhuPMh5VtAmF_nBc7KeC2khgjc_BbEUyXWaFo5W3RV90UjNt`.

La implementación web ejecuta como su propietario. Requiere los permisos del manifiesto y el servicio avanzado Sheets. La hoja Historial precios app tiene las columnas Operación, Fecha, Usuario, Autor, Código Dubix, Producto, Rubro, Antes, Después, Comprobación y Campos.

Cada solicitud conserva su identificador durante los reintentos. El bloqueo serializa los guardados de la app. Se comprueba la versión del producto antes de escribir y se graban el cambio y el historial en una sola llamada de Sheets. Una edición manual de Sheets no participa del bloqueo de Apps Script. Conviene evitar editar la misma celda simultáneamente desde ambos lugares.

La comprobación de publicación consulta el espejo Precios Públicos. El PDF y las tarjetas web mantienen sus actualizaciones programadas. El aviso de la app confirma el espejo y distingue un cambio posterior en la fuente.

Las pruebas del servicio se ejecutan con `npm run test:precios`. La prueba de interfaz está en `tests/precios-editor.spec.cjs`. Para probar escritura real, usar una copia privada con su propio historial y comprobar reintentos, cambios de posición y restauración antes de cambiar el archivo configurado en producción.
