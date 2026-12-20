-- A pausa nas entregas, pedida pelo colportor (pedido do dono a 1/12: «refinar os módulos dos colportores e a app
-- Android para as entregas… receber e direcionar ao colportor caso o que estiver mais próximo não estiver disponível»).
--
-- Até aqui, quem não podia fazer entregas por umas horas (uma reunião, uma viagem, doente) só tinha «Aceito fazer
-- entregas», que desliga até ele se lembrar de voltar a ligar, e a oferta que já tinha à espera ficava parada até ao
-- prazo (2 horas) antes de passar ao seguinte. Agora:
-- - **«Pausa nas entregas»** até uma hora escolhida (o fim do dia, amanhã de manhã, uns dias; no máximo 30): durante a
--   pausa não recebe ofertas (`private.delivery_candidates`), e no fim volta a recebê-las sozinho;
-- - **as ofertas que tinha à espera passam logo ao seguinte**, ao pôr a pausa e ao desligar «Aceito fazer entregas»
--   (`private.colporteur_pass_offers`). As entregas já aceites ficam com ele;
-- - a área do colportor mostra a pausa e «Retomar já» (`colporteur_my_deliveries.paused_until`), e a ficha do
--   colportor, no painel, também.
--
-- A pausa põe-se pelo servidor (a rota /colportores/entregas/pausa, com quem a pede em x-actor-id), que manda logo os
-- avisos da oferta ao colportor seguinte.
--
-- Reverter: drop das funções public.colporteur_delivery_pause e private.colporteur_pass_offers; repor
-- private.delivery_candidates e public.colporteur_my_deliveries da 20261108220000 e
-- public.colporteur_set_accepts_deliveries da 20261108100000; drop da coluna colporteurs.deliveries_paused_until.

-- 1. A coluna --------------------------------------------------------------------------------------------------------
alter table public.colporteurs add column if not exists deliveries_paused_until timestamptz;
comment on column public.colporteurs.deliveries_paused_until is
  'Pausa nas entregas pedida pelo colportor: até esta hora não recebe ofertas. Null (ou já passada): sem pausa.';

