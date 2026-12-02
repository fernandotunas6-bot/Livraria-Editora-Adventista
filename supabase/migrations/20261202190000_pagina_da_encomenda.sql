-- A página da encomenda no painel (pedido do dono a 2/12: «uma página especializada na encomenda, onde seja resolvido
-- tudo sobre a encomenda, e auditar quem mexe e quem não mexe, enviar para outra área de gestão, enviar para um
-- colportor, ticket reaberto por razão x»). Decisão do dono: «outra área» é outra loja e outra equipa.
--
--   1. public.order_events: o histórico de cada encomenda (quem: equipa, cliente ou sistema; o quê; porquê). Um gatilho
--      escreve uma linha por alteração; o motivo vem de `livraria.motivo` (set_config na mesma transacção). Antes, só o
--      registo de segurança via a encomenda, e só o pagamento, as anulações e o total (private.audit_orders).
--   2. orders.team_id: a equipa escolhida à mão («passar para outra equipa»). Os avisos seguintes dessa encomenda vão
--      para ela (public.ops_recipients_da_encomenda, chamada pela Edge Function).
--   3. public.encomenda_historico(id): a linha do tempo da página. Junta o histórico, os pagamentos, os alertas, os
--      pedidos de ajuda (com os reabertos), os avisos à equipa (vistos e por ver: «quem não mexe»), as transferências
--      entre lojas e os documentos do KanGest.
--   4. As acções da página, todas com motivo: passar para outra loja, passar para outra equipa e anotar. Assumir já
--      existe (public.order_acknowledge).

-- ---------------------------------------------------------------------------
-- 1. A equipa da encomenda e os tipos de aviso novos
-- ---------------------------------------------------------------------------
alter table public.orders add column if not exists team_id uuid references public.staff_teams (id) on delete set null;
create index if not exists orders_team_idx on public.orders (team_id) where team_id is not null;

-- o padrão de 20261128170000_transferencias_entre_lojas.sql: refazer a regra dos tipos sem perder os que lá estão
do $$
declare
  v_def text;
  v_kinds text[];
