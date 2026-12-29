-- Vuelve atrás el registro del lector. BORRA las lecturas guardadas. Las funciones siguen leyendo igual sin esta tabla.
begin;
drop function if exists public.compra_lectura_aciertos(integer);
drop function if exists public.compra_lectura_previa(uuid,text);
drop function if exists public.lecturas_ia_resumen(integer);
drop table if exists public.lecturas_ia;
commit;
