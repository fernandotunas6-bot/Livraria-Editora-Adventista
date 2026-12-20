-- O ponto da entrega marcado pelo cliente chega logo ao ecrã de quem entrega (2/12, pedido do dono: «refinar as
-- entregas e o GPS»).
--
-- Quando o cliente não marcou o ponto no mapa, o colportor pode agora pedir-lho pelo WhatsApp (a ligação para «Seguir
-- encomenda», onde o marca; SemPontoNoMapa.jsx). Quando o cliente o marca ou afina (`order_set_destination`), o colportor
-- que tem a entrega já recebia o aviso «O cliente afinou o ponto de entrega», mas o ecrã das entregas dele só o mostrava
-- na volta seguinte (de minuto a minuto, ou de 5 em 5 com o tempo real). Agora o ponto novo manda o sinal «entregas» à
-- conta dele (o mesmo das ofertas e dos passos), e a área do colportor volta a ler a entrega e o mapa logo.
--
-- O sinal não leva dados (como os outros, 20261108170000). Sem o serviço de tempo real perde-se, e a escrita segue.
--
-- Reverter: drop trigger orders_ponto_da_entrega_signal on public.orders; drop function
-- private.orders_ponto_da_entrega_signal().

create or replace function private.orders_ponto_da_entrega_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile uuid;
begin
  select c.profile_id into v_profile
    from public.colporteur_deliveries d join public.colporteurs c on c.id = d.colporteur_id
   where d.order_id = new.id and d.status = 'accepted'
   limit 1;
  if v_profile is not null then
    perform private.realtime_signal('conta:' || v_profile::text, 'entregas');
  end if;
  return null;
end;
$$;
revoke all on function private.orders_ponto_da_entrega_signal() from public, anon, authenticated;

drop trigger if exists orders_ponto_da_entrega_signal on public.orders;
create trigger orders_ponto_da_entrega_signal
  after update of delivery_gps_lat, delivery_gps_lng on public.orders
  for each row
  when (old.delivery_gps_lat is distinct from new.delivery_gps_lat or old.delivery_gps_lng is distinct from new.delivery_gps_lng)
  execute function private.orders_ponto_da_entrega_signal();
