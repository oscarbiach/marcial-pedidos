-- El ID de transacción deja de ser obligatorio para confirmar un cobro.
-- Importe, moneda, fecha y cliente siguen siendo obligatorios. Un ID cargado sigue sin poder repetirse.
begin;
alter table public.marcial_comprobantes drop constraint marcial_comprobantes_check;
alter table public.marcial_comprobantes add constraint marcial_comprobantes_check
 check (revisar or (importe is not null and fecha is not null and moneda is not null and nullif(trim(cliente),'') is not null));
commit;
