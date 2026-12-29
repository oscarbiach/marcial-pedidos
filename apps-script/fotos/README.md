# Copia de las fotos en Google Drive

Cada noche, entre la 1 y las 2, copia las fotos nuevas de la app a la carpeta privada `Fotos de Marcial` del Drive de la cuenta donde está el script. Solo agrega: si una foto se borra en la app, la copia queda.

- Carpetas: `Pedidos`, `Comprobantes`, `Reparto`, `Feteo` y `Otras`, y adentro una por mes (`2026-12 Diciembre`).
- Nombre: `28-12-2026 14.35 hs - Kiosco Inventado - Jamón cocido 4,350 kg.jpg`. Los datos son los que tenía la app al momento de copiar.
- Tamaño: el lado más corto queda en 750 puntos (pedidos y Feteo) o 900 (papeles y comprobantes), con calidad 50. La foto de la app no se toca. Los PDF, PNG y las fotos que no se pueden achicar se guardan como están.
- En la descripción de cada archivo queda la ruta original, por si hay que volver a ponerlo en la app.
- No copia las fotos sueltas de los chats de WhatsApp, ni audios, videos o stickers. Los comprobantes que llegan por WhatsApp sí, porque la app los guarda en Comprobantes. Se cambia en `AFUERA`, en `Copia.gs`.

## Partes

- `supabase/migrations/20261229090000_copia_fotos.sql`: función de solo lectura que lista las fotos nuevas y de quién son. Solo la usa el servidor.
- `supabase/functions/copia-fotos`: revisa la clave y entrega la lista con enlaces que vencen a los 15 minutos. `verify_jwt` en falso.
- `Copia.gs`, `Imagen.gs`, `Decodificador.gs` y `appsscript.json`: el script. Con el permiso `drive.file` solo ve los archivos que él mismo creó.

## Consultas

Una noche sin fotos nuevas: una consulta. Con fotos: una lista y hasta seis pedidos de enlaces cada 40 fotos, más una bajada por foto. No corre de día ni desde los celulares.

## Instalación

1. Crear el proyecto en script.google.com con la cuenta del Drive, pegar los tres `.gs` y el manifiesto.
2. Aplicar la migración.
3. Correr `instalar` y aceptar el permiso. Muestra la huella de la clave; la clave no sale de Google.
4. Publicar `copia-fotos` con esa huella en lugar de `__SHA256_CLAVE__` (la huella no se guarda en el repositorio).
5. Correr `probar`: copia tres fotos para mirar cómo quedan.
6. Correr `prender`. La primera copia completa sale sola esa noche, en hasta diez vueltas de cuatro minutos.

Si algo falla, reintenta a los diez minutos y Google avisa por correo al dueño de la cuenta. Una foto que falla tres noches se anota en la propiedad `SALTEADAS` y se sigue con las demás.

## Volver atrás

Borrar los activadores del script y la función `copia-fotos`, y correr `drop function if exists public.copia_fotos_lista(timestamptz,uuid,integer);`. Lo copiado queda en Drive.

## Pruebas

`node tests/copia-fotos.cjs`, con base, almacenamiento y Drive simulados.