-- 2. Quem está em pausa não recebe ofertas --------------------------------------------------------------------------
create or replace function private.delivery_candidates(p_order_id text)
returns table (colporteur_id uuid, km double precision, level text, has_stock boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with o as (select * from public.orders where id = p_order_id),
  cfg as (
    select coalesce(max(delivery_near_km), 15) as near_km, coalesce(max(delivery_max_km), 50) as max_km
    from public.colporteur_settings where id = 1
  ),
  c as (
    select c.id,
      case when (coalesce(o.delivery_gps_lat, 0) <> 0 or coalesce(o.delivery_gps_lng, 0) <> 0)
                and c.latitude is not null and c.longitude is not null
           then private.km_between(o.delivery_gps_lat, o.delivery_gps_lng, c.latitude::double precision, c.longitude::double precision)
      end as km,
      coalesce(c.municipality_id, '') <> '' and c.municipality_id = o.delivery_municipality_id as same_mun,
      coalesce(c.province_id, '') <> '' and c.province_id = o.delivery_province_id as same_prov,
      private.colporteur_has_items(c.id, o.items) as has_stock,
      (select count(*) from public.colporteur_deliveries d where d.colporteur_id = c.id and d.status = 'accepted') as busy,
      (select max(d.offered_at) from public.colporteur_deliveries d where d.colporteur_id = c.id) as last_offer
    from public.colporteurs c, o
    where c.status = 'activo' and c.code is not null and c.profile_id is not null and c.accepts_deliveries
      -- em pausa (pedida por ele, até uma hora): não recebe ofertas até lá
      and (c.deliveries_paused_until is null or c.deliveries_paused_until <= now())
      and c.profile_id is distinct from o.customer_id
      and not exists (select 1 from public.colporteur_deliveries d where d.order_id = o.id and d.colporteur_id = c.id)
  )
  select c.id, c.km,
    case when c.km is not null and c.km <= cfg.near_km then 'gps'
         when c.same_mun then 'municipio'
         when c.km is not null and c.km <= cfg.max_km then 'gps'
         else 'provincia' end,
    c.has_stock
  from c, cfg, o
  where ((c.km is not null and c.km <= cfg.max_km) or c.same_mun or c.same_prov)
    -- Sem os livros, tem de haver uma loja onde os levantar. Sem lojas registadas, não há esta regra.
    and (c.has_stock
         or not exists (select 1 from public.physical_stores s where s.active)
         or private.delivery_pickup_store(c.id, o.delivery_province) is not null)
  order by case when c.km is not null and c.km <= cfg.near_km then 0
                when c.same_mun then 1
                when c.km is not null and c.km <= cfg.max_km then 2
                else 3 end,
           c.has_stock desc, c.km asc nulls last, c.busy asc, c.last_offer asc nulls first;
$$;
revoke all on function private.delivery_candidates(text) from public, anon, authenticated;

-- 3. As ofertas à espera passam ao seguinte -------------------------------------------------------------------------
-- Fecha como recusadas, com o motivo, as ofertas à espera do colportor e oferece cada encomenda ao seguinte. Devolve
-- quantas passaram. As já aceites não se tocam.
create or replace function private.colporteur_pass_offers(p_colporteur uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select d.id, d.order_id from public.colporteur_deliveries d
    where d.colporteur_id = p_colporteur and d.status = 'offered'
    order by d.offered_at
    for update
  loop
    update public.colporteur_deliveries
       set status = 'declined', responded_at = now(), closed_at = now(), reason = left(p_reason, 300)
     where id = r.id;
    perform private.offer_next_delivery(r.order_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function private.colporteur_pass_offers(uuid, text) from public, anon, authenticated;

-- 4. A pausa ---------------------------------------------------------------------------------------------------------
-- p_until no futuro (até 30 dias): em pausa até lá, e as ofertas à espera passam ao seguinte. Null ou já passada:
-- retoma já. Devolve {paused_until, passed}.
create or replace function public.colporteur_delivery_pause(p_profile uuid, p_until timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.colporteurs;
  v_passed integer := 0;
begin
  perform private.assert_server();
  select * into v_c from public.colporteurs where profile_id = p_profile and code is not null for update;
  if v_c.id is null then raise exception 'Só um colportor põe as entregas em pausa.' using errcode = '42501'; end if;
  if p_until is null or p_until <= now() then
    update public.colporteurs set deliveries_paused_until = null, updated = now() where id = v_c.id;
    return jsonb_build_object('paused_until', null, 'passed', 0);
  end if;
  if p_until > now() + interval '30 days' then
    raise exception 'A pausa vai no máximo até 30 dias. Para mais tempo, desligue «Aceito fazer entregas».' using errcode = 'P0001';
  end if;
  update public.colporteurs set deliveries_paused_until = p_until, updated = now() where id = v_c.id;
  v_passed := private.colporteur_pass_offers(v_c.id, 'Em pausa');
  return jsonb_build_object('paused_until', p_until, 'passed', v_passed);
end;
$$;
revoke all on function public.colporteur_delivery_pause(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.colporteur_delivery_pause(uuid, timestamptz) to service_role;

-- 5. Desligar «Aceito fazer entregas» também passa as ofertas à espera ------------------------------------------------
create or replace function public.colporteur_set_accepts_deliveries(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.colporteurs set accepts_deliveries = coalesce(p_on, false), updated = now()
  where profile_id = auth.uid() and code is not null
  returning id into v_id;
  if v_id is null then raise exception 'Só um colportor muda esta opção.' using errcode = '42501'; end if;
  if not coalesce(p_on, false) then
    perform private.colporteur_pass_offers(v_id, 'Deixou de fazer entregas');
  end if;
  return coalesce(p_on, false);
end;
$$;
revoke all on function public.colporteur_set_accepts_deliveries(boolean) from public, anon;
grant execute on function public.colporteur_set_accepts_deliveries(boolean) to authenticated;

-- 6. A área do colportor mostra a pausa -----------------------------------------------------------------------------
create or replace function public.colporteur_my_deliveries()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.colporteurs;
begin
  select * into v_c from public.colporteurs where profile_id = auth.uid();
  if v_c.id is null then raise exception 'Sem acesso.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'accepts_deliveries', v_c.accepts_deliveries,
    'paused_until', case when v_c.deliveries_paused_until > now() then v_c.deliveries_paused_until end,
    'latitude', v_c.latitude, 'longitude', v_c.longitude, 'location_updated_at', v_c.location_updated_at,
    'deliveries', coalesce((
      select jsonb_agg(x order by x ->> 'sort' desc) from (
        select jsonb_build_object(
          'sort', case when d.status in ('offered', 'accepted') then '1' else '0' end || to_char(d.offered_at, 'YYYYMMDDHH24MISS'),
          'id', d.id, 'order_id', o.id, 'status', d.status, 'source', d.source, 'has_stock', d.has_stock, 'fee', d.fee,
          'distance_km', d.distance_km, 'match_level', d.match_level, 'offered_at', d.offered_at, 'expires_at', d.expires_at,
          'picked_up_at', d.picked_up_at, 'delivered_at', d.delivered_at, 'reason', d.reason,
          'order_number', coalesce(nullif(o.order_number, ''), o.id), 'total', o.total, 'delivery_status', o.delivery_status,
          'place', private.order_place(o),
          -- A loja só interessa enquanto os livros estão por levantar.
          'pickup_store', case when (d.status = 'offered' and not d.has_stock)
                                 or (d.status = 'accepted' and d.source = 'loja' and d.picked_up_at is null) then (
              select jsonb_build_object('name', s.name, 'address', s.address, 'hours', s.hours, 'phone', s.phone,
                                        'whatsapp', s.whatsapp, 'maps_url', s.maps_url)
              from public.physical_stores s where s.id = d.pickup_store_id) end,
          'items', (select coalesce(jsonb_agg(jsonb_build_object('title', it ->> 'title', 'qty', (it ->> 'quantity')::int,
                                                                'code', it ->> 'book_code', 'variant', it ->> 'variant_label')), '[]'::jsonb)
                    from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) it
                    -- A edição digital fica na conta do cliente: não é para levar.
                    where coalesce(it ->> 'digital', '') <> 'true'),
          'customer', case when d.status = 'accepted' then jsonb_build_object(
              'name', o.customer_name, 'phone', o.phone, 'address', o.delivery_address_full, 'street', o.delivery_street,
              'reference', o.delivery_reference, 'locality', o.delivery_locality, 'municipality', o.delivery_municipality,
              'province', o.delivery_province, 'relative_name', o.delivery_relative_name, 'relative_phone', o.delivery_relative_phone,
              'notes', o.notes,
              'gps', case when coalesce(o.delivery_gps_lat, 0) <> 0 or coalesce(o.delivery_gps_lng, 0) <> 0
                          then jsonb_build_object('lat', o.delivery_gps_lat, 'lng', o.delivery_gps_lng,
                                                  'accuracy', o.delivery_gps_accuracy, 'updated_at', o.delivery_gps_updated_at) end)
            end
        ) as x
        from public.colporteur_deliveries d join public.orders o on o.id = d.order_id
        where d.colporteur_id = v_c.id
          and (d.status in ('offered', 'accepted') or d.closed_at > now() - interval '30 days')
        order by d.offered_at desc
        limit 50
      ) s), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.colporteur_my_deliveries() from public, anon;
grant execute on function public.colporteur_my_deliveries() to authenticated;