begin
  select pg_get_constraintdef(c.oid) into v_def
  from pg_constraint c
  where c.conrelid = 'public.staff_notifications'::regclass and c.conname = 'staff_notifications_kind_check';
  select coalesce(array_agg(distinct coalesce(m[1], m[2])), array[]::text[]) into v_kinds
  from regexp_matches(coalesce(v_def, ''), '''([a-z_]+)''|[{,]([a-z_]+)(?=[,}])', 'g') as m;
  if v_def is not null and cardinality(v_kinds) = 0 then
    raise exception 'staff_notifications_kind_check com um formato inesperado: %', v_def;
  end if;
  if not ('order_store' = any (v_kinds)) then v_kinds := array_append(v_kinds, 'order_store'); end if;
  if not ('order_team' = any (v_kinds)) then v_kinds := array_append(v_kinds, 'order_team'); end if;
  alter table public.staff_notifications drop constraint if exists staff_notifications_kind_check;
  execute format('alter table public.staff_notifications add constraint staff_notifications_kind_check check (kind = any (array[%s]))',
    (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds) as k));
end
$$;

-- ---------------------------------------------------------------------------
-- 2. O histórico
-- ---------------------------------------------------------------------------
create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id text not null references public.orders (id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid,
  -- o nome no momento (a conta pode ser apagada depois)
  actor_nome text,
  actor_tipo text not null default 'sistema' check (actor_tipo in ('equipa', 'cliente', 'sistema', 'agendador', 'sql', 'login')),
  tipo text not null check (char_length(tipo) between 1 and 30),
  resumo text not null check (char_length(resumo) between 1 and 600),
  motivo text check (motivo is null or char_length(motivo) <= 300),
  alteracoes jsonb not null default '{}'::jsonb
);
create index if not exists order_events_order_idx on public.order_events (order_id, at desc);
create index if not exists order_events_actor_idx on public.order_events (actor_id) where actor_id is not null;

-- lê-se só pela função public.encomenda_historico (com a permissão); escreve-se só pelo gatilho e pelas funções daqui
alter table public.order_events enable row level security;
revoke all on public.order_events from anon, authenticated;

-- só acrescenta: nem a equipa nem o servidor corrigem o que ficou (apagar uma encomenda apaga o histórico dela)
create or replace function private.order_events_so_acrescenta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'O histórico das encomendas não se altera nem se apaga.' using errcode = '42501';
end;
$$;
revoke execute on function private.order_events_so_acrescenta() from public, anon, authenticated;
drop trigger if exists order_events_so_acrescenta on public.order_events;
create trigger order_events_so_acrescenta
  before update or delete on public.order_events
  for each row execute function private.order_events_so_acrescenta();

-- Os nomes que a equipa vê (os mesmos do painel: lib/orderStatus.js e o separador das encomendas)
create or replace function private.encomenda_rotulo(p_campo text, p_valor text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_campo
    when 'status' then case p_valor
      when 'pending' then 'Pendente' when 'confirmed' then 'Confirmada' when 'shipped' then 'Enviada'
      when 'delivered' then 'Concluída' when 'cancelled' then 'Cancelada' else p_valor end
    when 'delivery_status' then case p_valor
      when 'received' then 'Recebida' when 'confirmed' then 'Confirmada' when 'preparing' then 'A preparar'
      when 'shipped' then 'Enviada' when 'in_transit' then 'Em trânsito' when 'out_for_delivery' then 'Saiu para entrega'
      when 'delivered' then 'Entregue' when 'cancelled' then 'Cancelada' else p_valor end
    when 'payment_status' then case p_valor
      when 'pending' then 'Por pagar' when 'awaiting_confirmation' then 'Por confirmar' when 'partially_paid' then 'Paga em parte'
      when 'paid' then 'Paga' when 'failed' then 'Falhou' when 'refunded' then 'Reembolsada' else p_valor end
    when 'shipping_method' then case p_valor
      when 'pickup' then 'Levantamento' when 'delivery' then 'Entrega ao domicílio' when 'express' then 'Entrega expressa'
      when 'digital' then 'Edição digital' else p_valor end
    else p_valor end;
$$;
revoke execute on function private.encomenda_rotulo(text, text) from public, anon, authenticated;

create or replace function private.encomenda_kz(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(replace(to_char(round(p), 'FM999G999G999G990'), ',', ' ') || ' Kz', '—');
$$;
revoke execute on function private.encomenda_kz(numeric) from public, anon, authenticated;

-- Uma linha por alteração, com tudo o que mudou junto («Entrega: Recebida → A preparar; Estado: Pendente → Confirmada»).
-- Nunca faz falhar a alteração da encomenda: um erro aqui fica como aviso no registo da base de dados.
create or replace function private.order_events_escrever()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_kind text;
  v_tipo_actor text;
  v_nome text;
  v_motivo text;
  v_partes text[] := array[]::text[];
  v_tipos text[] := array[]::text[];
  v_alt jsonb := '{}'::jsonb;
  v_o jsonb;
  v_n jsonb;
  v_k text;
  v_campos text[];
  v_tipo text;
begin
  select a.actor_id, a.actor_kind into v_actor, v_kind from private.audit_actor() a;
  v_tipo_actor := case
    when v_actor is not null and v_actor = new.customer_id then 'cliente'
    when v_actor is not null then 'equipa'
    when v_kind in ('agendador', 'sql', 'login') then v_kind
    else 'sistema' end;
  if v_actor is not null then
    select coalesce(nullif(btrim(p.name), ''), p.email) into v_nome from public.profiles p where p.id = v_actor;
  end if;
  v_motivo := left(nullif(btrim(coalesce(current_setting('livraria.motivo', true), '')), ''), 300);

  if tg_op = 'INSERT' then
    insert into public.order_events (order_id, actor_id, actor_nome, actor_tipo, tipo, resumo)
    values (new.id, v_actor, v_nome,
            case when v_tipo_actor = 'equipa' then 'equipa' else 'cliente' end,
            'criada',
            'Encomenda criada' || case when new.order_type = 'whatsapp_order' then ' pelo WhatsApp' else ' no site' end
              || ' · ' || coalesce(private.encomenda_rotulo('shipping_method', new.shipping_method), 'envio por escolher')
              || ' · ' || private.encomenda_kz(new.total));
    return null;
  end if;

  v_o := to_jsonb(old);
  v_n := to_jsonb(new);

  -- a loja e a equipa (passar para outra área)
  if old.store_id is distinct from new.store_id then
    v_partes := v_partes || ('Loja: ' || coalesce((select s.name from public.physical_stores s where s.id = old.store_id), 'sem loja')
      || ' → ' || coalesce((select s.name from public.physical_stores s where s.id = new.store_id), 'sem loja'));
    v_tipos := v_tipos || 'loja'::text;
    v_alt := v_alt || jsonb_build_object('store_id', jsonb_build_object('de', old.store_id, 'para', new.store_id));
  end if;
  if old.team_id is distinct from new.team_id then
    v_partes := v_partes || (case when new.team_id is null then 'Voltou às equipas automáticas'
      else 'Equipa: ' || coalesce((select t.name from public.staff_teams t where t.id = new.team_id), '—') end);
    v_tipos := v_tipos || 'equipa'::text;
    v_alt := v_alt || jsonb_build_object('team_id', jsonb_build_object('de', old.team_id, 'para', new.team_id));
  end if;

  -- quem a assumiu
  if old.acknowledged_by is distinct from new.acknowledged_by or (old.acknowledged_at is null) <> (new.acknowledged_at is null) then
    v_partes := v_partes || (case when new.acknowledged_at is null then 'Deixou de estar assumida'
      else 'Assumida por ' || coalesce((select coalesce(nullif(btrim(p.name), ''), p.email) from public.profiles p where p.id = new.acknowledged_by), 'alguém da equipa') end);
    v_tipos := v_tipos || 'assumida'::text;
  end if;

  -- quem entrega
  if old.delivery_route is distinct from new.delivery_route or old.delivery_colporteur_id is distinct from new.delivery_colporteur_id then
    v_partes := v_partes || (case
      when new.delivery_colporteur_id is not null then 'Entrega pelo colportor '
        || coalesce((select c.full_name || coalesce(' (' || c.code || ')', '') from public.colporteurs c where c.id = new.delivery_colporteur_id), '—')
      when new.delivery_route = 'colportor' then 'À espera de um colportor'
      else 'Entrega pela equipa da loja' end);
    v_tipos := v_tipos || 'colportor'::text;
  end if;

  -- o estado, a entrega, o pagamento e o modo de envio
  foreach v_k in array array['status', 'delivery_status', 'payment_status', 'shipping_method'] loop
    if (v_o ->> v_k) is distinct from (v_n ->> v_k) then
      v_partes := v_partes || (case v_k when 'status' then 'Estado' when 'delivery_status' then 'Entrega'
          when 'payment_status' then 'Pagamento' else 'Envio' end
        || ': ' || coalesce(private.encomenda_rotulo(v_k, v_o ->> v_k), '—') || ' → ' || coalesce(private.encomenda_rotulo(v_k, v_n ->> v_k), '—'));
      v_tipos := v_tipos || (case
        when v_k = 'status' and new.status = 'cancelled' then 'cancelada'
        when v_k = 'status' then 'estado' when v_k = 'delivery_status' then 'entrega'
        when v_k = 'payment_status' then 'pagamento' else 'dados' end);
      v_alt := v_alt || jsonb_build_object(v_k, jsonb_build_object('de', v_o -> v_k, 'para', v_n -> v_k));
    end if;
  end loop;
  if old.pickup_store is distinct from new.pickup_store and new.shipping_method = 'pickup' then
    v_partes := v_partes || ('Levantamento: ' || coalesce(old.pickup_store, '—') || ' → ' || coalesce(new.pickup_store, '—'));
    v_tipos := v_tipos || 'dados'::text;
  end if;

  -- os dados que o cliente (ou a equipa) corrige
  v_campos := array['address', 'city', 'delivery_street', 'delivery_locality', 'delivery_municipality', 'delivery_province',
                    'delivery_reference', 'delivery_address_full', 'delivery_gps_lat', 'delivery_gps_lng'];
  if exists (select 1 from unnest(v_campos) c where (v_o ->> c) is distinct from (v_n ->> c)) then
    v_partes := v_partes || (case
      when (v_o ->> 'delivery_gps_lat') is distinct from (v_n ->> 'delivery_gps_lat') and new.delivery_gps_lat is not null
        and not exists (select 1 from unnest(v_campos) c where c not like 'delivery_gps_%' and (v_o ->> c) is distinct from (v_n ->> c))
        then 'Ponto de entrega marcado no mapa'
      else 'Morada de entrega: ' || coalesce(nullif(btrim(new.delivery_address_full), ''), nullif(btrim(concat_ws(', ', new.delivery_street, new.delivery_locality, new.delivery_municipality, new.delivery_province)), ''), new.address, '—') end);
    v_tipos := v_tipos || 'dados'::text;
    select v_alt || coalesce(jsonb_object_agg(c, jsonb_build_object('de', left(v_o ->> c, 200), 'para', left(v_n ->> c, 200))), '{}'::jsonb)
      into v_alt
      from unnest(v_campos) c where (v_o ->> c) is distinct from (v_n ->> c);
  end if;
  v_campos := array['phone', 'delivery_relative_name', 'delivery_relative_phone', 'delivery_recipient_name'];
  if exists (select 1 from unnest(v_campos) c where (v_o ->> c) is distinct from (v_n ->> c)) then
    v_partes := v_partes || 'Contactos da entrega alterados'::text;
    v_tipos := v_tipos || 'dados'::text;
    select v_alt || coalesce(jsonb_object_agg(c, jsonb_build_object('de', left(v_o ->> c, 120), 'para', left(v_n ->> c, 120))), '{}'::jsonb)
      into v_alt
      from unnest(v_campos) c where (v_o ->> c) is distinct from (v_n ->> c);
  end if;
  if old.payment_method_code is distinct from new.payment_method_code then
    v_partes := v_partes || ('Modo de pagamento: ' || coalesce(nullif(old.payment_method_name, ''), old.payment_method_code, '—')
      || ' → ' || coalesce(nullif(new.payment_method_name, ''), new.payment_method_code, '—'));
    v_tipos := v_tipos || 'dados'::text;
    v_alt := v_alt || jsonb_build_object('payment_method_code', jsonb_build_object('de', old.payment_method_code, 'para', new.payment_method_code));
  end if;

  -- os artigos e o total (uma troca de livro, um desconto)
  if old.items is distinct from new.items or old.total is distinct from new.total or old.shipping_cost is distinct from new.shipping_cost then
    v_partes := v_partes || (case when old.items is distinct from new.items then 'Artigos alterados' else 'Valores alterados' end
      || case when old.total is distinct from new.total then '; total ' || private.encomenda_kz(old.total) || ' → ' || private.encomenda_kz(new.total) else '' end);
    v_tipos := v_tipos || 'artigos'::text;
    v_alt := v_alt || jsonb_build_object('total', jsonb_build_object('de', old.total, 'para', new.total));
  end if;

  -- o envio por transportadora
  if old.tracking_number is distinct from new.tracking_number or old.carrier is distinct from new.carrier
     or old.estimated_delivery is distinct from new.estimated_delivery then
    v_partes := v_partes || ('Envio: ' || concat_ws(' · ',
      case when old.tracking_number is distinct from new.tracking_number then 'tracking ' || coalesce(nullif(new.tracking_number, ''), '—') end,
      case when old.carrier is distinct from new.carrier then 'transportadora ' || coalesce(nullif(new.carrier, ''), '—') end,
      case when old.estimated_delivery is distinct from new.estimated_delivery then 'data prevista '
        || coalesce(to_char(new.estimated_delivery at time zone 'Africa/Luanda', 'DD/MM/YYYY'), '—') end));
    v_tipos := v_tipos || 'envio'::text;
  end if;

  if old.notes is distinct from new.notes then
    v_partes := v_partes || 'Nota da encomenda alterada'::text;
    v_tipos := v_tipos || 'nota'::text;
  end if;

  -- o que o cliente diz depois de receber
  if old.customer_confirmed_at is null and new.customer_confirmed_at is not null then
    v_partes := v_partes || 'O cliente confirmou que recebeu'::text;
    v_tipos := v_tipos || 'cliente'::text;
  end if;
  if old.customer_feedback is distinct from new.customer_feedback then
    v_partes := v_partes || (case
      when (new.customer_feedback ->> 'resolved_at') is not null and (old.customer_feedback ->> 'resolved_at') is null
        then 'Problema do cliente resolvido' || coalesce(': ' || nullif(new.customer_feedback ->> 'resolution', ''), '')
      when new.customer_feedback ->> 'outcome' = 'problem' then 'O cliente reportou um problema: ' || left(coalesce(new.customer_feedback ->> 'message', ''), 200)
      when new.customer_feedback ->> 'outcome' = 'ok' then 'O cliente disse que correu bem'
      else 'Resposta do cliente actualizada' end);
    v_tipos := v_tipos || 'cliente'::text;
  end if;
  if old.delivery_confirmed_at is null and new.delivery_confirmed_at is not null then
    v_partes := v_partes || ('Entrega confirmada' || coalesce(' por ' || nullif(new.delivery_confirmed_by, ''), ''));
    v_tipos := v_tipos || 'entrega'::text;
  end if;

  if cardinality(v_partes) = 0 then
    return null;
  end if;
  -- o tipo da linha: o mais importante do que mudou
  v_tipo := (select t from unnest(array['cancelada', 'loja', 'equipa', 'assumida', 'colportor', 'cliente', 'dados', 'artigos',
                                         'pagamento', 'entrega', 'estado', 'envio', 'nota']) with ordinality as x(t, i)
              where t = any (v_tipos) order by i limit 1);
  insert into public.order_events (order_id, actor_id, actor_nome, actor_tipo, tipo, resumo, motivo, alteracoes)
  values (new.id, v_actor, v_nome, v_tipo_actor, coalesce(v_tipo, 'outro'), left(array_to_string(v_partes, '; '), 600), v_motivo, v_alt);
  return null;
exception when others then
  raise warning 'Histórico da encomenda %: não foi possível registar (%).', coalesce(new.order_number, new.id), sqlerrm;
  return null;
end;
$$;
revoke execute on function private.order_events_escrever() from public, anon, authenticated;

drop trigger if exists orders_historico on public.orders;
create trigger orders_historico
  after insert or update on public.orders
  for each row execute function private.order_events_escrever();

-- ---------------------------------------------------------------------------
-- 3. A linha do tempo da página
-- ---------------------------------------------------------------------------
create or replace function public.encomenda_historico(p_order_id text)
returns table (at timestamptz, quem text, quem_tipo text, tipo text, resumo text, motivo text, origem text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.has_permission('manage_orders') or private.has_permission('confirm_payments')) then
    raise exception 'Sem permissão para ver o histórico das encomendas.' using errcode = '42501';
  end if;
  return query
  with nomes as (
    select p.id, coalesce(nullif(btrim(p.name), ''), p.email) as nome from public.profiles p
  ),
  fios as (
    select t.id, t.ticket_number, t.subject, t.status, t.created_at, t.closed_at, t.customer_id
    from public.support_threads t where t.order_id = p_order_id
  ),
  linhas (at, quem, quem_tipo, tipo, resumo, motivo, origem) as (
    -- o histórico da própria encomenda
    select e.at, coalesce(e.actor_nome, case e.actor_tipo when 'cliente' then 'Cliente' when 'agendador' then 'Tarefa automática' else 'Sistema' end),
           e.actor_tipo, e.tipo, e.resumo, e.motivo, 'encomenda'::text
      from public.order_events e where e.order_id = p_order_id
    union all
    -- a criação, nas encomendas de antes do histórico
    select o.created,
           case when o.order_type = 'whatsapp_order' then 'Equipa' else coalesce(nullif(btrim(o.customer_name), ''), 'Cliente') end,
           case when o.order_type = 'whatsapp_order' then 'equipa' else 'cliente' end,
           'criada', 'Encomenda criada' || case when o.order_type = 'whatsapp_order' then ' pelo WhatsApp' else ' no site' end
             || ' · ' || private.encomenda_kz(o.total), null::text, 'encomenda'
      from public.orders o
     where o.id = p_order_id and not exists (select 1 from public.order_events e where e.order_id = o.id and e.tipo = 'criada')
    union all
    -- pagamentos e reembolsos: quem registou
    select p.created,
           coalesce(n.nome, case p.source when 'gateway' then 'Pagamento automático' when 'customer' then 'Cliente' else 'Sistema' end),
           case when p.created_by is not null then 'equipa' when p.source = 'customer' then 'cliente' else 'sistema' end,
           'pagamento',
           case when p.kind = 'refund' then 'Reembolso registado: ' when p.source = 'customer' then 'O cliente indicou um pagamento: '
                else 'Pagamento registado: ' end || private.encomenda_kz(p.amount) || coalesce(' · ' || nullif(p.method_name, ''), ''),
           nullif(btrim(p.notes), ''), 'pagamentos'
      from public.order_payments p left join nomes n on n.id = p.created_by where p.order_id = p_order_id
    union all
    -- e quem decidiu
    select p.decided_at, coalesce(n.nome, 'Sistema'), case when p.decided_by is not null then 'equipa' else 'sistema' end, 'pagamento',
           case p.status when 'confirmed' then 'Pagamento confirmado: ' when 'rejected' then 'Pagamento rejeitado: '
                         when 'voided' then 'Pagamento anulado: ' else 'Pagamento (' || p.status || '): ' end || private.encomenda_kz(p.amount),
           nullif(btrim(p.decision_reason), ''), 'pagamentos'
      from public.order_payments p left join nomes n on n.id = p.decided_by
     where p.order_id = p_order_id and p.decided_at is not null and p.status in ('confirmed', 'rejected', 'voided')
    union all
    -- os alertas: quando apareceram, quem os assumiu, a escalada
    select a.first_seen_at, 'Sistema', 'sistema', 'alerta', 'Alerta: ' || coalesce(nullif(a.label, ''), a.kind), nullif(a.detail, ''), 'alertas'
      from public.order_alerts a where a.order_id = p_order_id
    union all
    select a.acknowledged_at, coalesce(n.nome, 'Alguém da equipa'), 'equipa', 'alerta',
           'Alerta assumido: ' || coalesce(nullif(a.label, ''), a.kind), null::text, 'alertas'
      from public.order_alerts a left join nomes n on n.id = a.acknowledged_by
     where a.order_id = p_order_id and a.acknowledged_at is not null
    union all
    select a.escalated_at, 'Sistema', 'sistema', 'alerta',
           'Ninguém assumiu a tempo: escalado aos responsáveis (' || coalesce(nullif(a.label, ''), a.kind) || ')', null::text, 'alertas'
      from public.order_alerts a where a.order_id = p_order_id and a.escalated_at is not null
    union all
    select a.resolved_at, 'Sistema', 'sistema', 'alerta', 'Alerta resolvido: ' || coalesce(nullif(a.label, ''), a.kind), null::text, 'alertas'
      from public.order_alerts a where a.order_id = p_order_id and a.resolved_at is not null
    union all
    -- os pedidos de ajuda desta encomenda, e o que mudou neles (reabertos, atribuídos, fechados)
    select f.created_at, case when f.customer_id is not null then 'Cliente' else 'Visitante' end, 'cliente', 'atendimento',
           'Pedido de ajuda n.º ' || coalesce(f.ticket_number::text, '—') || ' aberto: ' || f.subject, null::text, 'atendimento'
      from fios f
    union all
    select ev.created_at, coalesce(n.nome, 'Sistema'), case when ev.actor_id is null then 'sistema' else 'equipa' end, 'atendimento',
           'Pedido de ajuda n.º ' || coalesce(f.ticket_number::text, '—') || ': ' || case
             when ev.field = 'status' and ev.old_value = 'closed' and ev.new_value in ('open', 'pending') then 'reaberto'
             when ev.field = 'status' and ev.new_value = 'closed' then 'fechado'
             when ev.field = 'status' then 'estado ' || coalesce(ev.old_value, '—') || ' → ' || coalesce(ev.new_value, '—')
             when ev.field = 'assigned_to' then 'atribuído a ' || coalesce((select n2.nome from nomes n2 where n2.id::text = ev.new_value), 'ninguém')
             when ev.field = 'team_id' then 'passou para a equipa ' || coalesce((select t.name from public.staff_teams t where t.id::text = ev.new_value), '—')
             when ev.field = 'priority' then 'prioridade ' || coalesce(ev.new_value, '—')
             else ev.field || ' ' || coalesce(ev.old_value, '—') || ' → ' || coalesce(ev.new_value, '—') end,
           null::text, 'atendimento'
      from public.support_ticket_events ev join fios f on f.id = ev.thread_id left join nomes n on n.id = ev.actor_id
    union all
    -- os avisos à equipa, um por envio, com quem viu e quem não viu («quem não mexe»)
    select min(s.created_at), 'Sistema', 'sistema', 'aviso',
           'Aviso «' || s.title || '» a ' || string_agg(coalesce(n.nome, 'alguém') || case when s.read_at is null then ' (por ver)' else ' (visto)' end, ', ' order by n.nome),
           null::text, 'avisos'
      from public.staff_notifications s left join nomes n on n.id = s.staff_id
     where s.order_id = p_order_id
     group by s.kind, s.title, date_trunc('minute', s.created_at)
    union all
    -- as transferências de livros entre lojas
    select t.criado, 'Sistema', 'sistema', 'transferencia',
           'Transferência pedida: ' || t.quantidade || '× ' || coalesce(t.titulo, 'livro') || ', de '
             || coalesce((select s.name from public.physical_stores s where s.id = t.de_loja), t.de_loja) || ' para '
             || coalesce((select s.name from public.physical_stores s where s.id = t.para_loja), t.para_loja), null::text, 'transferencias'
      from public.stock_transferencias t where t.order_id = p_order_id
    union all
    select coalesce(t.recebido_em, t.enviado_em, t.actualizado), coalesce(n.nome, 'Sistema'),
           case when t.actualizado_por is not null then 'equipa' else 'sistema' end, 'transferencia',
           'Transferência ' || case t.estado when 'enviada' then 'enviada' when 'recebida' then 'recebida' else 'cancelada' end
             || ': ' || t.quantidade || '× ' || coalesce(t.titulo, 'livro'), null::text, 'transferencias'
      from public.stock_transferencias t left join nomes n on n.id = t.actualizado_por
     where t.order_id = p_order_id and t.estado in ('enviada', 'recebida', 'cancelada')
    union all
    -- os documentos do KanGest
    select f.actualizado, 'KanGest', 'sistema', 'kangest',
           'KanGest: ' || case f.accao when 'ne' then 'nota de encomenda' when 'fr' then 'factura/recibo' when 'anular' then 'anulação da NE'
                                       when 'nc' then 'nota de crédito' else f.accao end
             || case f.estado when 'feito' then ' emitida' || coalesce(' (' || nullif(f.resultado ->> 'numero', '') || ')', '')
                              when 'erro' then ' com erro' when 'ignorado' then ' não vai' else ' na fila' end,
           case when f.estado = 'erro' then left(f.erro, 300) end, 'kangest'
      from public.kangest_fila f where f.order_id = p_order_id
  )
  select l.at, l.quem, l.quem_tipo, l.tipo, l.resumo, l.motivo, l.origem
    from linhas l
   where l.at is not null
   order by l.at desc
   limit 400;
end;
$$;
revoke all on function public.encomenda_historico(text) from public, anon;
grant execute on function public.encomenda_historico(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. As acções da página (todas com motivo, que fica no histórico)
-- ---------------------------------------------------------------------------

-- Passar para outra loja: muda a loja da encomenda e, com ela, o KanGest que a recebe e o stock que a conta
-- (private.stock_na_loja). Recusa quando já não faz sentido: a encomenda já saiu, a NE já foi emitida no KanGest da
-- loja de agora (anula-se lá primeiro), ou há livros a caminho por transferência. Num levantamento, a loja foi o
-- cliente que a escolheu: só com a confirmação de que foi avisado.
create or replace function public.encomenda_passar_loja(p_order_id text, p_store_id text, p_motivo text, p_cliente_avisado boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_o public.orders;
  v_loja text;
  v_ne text;
  v_motivo text := left(nullif(btrim(p_motivo), ''), 300);
begin
  if not private.has_permission('manage_orders') then
    raise exception 'Sem permissão para mudar a loja das encomendas.' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Escreva o motivo: fica no histórico da encomenda.' using errcode = '22023';
  end if;
  select * into v_o from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'Encomenda não encontrada.' using errcode = 'P0002';
  end if;
  select s.name into v_loja from public.physical_stores s where s.id = p_store_id and s.active;
  if v_loja is null then
    raise exception 'Essa loja não existe ou está inactiva.' using errcode = '22023';
  end if;
  if v_o.store_id is not distinct from p_store_id then
    raise exception 'A encomenda já é desta loja.' using errcode = '22023';
  end if;
  if v_o.status in ('cancelled', 'delivered')
     or coalesce(v_o.delivery_status, 'received') in ('shipped', 'in_transit', 'out_for_delivery', 'delivered', 'cancelled') then
    raise exception 'A encomenda já saiu ou terminou: já não muda de loja.' using errcode = '22023';
  end if;
  select coalesce(nullif(f.resultado ->> 'numero', ''), 'sem número') into v_ne
    from public.kangest_fila f
   where f.order_id = p_order_id and f.accao = 'ne' and f.estado = 'feito'
     and not exists (select 1 from public.kangest_fila a where a.order_id = p_order_id and a.accao = 'anular' and a.estado = 'feito')
   limit 1;
  if v_ne is not null then
    raise exception 'Já tem a nota de encomenda % emitida no KanGest da loja de agora: anule-a lá primeiro.', v_ne using errcode = '22023';
  end if;
  if exists (select 1 from public.stock_transferencias t where t.order_id = p_order_id and t.estado in ('pedida', 'enviada')) then
    raise exception 'Há livros a caminho por transferência para esta encomenda: cancele a transferência ou espere que chegue.' using errcode = '22023';
  end if;
  if v_o.shipping_method = 'pickup' and not coalesce(p_cliente_avisado, false) then
    raise exception 'É um levantamento: a loja foi o cliente que a escolheu. Confirme que o avisou da mudança.' using errcode = '22023';
  end if;

  perform set_config('livraria.motivo', v_motivo, true);
  update public.orders
     set store_id = p_store_id,
         pickup_store = case when shipping_method = 'pickup' then v_loja else pickup_store end,
         updated = now()
   where id = p_order_id;
  perform set_config('livraria.motivo', '', true);

  -- a equipa da loja nova fica a saber (os canais externos saem depois, como os outros avisos)
  insert into public.staff_notifications (staff_id, kind, severity, title, body, order_id)
  select r.profile_id, 'order_store', 'high',
         left('Encomenda ' || coalesce(v_o.order_number, v_o.id) || ' passou para a ' || v_loja, 120),
         left('Motivo: ' || v_motivo, 500), p_order_id
    from public.ops_recipients('new_order', p_store_id, false) r
   where r.profile_id is distinct from auth.uid();
end;
$$;
revoke all on function public.encomenda_passar_loja(text, text, text, boolean) from public, anon;
grant execute on function public.encomenda_passar_loja(text, text, text, boolean) to authenticated;

-- Passar para outra equipa: os avisos seguintes desta encomenda vão para a equipa escolhida (em vez das da função e
-- da loja). Sem equipa (null), volta às equipas automáticas.
create or replace function public.encomenda_passar_equipa(p_order_id text, p_team_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_o public.orders;
  v_equipa text;
  v_motivo text := left(nullif(btrim(p_motivo), ''), 300);
begin
  if not private.has_permission('manage_orders') then
    raise exception 'Sem permissão para mudar a equipa das encomendas.' using errcode = '42501';
  end if;
  if v_motivo is null then
    raise exception 'Escreva o motivo: fica no histórico da encomenda.' using errcode = '22023';
  end if;
  select * into v_o from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'Encomenda não encontrada.' using errcode = 'P0002';
  end if;
  if p_team_id is not null then
    select t.name into v_equipa from public.staff_teams t where t.id = p_team_id and t.active;
    if v_equipa is null then
      raise exception 'Essa equipa não existe ou está inactiva.' using errcode = '22023';
    end if;
  end if;
  if v_o.team_id is not distinct from p_team_id then
    raise exception 'A encomenda já está com essa equipa.' using errcode = '22023';
  end if;

  perform set_config('livraria.motivo', v_motivo, true);
  update public.orders set team_id = p_team_id, updated = now() where id = p_order_id;
  perform set_config('livraria.motivo', '', true);

  if p_team_id is not null then
    insert into public.staff_notifications (staff_id, kind, severity, title, body, order_id)
    select m.profile_id, 'order_team', 'high',
           left('Encomenda ' || coalesce(v_o.order_number, v_o.id) || ' passou para a equipa ' || v_equipa, 120),
           left('Motivo: ' || v_motivo, 500), p_order_id
      from public.staff_team_members m
      join public.profiles p on p.id = m.profile_id
     where m.team_id = p_team_id
       and (p.role = 'admin' or (p.role = 'manager' and p.permissions ->> 'manage_orders' = 'true'))
       and m.profile_id is distinct from auth.uid();
  end if;
end;
$$;
revoke all on function public.encomenda_passar_equipa(text, uuid, text) from public, anon;
grant execute on function public.encomenda_passar_equipa(text, uuid, text) to authenticated;

-- Uma nota da equipa no histórico (o porquê de uma decisão, o que o cliente disse ao telefone…).
create or replace function public.encomenda_anotar(p_order_id text, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_texto text := left(nullif(btrim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g')), ''), 600);
begin
  if not (private.has_permission('manage_orders') or private.has_permission('confirm_payments')) then
    raise exception 'Sem permissão para anotar encomendas.' using errcode = '42501';
  end if;
  if v_texto is null then
    raise exception 'Escreva a nota.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.orders o where o.id = p_order_id) then
    raise exception 'Encomenda não encontrada.' using errcode = 'P0002';
  end if;
  insert into public.order_events (order_id, actor_id, actor_nome, actor_tipo, tipo, resumo)
  values (p_order_id, auth.uid(),
          (select coalesce(nullif(btrim(p.name), ''), p.email) from public.profiles p where p.id = auth.uid()),
          'equipa', 'nota', v_texto);
end;
$$;
revoke all on function public.encomenda_anotar(text, text) from public, anon;
grant execute on function public.encomenda_anotar(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Os avisos de uma encomenda com equipa escolhida vão para essa equipa (a Edge Function chama isto em vez de
--    public.ops_recipients quando o aviso é de uma encomenda)
-- ---------------------------------------------------------------------------
create or replace function public.ops_recipients_da_encomenda(p_order_id text, p_duty text, p_store_id text default null, p_escalate boolean default false)
returns table (profile_id uuid, is_lead boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_team uuid;
begin
  select o.team_id into v_team from public.orders o where o.id = p_order_id;
  if v_team is not null then
    return query
      select m.profile_id, bool_or(m.is_lead)
        from public.staff_team_members m
        join public.profiles p on p.id = m.profile_id
        join public.staff_teams t on t.id = m.team_id and t.active
       where m.team_id = v_team
         and (p.role = 'admin' or (p.role = 'manager' and p.permissions ->> 'manage_orders' = 'true'))
         and (not p_escalate or m.is_lead)
       group by m.profile_id;
    if found then
      -- na escalada, também quem trata das urgências
      if p_escalate then
        return query select r.profile_id, r.is_lead from public.ops_recipients(p_duty, p_store_id, true) r;
      end if;
      return;
    end if;
  end if;
  return query select r.profile_id, r.is_lead from public.ops_recipients(p_duty, p_store_id, p_escalate) r;
end;
$$;
revoke all on function public.ops_recipients_da_encomenda(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.ops_recipients_da_encomenda(text, text, text, boolean) to service_role;
