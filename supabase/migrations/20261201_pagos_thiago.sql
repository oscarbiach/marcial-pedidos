-- Joaquín y Thiago comparten todas las funciones de Pagos.
begin;
update public.proveedores_pagos_acceso
set puede_cargar=true, puede_transferir=true
where nombre in ('Joaquin','Thiago');
commit;
