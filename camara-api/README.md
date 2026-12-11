# Cámaras dentro de Marcial

El botón de cámara de la cabecera abre un diálogo en la app, con selector, imagen actual y estado de señal. No abre una pestaña ni muestra el ensayo como video real. El servicio de esta PC mantiene una conexión RTSP por cámara; la app actualiza JPEG hasta cuatro veces por segundo, sin audio. Cerrar el diálogo o cambiar de pestaña detiene las consultas y borra la imagen visible.

## Servicio local

Instalar las dependencias de requirements.txt. Crear fuera del repositorio un JSON privado con esta estructura:

    {"camaras":[{"id":"entrada","nombre":"Entrada","rtsp":"rtsp://DIRECCION_DE_LA_CAMARA:PUERTO/RUTA"}]}

Iniciar con:

    python servidor.py --config RUTA_AL_JSON_PRIVADO

Escucha únicamente en 127.0.0.1:19426. La app usa esa dirección por defecto al abrir el botón; el navegador puede solicitar permiso para conectarse a la red local. El acceso desde páginas web está limitado al origen https://oscarbiach.github.io. No usa una clave adicional en loopback: los programas y usuarios locales de la PC son de confianza. No incorpora direcciones RTSP ni claves privadas en los archivos publicados ni en Git.

Para agregar cámaras, agregar entradas con id único al JSON y reiniciar el servicio. /api/camaras entrega solo id y nombre. Las rutas /api/camaras/ID/estado, /foto.jpg y /vivo.mjpeg conservan el control de frescura y responden 503 si no hay imagen reciente.

## Otros dispositivos

El iPad usa `https://marcial-camaras.local:19427/`, dentro del mismo Wi-Fi. `preparar_red.py --carpeta CARPETA_PRIVADA --ip IP_DE_LA_PC` crea una CA privada, certificado HTTPS y perfil de instalación Apple; las claves deben tener acceso limitado al usuario que ejecuta el servicio. El usuario instala el perfil y habilita su confianza en el iPad. `clave.local.txt` contiene la clave del visor (usuario marcial). Con «Recordar en este dispositivo», la app guarda la clave del visor en localStorage junto al origen HTTPS validado, únicamente después de una conexión correcta. Puede usarse tras cerrar o recargar la app; desmarcar la opción la elimina y conserva esa preferencia. Al cambiar de servidor se borra la clave del formulario para no enviarla a otro origen. Nunca se incluye en la URL ni en archivos publicados.

`red_local.py --carpeta CARPETA_PRIVADA` comparte las conexiones RTSP entre el acceso PC (loopback 19426) y HTTPS 19427. Publica el nombre local por mDNS. HTTP 19428 entrega solamente instrucciones y el certificado público, nunca video ni claves. CORS permite el origen de Marcial; HTTPS requiere autenticación incluso sin Origin. No configurar reenvío público de puertos. El modo anterior `servidor.py --host IP_PRIVADA --cert CERT --key KEY` sigue disponible.

En Windows, copiar `iniciar.ps1` y los archivos Python al directorio privado, crear allí `.venv`, instalar requirements y ejecutar el iniciador como tarea oculta del usuario al iniciar sesión, con recuperación periódica y `MultipleInstances=IgnoreNew`. El iniciador reinicia el servicio si termina, las cámaras reintentan tras pérdida de señal y la app vuelve a consultar sin mostrar imágenes viejas. Permitir en firewall exclusivamente TCP 19427/19428 y mDNS UDP 5353 desde LocalSubnet por la interfaz del depósito. No necesita privilegios administrativos para ejecutar el servicio. Requiere la PC encendida, sesión iniciada y red disponible. El certificado de servidor se renueva bajo la misma CA cuando faltan 30 días; no hace falta reinstalar el perfil durante la vida útil de la CA (10 años).

## Posición al abrir

Solo las cámaras que incluyan `posicion: {url: ENDPOINT_PTZ, perfil: PROFILE_TOKEN, token: PRESET_TOKEN}` en el JSON privado vuelven a un preset existente. Guardarlo con ONVIF SetPreset tras orientar la cámara; no guardar de nuevo en cada apertura. La app envía `POST /api/camaras/ID/abrir` únicamente al abrir/elegir cámara o conectar explícitamente. Consultas de imagen, estado, reconexión o regreso de pestaña no mueven la cámara. Peticiones simultáneas se agrupan durante 5 segundos. Un fallo del movimiento muestra aviso y permite seguir viendo video.

El modo --demo se conserva para pruebas del servicio, pero el visor integrado lo rechaza expresamente.

## Imagen y controles manuales

El visor decodifica cada fotograma nuevo fuera del elemento visible y lo intercambia cuando está listo. Así conserva la imagen durante la decodificación y evita el parpadeo de Safari. Al perder señal o cerrar el visor se revocan todas las imágenes pendientes.

Las cámaras con `ptz: {url: ENDPOINT_PTZ, perfil: PROFILE_TOKEN}` muestran cuatro flechas. `POST /api/camaras/ID/mover/DIRECCION` admite solamente arriba, abajo, izquierda y derecha; ejecuta un pulso corto y siempre envía Stop, además del límite de un segundo en la cámara. No encola movimientos de usuarios simultáneos. Un fallo del control no interrumpe el video. El seguimiento automático de V380 es independiente de estas órdenes y puede volver a mover la cámara; esta integración no afirma desactivarlo.

## Verificar

    python -m unittest discover -s camara-api -p test_servidor.py -v

Las pruebas de interfaz usan cámaras simuladas sin acceder a cámaras, pedidos o clientes reales. Las pruebas manuales del video físico se ejecutan aparte; sus imágenes y configuración no se publican.
