# Clientes: a quién contestar, a quién escribirle y quién es cada persona

Una sola pantalla. Junta el seguimiento por pedidos y los chats de WhatsApp. No contesta, no manda nada y no muestra conversaciones: se escribe en WhatsApp y Enter se toca a mano. Cada usuario ve los mismos clientes que antes, según el vendedor.

- **Hoy:** cuatro columnas. Contestar (quien espera respuesta, reclamos y pedidos escritos), Les toca pedir, Buscar la segunda compra y Recuperar (10 por día; los demás esperan su turno, no se amontonan). Arriba, cuántos se gestionaron hoy y, aparte, cuántos pidieron: escribirle a alguien o pasarlo de día no es una venta. La campanita dice el mismo número que Contestar y cuántos de esos se demoraron.
- **Personas:** cada una en un solo grupo, con su cantidad y los filtros. Todavía no compraron: Nueva, En charla, No respondió más. Nos compran: Compró una vez, Habitual, Habitual atrasado, Volvió. Dejaron de comprar: Dejó de comprar, Se nos pasó.
- **Semana:** de lunes a sábado, los seis días a la vista, con las mismas tres acciones y colores que Hoy (Les toca pedir, Segunda compra, Recuperar) y un solo dato por tarjeta. Lo que hoy dice Semana es lo que dice Hoy, pero solo de clientes: quien nunca compró y Contestar están en Hoy. En PC se arrastra una tarjeta a otro día; en el celular se ve un día por vez y se cambia con «Mover a…». Un domingo abre en la semana que empieza. Los que hoy ya pidieron o ya se gestionaron quedan cerrados, con su cantidad. «Más adelante» se abre con quién, qué día y por qué: son los que no tocan en ninguna de las dos semanas.
- **Por mes:** consultas nuevas, compraron, cuánto tardamos en contestar y recuperados, contra el mes anterior.
- **Ordenar:** solo los dudosos: de qué cliente es un número, si es proveedor o cliente, si dejó o cerró y cuándo vuelve quien está en pausa.
- **Proveedores y otros:** proveedores, quienes nos quieren vender, transporte, equipo, personales y quienes no quieren mensajes. Nunca aparecen en Hoy.
- **La ficha** es la misma en todos lados. Siempre a la vista: último contacto (cuándo y quién) y próximo contacto, con «Cambiar». De quien no compró se ve qué consultó; el resto está cerrado en «Datos del cliente». «Más datos», cerrado al pie, tiene vendedor, etiquetas, dirección y direcciones de entrega, cuándo suele pedir, último despacho, qué ofrecerle y los avisos de productos ya resueltos. Es la única ficha: la anterior (`#scModal`) se sacó.
- **Desde la ficha** también se dice por qué dejó un producto («¿Por qué?») y se lo saca de seguimiento. «Ver todo» suma a su historia qué llevó en cada pedido, cuándo salió, las reposiciones y quién anotó cada contacto. Las etiquetas se crean en Personas, «Etiquetas»; si no hay ninguna, no se muestran.

Por mes, Ordenar, Proveedores y Contestar necesitan el permiso de WhatsApp en Clientes (`menu.mensajes`). Sin él queda el seguimiento por pedidos.

## Las reglas de los grupos

Están en `clientes-grupos.js`, que solo hace cuentas (se prueba con `pruebas/clientes-grupos.cjs` de marcial-prueba-codigo):

- Dejar de comprar es pasar 45 días sin pedir o 3 veces su ritmo, lo que sea más. Antes sigue siendo habitual, aunque esté atrasado. Si nadie le había escrito es «Se nos pasó»; al escribirle pasa a «Dejó de comprar».
- Se insiste cada 9 días, sin tope. A un habitual al que se le escribió y nadie anotó qué contestó, a los 3 días. «Vuelve tal día» lo pausa sin cambiarlo de grupo.
- Al anotar qué contestó se propone un día, se muestra y se cambia ahí mismo. «No contestó»: mañana si es habitual (sigue atrasado, no se pausa) y 9 días para recuperar a alguien. «Tiene stock»: lo que tarda en volver a pedir, entre 2 y 15 días. «Compra en otro lado»: 30 días. En la base, «No contestó» con día se guarda como `otro` con esa nota, porque `seg_contacto_registrar` con `no_contesto` no guarda fecha.
- «No hace falta contestarle» y «Ya está resuelto» quedan en su historia, con quién y cuándo. Desde ahí se vuelve a dejar pendiente, también días después, mientras no se le haya contestado.
- Varios números unidos a un cliente son una sola persona, con un solo seguimiento. «No es de este cliente» separa un número y queda para ordenar.
- Un pedido cancelado no cuenta: el grupo, los días y si se recuperó se calculan de nuevo. En su historia queda «Pedido cancelado». Límite: si era el único pedido de alguien que nunca escribió por WhatsApp, deja de aparecer acá y sigue en la lista de clientes de Administración.
- Con una sola compra, a los 7 días aparece en Buscar la segunda compra. «Volvió» dura 30 días.
- Quien no es cliente y espera hace más de 15 días pasa a Recuperar. Un cliente queda en Contestar hasta que se le conteste o se marque.
- Un cliente de otra persona aparece en Contestar solo mientras espera respuesta: que no quede nadie sin contestar.

