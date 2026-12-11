# Cámaras dentro de Marcial

El botón de cámara de la cabecera abre un diálogo en la app, con selector, imagen actual y estado de señal. No abre una pestaña ni muestra el ensayo como video real. El servicio de esta PC mantiene una conexión RTSP por cámara; la app actualiza JPEG hasta cuatro veces por segundo, sin audio. Cerrar el diálogo o cambiar de pestaña detiene las consultas y borra la imagen visible.

## Servicio local

Instalar las dependencias de requirements.txt. Crear fuera del repositorio un JSON privado con esta estructura:

    {"camaras":[{"id":"entrada","nombre":"Entrada","rtsp":"rtsp://DIRECCION_DE_LA_CAMARA:PUERTO/RUTA"}]}

Iniciar con:

    python servidor.py --config RUTA_AL_JSON_PRIVADO

Escucha únicamente en 127.0.0.1:19426. La app usa esa dirección por defecto al abrir el botón; el navegador puede solicitar permiso para conectarse a la red local. El acceso desde páginas web está limitado al origen https://oscarbiach.github.io. No usa una clave adicional en loopback: los programas y usuarios locales de la PC son de confianza. No guarda RTSP ni claves en la aplicación ni en Git.

Para agregar cámaras, agregar entradas con id único al JSON y reiniciar el servicio. /api/camaras entrega solo id y nombre. Las rutas /api/camaras/ID/estado, /foto.jpg y /vivo.mjpeg conservan el control de frescura y responden 503 si no hay imagen reciente.

## Otros dispositivos

El iPad necesita una dirección HTTPS del servicio accesible en su red, con certificado confiable y una clave de conexión. El modo --host IP_PRIVADA exige --cert y --key y solicita MARCIAL_VISOR_PASSWORD o la clave por entrada oculta. El usuario de la API es marcial. La app solicita esa clave en el diálogo, la mantiene solo en memoria mientras está abierto y la envía en Authorization; nunca en la URL ni en almacenamiento. CORS permite solo el origen de Marcial y GET, incluso para solicitudes previas a la autenticación. No configurar reenvío público de puertos.

El modo --demo se conserva para pruebas del servicio, pero el visor integrado lo rechaza expresamente.

## Verificar

    python -m unittest discover -s camara-api -p test_servidor.py -v

Las pruebas de interfaz usan cámaras simuladas sin acceder a cámaras, pedidos o clientes reales. Las pruebas manuales del video físico se ejecutan aparte; sus imágenes y configuración no se publican.
