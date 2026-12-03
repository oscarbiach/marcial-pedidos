begin;

alter table public.pedidos add column pago_confirmado boolean not null default false;

notify pgrst, 'reload schema';
commit;