## Archivos

`clientes.js` (pantalla y guardado), `clientes-grupos.js` (reglas), `clientes-filtros.js`, `clientes-ficha.js`, `clientes-semana.js`, `clientes-ordenar.js`, `clientes-mes.js`, `clientes.css` y `mensajes-pedido.js` (qué productos pide). `seguimiento-clientes-ui.js` sigue trayendo los pedidos, guardando los contactos, moviendo de día (el arrastre) y dibujando el detalle.

## Los chats: cómo funciona

- `migración 20261231100000_mensajes.sql`: todo en el esquema privado `crm`. La app lee y escribe solo por funciones `crm_…`; a las tablas no llega nadie.
- **Entrada:** `functions/_shared/crm/entrada.mjs`, `guardarMensajes(db,eventos)`. Recibe los mensajes ya normalizados, saca grupos, reacciones y archivos, y llama a `crm_recibir`. Si falla, no frena comprobantes ni pedidos. Repetir un envío no duplica.
- **Lectura:** `functions/crm-leer` y `_shared/crm/lectura.mjs`. Toma los chats con un minuto de silencio, los lee el modelo económico de `_shared/lector/ia.mjs` (OpenAI o Claude, el mismo secreto `LECTOR_IA`) y guarda qué es, qué necesita y si es un reclamo o un pedido. Los mensajes viajan como datos, sin el teléfono.
- **Lo que decide la base, no la IA:** al contestar, Nueva pasa a En charla. Primer pedido y Volvió a comprar salen de los pedidos cargados al cliente vinculado, sin contar cancelados ni reposiciones: si se cancela, vuelve atrás. Quien ya compraba antes de escribir no es un cliente nuevo. Lo que corrige una persona queda. Un cliente vinculado nunca se aparta solo.
- **Se cierran solos:** un reclamo, al cargar la reposición; un pedido, al cargar el pedido. Lo hacen dos disparadores sobre `pedidos` (`crm_pedido_nuevo` y `crm_pedido_cambia`): si algo ahí falla, el pedido se guarda igual.
- **El responsable** es el asignado en la ficha del cliente (`clientes.vendedor`). Lo cambia quien puede editar clientes.
- **Qué productos pide** lo resuelve `mensajes-pedido.js` en el equipo, sin IA: usa lo que ese cliente suele llevar y deja sin elegir lo dudoso. Cargar pedido y Cargar reposición abren el formulario de siempre, ya completo; nada se guarda hasta tocar su botón.
- **No se lee** (no gasta): «gracias», fotos sueltas, proveedores conocidos, chats personales ya reconocidos y lo que contestamos, salvo que pueda mover la consulta. Tope: 800 lecturas por día (`crm.config.tope`). Sin crédito, espera 30 minutos y sigue sola.
- **Privacidad:** tarjetas, CBU, alias y claves se tapan antes de guardar. A la app llega solo lo último que escribió cada uno, no la conversación. De un chat personal no queda ni el resumen. «No guardar más» (administrador) borra el chat y no vuelve a guardarlo. A los 90 días se borran los mensajes: lo hace la primera lectura de cada día. De quien escribió para comprar queda una ficha chica (número, nombre, fechas de sus charlas, qué pidió en una línea y los datos para filtrar); proveedores, personales y quien solo saludó se borran enteros.

## Datos para filtrar y reglas que se pueden cambiar

