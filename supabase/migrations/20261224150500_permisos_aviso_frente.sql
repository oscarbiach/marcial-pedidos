-- Se retiró el visor de cámaras. Los permisos guardados se conservan y ahora solo rigen el aviso de FRENTE.
begin;
update marcial_roles.catalogo set titulo='Recibir avisos de FRENTE' where clave='menu.camara';
update marcial_roles.catalogo set titulo='Configurar la conexión de los avisos' where clave='camara.configurar';
commit;
