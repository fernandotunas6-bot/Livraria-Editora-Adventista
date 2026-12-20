-- As entregas por colportor: o lembrete antes do prazo e o aviso que abre a entrega certa (pedido do dono a 1/12:
-- «refinar os módulos colportores e o app android para entrega, afinar o GPS, notificações de entregas, receber e
-- aceitar»).
--
-- 1. **O lembrete:** uma oferta sem resposta a 30 minutos (ou menos) do prazo recebe um segundo aviso, uma vez só
--    («Faltam 25 min para aceitar»). Antes, quem não viu o primeiro aviso perdia a entrega sem saber.
--    `colporteur_deliveries.reminded_at`; o agendador `entregas-colportores` (de 5 em 5 minutos) manda-o. Uma oferta
--    feita já com menos de 45 minutos de prazo (perto do fecho do horário) não recebe lembrete: seria um segundo aviso
--    em cima do primeiro.
-- 2. **O aviso abre a entrega:** a ligação de cada aviso ao colportor leva a encomenda
--    (`/colportor?tab=entregas&encomenda=<id>`). No site e na app, a área do colportor abre nessa entrega.
--
-- O resto do agendador fica igual ao de 20261108220000.
--
-- Reverter: repor private.colporteur_deliveries_tick e private.notify_colporteur de 20261108220000 e de
-- 20261108100000, e drop column reminded_at.

alter table public.colporteur_deliveries add column if not exists reminded_at timestamptz;
comment on column public.colporteur_deliveries.reminded_at is
  'Quando se mandou o lembrete de que a oferta está quase a acabar (uma vez só; 20261201130000).';

create or replace function private.notify_colporteur(p_colporteur uuid, p_title text, p_body text, p_order_id text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile uuid := (select profile_id from public.colporteurs where id = p_colporteur);
begin
  if v_profile is null then return; end if;
  insert into public.customer_notifications (customer_id, kind, title, body, href, order_id)
  values (v_profile, 'colportagem', left(p_title, 120), left(coalesce(nullif(btrim(p_body), ''), '—'), 500),
          '/colportor?tab=entregas' || case when p_order_id ~ '^[A-Za-z0-9_-]{1,80}$' then '&encomenda=' || p_order_id else '' end,
          p_order_id);
end;
$$;
revoke all on function private.notify_colporteur(uuid, text, text, text) from public, anon, authenticated;

create or replace function private.colporteur_deliveries_tick()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_n integer := 0;
  v_min integer;
begin
  for r in
    select id, order_id, colporteur_id from public.colporteur_deliveries
    where status = 'offered' and expires_at < now()
    order by expires_at limit 50
    for update skip locked
  loop
    -- Uma encomenda com problema não pára as outras: fica como estava, para a volta seguinte.
    begin
      update public.colporteur_deliveries set status = 'expired', closed_at = now() where id = r.id;
      perform private.offer_next_delivery(r.order_id);
      v_n := v_n + 1;
    exception when others then
      raise warning 'Entrega %: a oferta seguinte ficou por fazer: %', r.id, sqlerrm;
    end;
  end loop;
  -- O lembrete: uma vez, a 30 minutos (ou menos) do prazo, a quem ainda não respondeu (20261201130000).
  for r in
    select d.id, d.order_id, d.colporteur_id, d.expires_at, coalesce(nullif(o.order_number, ''), o.id) as ref
      from public.colporteur_deliveries d
      join public.orders o on o.id = d.order_id
     where d.status = 'offered' and d.reminded_at is null
       and d.expires_at > now() and d.expires_at <= now() + interval '30 minutes'
       and d.expires_at - d.offered_at >= interval '45 minutes'
     order by d.expires_at limit 50
     for update of d skip locked
  loop
    begin
      v_min := greatest(1, ceil(extract(epoch from (r.expires_at - now())) / 60)::integer);
      update public.colporteur_deliveries set reminded_at = now() where id = r.id;
      perform private.notify_colporteur(r.colporteur_id, 'Faltam ' || v_min || ' min para aceitar — ' || r.ref,
        'A entrega ainda espera pela sua resposta. Aceite ou recuse até '
          || to_char(r.expires_at at time zone 'Africa/Luanda', 'HH24:MI') || '; depois passa a outro colportor.',
        r.order_id);
    exception when others then
      raise warning 'Entrega %: o lembrete ficou por mandar: %', r.id, sqlerrm;
    end;
  end loop;
  -- Pagas enquanto as entregas por colportor estavam desligadas, ou antes desta migração.
  for r in
    select o.id from public.orders o
    where o.payment_status = 'paid' and o.delivery_route = '' and o.delivery_colporteur_id is null
      and coalesce(o.shipping_method, '') in ('delivery', 'express') and coalesce(o.status, '') <> 'cancelled'
      and coalesce(o.delivery_status, '') in ('', 'received', 'confirmed') and o.paid_at > now() - interval '7 days'
      and not exists (select 1 from public.colporteur_deliveries d where d.order_id = o.id and d.status in ('offered', 'accepted'))
    limit 20
  loop
    begin
      if private.offer_next_delivery(r.id) in ('offered', 'loja') then v_n := v_n + 1; end if;
    exception when others then
      raise warning 'Oferta da encomenda % ficou por fazer: %', r.id, sqlerrm;
    end;
  end loop;
  return v_n;
end;
$$;