- **Cómo llegó** no usa IA. Si el mensaje trae el dato que Meta agrega a quien tocó un anuncio (`referral`), es Publicidad; si no, sale de lo primero que escribió: «Quiero más información» es la frase armada de los anuncios, «desde la página» o «el catálogo», Página, y si nombra Instagram o Facebook, eso. Cuenta solo su primera charla. **Sin comprobar:** que Kapso entregue `referral`, y que esa frase venga siempre de un anuncio.
- Rubro, zona, categorías, productos, volumen, cada cuánto compra y si pidió precio los saca la misma lectura que ya existía. Solo acepta valores de las listas, y si no se dijo queda «Sin dato»: no adivina. Se corrigen en la ficha, en «Datos del cliente»; lo corregido a mano no lo pisa otra lectura. Si no dijo su ciudad, la característica del número da una pista: se muestra como «Número de Rafaela» y sigue contando como «Sin dato».
- Todo está en `crm.config`, sin tocar la pantalla. `listas`: rubros, zonas, categorías, volúmenes, frecuencias y cómo llegó. `recuperar`: `por_dia` (10), `entre` (9 días entre un mensaje y otro), `espera` (15 días hasta pasar a Recuperar), `esperas` (días extra según por qué no compró), `tope` (30 mensajes por día, para que WhatsApp no bloquee el número), `compra` (30 días para contarlo como recuperado), `particulares` y `fuera_de_zona` (entran, con la ciudad a la vista).
- **Filtros:** «Le interesa» son los rubros; el producto se escribe y se elige. Los nombres que quieren decir lo mismo van juntos (`TIPO` en `clientes-filtros.js`): Muzzarella, muza y «Mozzarella barra 4 kg» son Mozzarella.
- **Recuperado:** se le escribió a alguien que había dejado de comprar o que nunca compró, y se le cargó un pedido dentro de los 30 días. En plata no se puede medir: los pedidos no guardan el importe.
- El tiempo de respuesta cuenta solo el horario de atención y es el de la mitad de los casos. Los minutos se guardan al contestar (`crm.esperas`), así no hay que rehacer la cuenta con los mensajes.

## Consultas a la base

- **Suma, al entrar a la app:** un renglón (`crm_pulso`), para la campanita. Después, el aviso en vivo ya trae los totales.
- **Suma, al abrir Clientes por primera vez:** una lectura de los chats (`crm_leer`). Después, solo los que cambiaron y solo con la pantalla abierta.
- Cambiar de pestaña, filtrar, buscar o abrir una ficha: ninguna. Por mes: una al abrirlo o cambiar de mes. «Ver todo» en la ficha: una, sus contactos. «Más datos»: ninguna, sale de lo ya cargado.
- Lo que otro anota o cambia de día llega solo, dentro del aviso en vivo que ya existía (`crm_pulso.agenda`): no suma consultas. Va el identificador del cliente, no su nombre.
- Cada botón que guarda: un guardado, sin volver a leer. Anotar qué contestó un cliente vuelve a leer el seguimiento, como ya hacía la app. Cambiar el día, volver a dejar pendiente o separar un número: un guardado. Crear un cliente, pausar o retomar vuelve a leer el seguimiento, como ya hacía la app.
- Los precios salen de la planilla publicada, no de Supabase, como mucho una vez por minuto y solo al pedirlos.
- En la app nada se repite por reloj.
- En el servidor: un guardado por mensaje que entra; al cargar o cambiar un pedido, una búsqueda corta de si ese cliente tiene un chat; y dentro del repaso de cada cinco minutos que ya existe, una consulta más para ver si hay algo que leer.

## Costo de la IA (estimado, sin medir con mensajes reales)

Unas 5.700 lecturas por mes, las mismas que antes de sumar los datos para filtrar. Cada una lleva más instrucciones y devuelve más datos: unos 2.100 tokens de entrada y 200 de salida, a 0,10 y 0,50 dólares por millón: cerca de 1,8 dólares por mes, contra 1,2 de antes; con margen, entre 1 y 6. Los grupos y las cuentas no usan IA. El gasto real queda en `wa_bus_usage`, módulo `crm`.

## Para publicar en la app real (cada paso con aprobación de Oscar)

1. Después de vincular los clientes. Correr la migración: queda apagada, no guarda nada. Necesita Feteo; no depende de Alertas, Ventas y retiros ni Compras.
2. Publicar `crm-leer` (sin verificar sesión: entra solo con la clave interna, como las demás) y sumar en `wa-central` una llamada a `crm-leer` en su repaso de cada cinco minutos.
3. En la función que recibe los avisos de Kapso, llamar a `guardarMensajes(db,eventos)` después de lo que ya hace. **El código publicado de esa función y de `wa-central` está solo en Supabase, no en este repositorio: bajarlo y partir de ahí.** No publicar `kapso-webhook` de acá encima.
4. Publicar la pantalla.
5. Medir la lectura con unos 40 chats inventados y la clave real, comparando con lo escrito en `motor/chats.cjs` de marcial-prueba-codigo.
6. Prender: `update public.wa_bus_modules set enabled=true,since_at=now() where module='crm'`. Guarda desde ese momento, no trae chats viejos.

Apagar sin borrar: `update public.wa_bus_modules set enabled=false where module='crm'`.

**La extensión «Seguimiento con un clic»** pone sus botones en la lista vieja (`.sv-task`, `.sv-kpis`), que ya no existe: hay que adaptarla antes de publicar la pantalla.

Volver atrás del todo: `docs/mensajes-deshacer.sql`, que borra los chats guardados y conserva los clientes ya vinculados.
