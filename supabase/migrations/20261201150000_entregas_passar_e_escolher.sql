-- As entregas por colportor geridas pela loja (pedido do dono a 1/12: «no KanGest, gerir a parte das encomendas:
-- receber e direcionar ao colportor caso o que estiver mais próximo não estiver disponível»).
--
-- Até aqui, a oferta seguia sozinha: ao mais perto, e ao seguinte quando ele recusava ou o prazo (2 h) acabava. A loja
-- só podia «Retirar ao colportor». Agora, no KanGest e no painel, quem gere as encomendas também pode:
-- - **ver os colportores possíveis** de uma encomenda, pela mesma ordem da oferta automática
--   (`public.order_delivery_candidates`): o mais perto, com os livros, o menos ocupado;
-- - **passar ao seguinte** sem esperar pelo prazo (o mais perto não atende, está doente, está longe da loja…);
-- - **oferecer a um colportor escolhido** da lista;
-- - e, numa encomenda que ficou com a loja (ninguém aceitou), voltar a oferecê-la aos colportores.
-- A oferta que se passa fecha como recusada («Passada pela loja»), e o colportor é avisado; a nova tem o mesmo prazo e
-- os mesmos avisos da automática. Uma entrega já aceite não se passa: retira-se primeiro («Retirar ao colportor»).
--
-- Só o servidor (a Edge Function, com quem o pediu em x-actor-id) chama as acções; ver a lista é de quem gere as
-- encomendas ou os colportores.
--
-- Reverter: drop das funções public.order_delivery_candidates, public.colporteur_delivery_pass e
-- private.offer_delivery_to.

-- 1. Os colportores possíveis, pela ordem da oferta automática ----------------------------------------------------------
create or replace function public.order_delivery_candidates(p_order_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.has_permission('manage_orders') or private.can_manage_colporteurs()
          or coalesce(auth.jwt() ->> 'role', '') = 'service_role') then
    raise exception 'Sem acesso.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'colporteur_id', k.colporteur_id, 'code', c.code, 'name', c.full_name,
      'km', case when k.km is not null then round(k.km::numeric, 1) end, 'level', k.level, 'has_stock', k.has_stock,
      'busy', (select count(*) from public.colporteur_deliveries d where d.colporteur_id = c.id and d.status = 'accepted'),
      'location_updated_at', c.location_updated_at)
      order by k.ordem)
    from (select * from private.delivery_candidates(p_order_id) with ordinality as x(colporteur_id, km, level, has_stock, ordem)
          order by ordem limit 20) k
    join public.colporteurs c on c.id = k.colporteur_id), '[]'::jsonb);
end;
$$;
revoke all on function public.order_delivery_candidates(text) from public, anon;
grant execute on function public.order_delivery_candidates(text) to authenticated, service_role;

