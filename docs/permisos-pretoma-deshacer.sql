-- Deshace supabase/migrations/20261229150000_permisos_pretoma.sql: la pretoma vuelve a depender de la lista fija de administradores.
-- No borra pedidos ni pretomas. Para sacarle el permiso a un puesto alcanza con Administración, Puestos y permisos.
-- La app publicada sigue andando igual: sin estos permisos usa la marca «Solo lectura» de antes.
begin;
set local lock_timeout='3s';
do $deshacer$
declare c record; f text;
begin
 for c in select * from (values
  ('public.pt_accion(uuid,text,uuid,text,boolean)',
   'if not pt.puede(p_op) then raise insufficient_privilege;end if;',
   'if not pt.permiso() then raise insufficient_privilege;end if;'),
  ('public.pt_accion(uuid,text,uuid,text,boolean)',
   ' if p_op in (''descartar'',''restaurar'') then'||chr(10),
   ' if p_op in (''descartar'',''restaurar'') then'||chr(10)||$n$ if not coalesce(public.marcial_puede(case when p_op='descartar' then 'pedido.papelera' else 'pedido.restaurar' end),false) then raise insufficient_privilege; end if;$n$||chr(10)),
  ('public.pt_vaciar_papelera(uuid[])',
   $v$if not pt.puede('vaciar') then raise insufficient_privilege;end if;$v$,
   $n$if not pt.permiso() or not coalesce(public.marcial_puede('pedido.papelera'),false) then raise insufficient_privilege;end if;$n$),
  ('public.pt_bandeja()',
   $v$ permisos jsonb := marcial_roles.efectivos(auth.uid());
 solo_lectura boolean := not coalesce((permisos->>'pedido.pretoma_cargar')::boolean,false);
 ve_papelera boolean := coalesce((permisos->>'pedido.pretoma_restaurar')::boolean,false);$v$,
   ' solo_lectura boolean := not pt.permiso();'||chr(10)||' permisos jsonb := marcial_roles.efectivos(auth.uid());'),
  ('public.pt_bandeja()','where (ve_papelera or (','where (not solo_lectura or ('),
  ('marcial_roles.requisitos()',$v$ || '{
    "pedido.pretoma_cargar":["pedido.pretoma_ver"],
    "pedido.pretoma_borrar":["pedido.pretoma_ver"],
    "pedido.pretoma_restaurar":["pedido.pretoma_ver"],
    "pedido.pretoma_vaciar":["pedido.pretoma_restaurar"],
    "pedido.pretoma_ignorar":["pedido.pretoma_ver"]
  }'::jsonb$v$,'')
 ) v(funcion,antes,despues) loop
  f:=pg_get_functiondef(c.funcion::regprocedure);
  if (length(f)-length(replace(f,c.antes,'')))<>length(c.antes) then raise exception 'La función % cambió: revisar antes de deshacer',c.funcion;end if;
  execute replace(f,c.antes,c.despues);
 end loop;
end $deshacer$;
drop function pt.puede(text); -- revisado: función nueva de este cambio, sin datos
update marcial_roles.puesto set reglas=reglas-array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar'] where reglas ?| array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar']; -- revisado: saca solo los cinco permisos nuevos
update marcial_roles.asignacion set excepciones=excepciones-array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar'] where excepciones ?| array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar']; -- revisado: saca solo los cinco permisos nuevos
delete from marcial_roles.catalogo where clave in ('pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar');
update marcial_roles.control set version=version+1 where id;
commit;