-- 2. Oferecer a um colportor escolhido (um dos possíveis), com o prazo e o aviso da oferta automática ------------------
create or replace function private.offer_delivery_to(p_order_id text, p_colporteur uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_cfg public.colporteur_settings;
  v_cand record;
  v_expires timestamptz;
  v_ref text;
  v_fee numeric;
  v_store text;
  v_store_name text;
begin
  select * into v_cfg from public.colporteur_settings where id = 1;
  if not coalesce(v_cfg.deliveries_enabled, false) then
    raise exception 'As entregas por colportor estão desligadas (Colportagem → Definições).' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not private.delivery_eligible(v_order) then
    raise exception 'Esta encomenda já não pode ir a um colportor (paga, ao domicílio e ainda por sair).' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.colporteur_deliveries where order_id = p_order_id and status in ('offered', 'accepted')) then
    raise exception 'Esta encomenda já está com um colportor.' using errcode = 'P0001';
  end if;
  select * into v_cand from private.delivery_candidates(p_order_id) x where x.colporteur_id = p_colporteur;
  if v_cand.colporteur_id is null then
    raise exception 'Este colportor não pode fazer esta entrega (longe, sem os livros nem loja, ou já a recusou).' using errcode = 'P0001';
  end if;
  v_ref := coalesce(nullif(v_order.order_number, ''), v_order.id);
  v_expires := private.business_deadline(now(), v_cfg.delivery_offer_minutes);
  v_fee := greatest(coalesce(v_order.shipping_cost, 0), coalesce(v_cfg.delivery_min_fee, 0));
  if not v_cand.has_stock then
    v_store := private.delivery_pickup_store(v_cand.colporteur_id, v_order.delivery_province);
    select name into v_store_name from public.physical_stores where id = v_store;
  end if;
  insert into public.colporteur_deliveries (order_id, colporteur_id, status, match_level, distance_km, has_stock, fee, offered_at, expires_at, pickup_store_id)
  values (p_order_id, v_cand.colporteur_id, 'offered', v_cand.level,
          case when v_cand.km is not null then round(v_cand.km::numeric, 1) end,
          v_cand.has_stock, v_fee, now(), v_expires, v_store);
  perform private.notify_colporteur(v_cand.colporteur_id, 'Entrega para si — ' || v_ref,
    'Encomenda paga em ' || private.order_place(v_order)
      || case when v_cand.km is not null then ' (a ' || round(v_cand.km::numeric, 1) || ' km)' else '' end
      || case when v_fee > 0 then '. Ganha ' || private.kz(v_fee) else '. Envio grátis: sem portes' end
      || case when v_cand.has_stock then '. Tem os livros consigo' else '. Os livros levantam-se ' || coalesce('em ' || v_store_name, 'na loja') end
      || '. Aceite até ' || to_char(v_expires at time zone 'Africa/Luanda', 'DD/MM "às" HH24:MI') || '.',
    p_order_id);
  return 'offered';
end;
$$;
revoke all on function private.offer_delivery_to(text, uuid) from public, anon, authenticated;

-- 3. Passar ao seguinte (ou a um escolhido) -------------------------------------------------------------------------
-- Devolve {result: 'offered' | 'loja' | …, colporteur: o nome a quem foi, previous: o nome de quem a tinha}.
create or replace function public.colporteur_delivery_pass(p_order_id text, p_colporteur uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_o public.orders;
  v_d public.colporteur_deliveries;
  v_ref text;
  v_res text;
  v_antes text;
  v_agora text;
begin
  perform private.assert_server();
  select * into v_o from public.orders where id = p_order_id for update;
  if not found then raise exception 'Encomenda não encontrada.' using errcode = 'P0001'; end if;
  v_ref := coalesce(nullif(v_o.order_number, ''), v_o.id);
  select * into v_d from public.colporteur_deliveries where order_id = p_order_id and status in ('offered', 'accepted') for update;
  if found and v_d.status = 'accepted' then
    raise exception 'Esta entrega já foi aceite: para a dar a outro, retire-a primeiro ao colportor.' using errcode = 'P0001';
  end if;
  if found then
    select full_name into v_antes from public.colporteurs where id = v_d.colporteur_id;
    update public.colporteur_deliveries
       set status = 'declined', responded_at = now(), closed_at = now(), reason = 'Passada pela loja'
     where id = v_d.id;
    perform private.notify_colporteur(v_d.colporteur_id, 'Oferta passada a outro — ' || v_ref,
      'A loja passou esta entrega a outro colportor. Não precisa de responder.', p_order_id);
  elsif coalesce(v_o.delivery_route, '') = 'loja' and v_o.delivery_colporteur_id is null then
    -- ficou com a loja (ninguém aceitou): volta a ir aos colportores
    update public.orders set delivery_route = '' where id = p_order_id;
  end if;
  if p_colporteur is null then
    v_res := private.offer_next_delivery(p_order_id);
  else
    v_res := private.offer_delivery_to(p_order_id, p_colporteur);
  end if;
  select c.full_name into v_agora from public.colporteur_deliveries d join public.colporteurs c on c.id = d.colporteur_id
   where d.order_id = p_order_id and d.status = 'offered';
  return jsonb_build_object('order_id', p_order_id, 'result', v_res, 'colporteur', v_agora, 'previous', v_antes);
end;
$$;
revoke all on function public.colporteur_delivery_pass(text, uuid) from public, anon, authenticated;
grant execute on function public.colporteur_delivery_pass(text, uuid) to service_role;
