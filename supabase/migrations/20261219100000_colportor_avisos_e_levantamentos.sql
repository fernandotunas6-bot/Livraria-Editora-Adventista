-- O colportor é avisado das guias e dos relatórios, e os relatórios de levantamento por colportor (pedido do dono a
-- 19/12: «configurar relatórios de levantamento por colportor … notificação em tempo real»).
--
-- 1. Avisos ao colportor (customer_notifications, tipo «colportagem»; o sinal em tempo real da conta e o push saem como
--    os das entregas):
--    - uma guia emitida para ele (entrega à consignação, devolução ou compra), no painel ou no KanGest da loja. A guia
--      automática de uma entrega feita não avisa: o aviso da entrega já diz tudo;
--    - o relatório da semana validado (com as vendas e a comissão) ou devolvido (com a razão).
-- 2. public.colporteur_levantamentos(colportor, desde, até): o relatório de levantamento de um colportor num período:
--    - os livros: levantados (guias de entrega), devolvidos, vendidos (relatórios validados), comprados, e em mão agora;
--    - as guias do período, com a loja;
--    - o dinheiro: o que entregou à livraria, o que a livraria lhe pagou, as comissões e os portes, e o saldo no início
--      e no fim;
--    - as encomendas do site que levantou numa loja para entregar ao cliente.
--    Lê-o a equipa que gere colportores, e o próprio colportor (sem colportor, é o da conta).
-- 3. public.colporteur_levantamentos_resumo(desde, até, loja): uma linha por colportor com os mesmos totais (só a
--    equipa), para o painel e para o Excel.
--
-- As datas contam em hora de Luanda. O período vai no máximo a 400 dias.
--
-- Reverter: drop das funções public.colporteur_levantamentos, public.colporteur_levantamentos_resumo,
-- private.colporteur_levantamentos_periodo, private.notify_colporteur_link, private.colporteur_documents_aviso e
-- private.colporteur_reports_aviso_ao_colportor, e dos gatilhos colporteur_documents_aviso e
-- colporteur_reports_aviso_ao_colportor.

-- ---------------------------------------------------------------------------------------------
-- 1. Avisos ao colportor
-- ---------------------------------------------------------------------------------------------
create or replace function private.notify_colporteur_link(p_colporteur uuid, p_title text, p_body text, p_href text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile uuid := (select profile_id from public.colporteurs where id = p_colporteur);
begin
  if v_profile is null then return; end if;
  insert into public.customer_notifications (customer_id, kind, title, body, href)
  values (v_profile, 'colportagem', left(p_title, 120), left(coalesce(nullif(btrim(p_body), ''), '—'), 500),
          -- só caminhos da área do colportor
          case when p_href ~ '^/colportor(\?[A-Za-z0-9_=&.-]*)?$' then p_href else '/colportor' end);
end;
$$;
revoke all on function private.notify_colporteur_link(uuid, text, text, text) from public, anon, authenticated;

-- private.kz (20261107200000): o valor em Kz com espaço nos milhares.

-- A guia é criada vazia e as linhas entram no fim (colporteur_issue_document): avisa quando as linhas chegam.
create or replace function private.colporteur_documents_aviso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qtd integer;
  v_loja text;
  v_livros text;
begin
  if jsonb_typeof(new.lines) is distinct from 'array' or jsonb_array_length(new.lines) = 0 then return new; end if;
  if jsonb_typeof(old.lines) = 'array' and jsonb_array_length(old.lines) > 0 then return new; end if;
  -- a guia automática de uma entrega feita (20261108220000): o aviso da entrega já disse tudo
  if new.kind = 'devolucao' and new.notes like 'Entregue ao cliente na encomenda %' then return new; end if;
  select coalesce(sum((l ->> 'qty')::int), 0) into v_qtd from jsonb_array_elements(new.lines) l;
  v_loja := (select s.name from public.physical_stores s where s.id = new.store_id);
  v_livros := v_qtd || case when v_qtd = 1 then ' livro' else ' livros' end;
  begin
    if new.kind = 'entrega' then
      perform private.notify_colporteur_link(new.colporteur_id, 'Guia ' || new.number || ': ' || v_livros || ' à consignação',
        'Recebeu ' || v_livros || ' (' || private.kz(new.total_value) || ')' || coalesce(' da ' || v_loja, '')
          || '. Já estão em «Os meus livros», prontos a vender.', '/colportor?tab=livros');
    elsif new.kind = 'devolucao' then
      perform private.notify_colporteur_link(new.colporteur_id, 'Devolução ' || new.number || ': ' || v_livros,
        'Devolveu ' || v_livros || ' (' || private.kz(new.total_value) || ')' || coalesce(' à ' || v_loja, '')
          || '. Saem dos seus livros e da sua conta corrente.', '/colportor?tab=levantamentos');
    else
      perform private.notify_colporteur_link(new.colporteur_id, 'Compra ' || new.number || ': ' || v_livros,
        'Comprou ' || v_livros || ' por ' || private.kz(new.amount) || ' (desconto de ' || private.kz(new.discount_value) || ').',
        '/colportor?tab=levantamentos');
    end if;
  exception when others then
    -- um aviso que falha nunca desfaz a guia
    raise warning 'Aviso da guia %: %', new.number, sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function private.colporteur_documents_aviso() from public, anon, authenticated;

drop trigger if exists colporteur_documents_aviso on public.colporteur_documents;
create trigger colporteur_documents_aviso
  after update of lines on public.colporteur_documents
  for each row execute function private.colporteur_documents_aviso();

create or replace function private.colporteur_reports_aviso_ao_colportor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_semana text := to_char(new.week_start, 'DD/MM');
begin
  if new.status is not distinct from old.status then return new; end if;
  begin
    if new.status = 'validado' then
      perform private.notify_colporteur_link(new.colporteur_id, 'Relatório da semana de ' || v_semana || ' validado',
        case when coalesce(new.sales_value, 0) > 0
          then 'Vendas de ' || private.kz(new.sales_value) || ', comissão de ' || private.kz(new.commission_value) || ' na sua conta.'
          else 'A livraria validou o seu relatório. Obrigado pelo trabalho desta semana.' end,
        '/colportor?tab=historico');
    elsif new.status = 'devolvido' then
      perform private.notify_colporteur_link(new.colporteur_id, 'Relatório da semana de ' || v_semana || ' devolvido',
        coalesce(nullif(btrim(new.return_reason), ''), 'A equipa pede uma correcção.') || ' Corrija e envie outra vez.',
        '/colportor?tab=relatorio&semana=' || to_char(new.week_start, 'YYYY-MM-DD'));
    end if;
  exception when others then
    raise warning 'Aviso do relatório %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;
revoke all on function private.colporteur_reports_aviso_ao_colportor() from public, anon, authenticated;

drop trigger if exists colporteur_reports_aviso_ao_colportor on public.colporteur_reports;
create trigger colporteur_reports_aviso_ao_colportor
  after update of status on public.colporteur_reports
  for each row execute function private.colporteur_reports_aviso_ao_colportor();

-- ---------------------------------------------------------------------------------------------
-- 2. O relatório de levantamento de um colportor
-- ---------------------------------------------------------------------------------------------
-- O período por omissão: do dia 1 do mês até hoje, em Luanda. Recusa o período ao contrário ou acima de 400 dias.
create or replace function private.colporteur_levantamentos_periodo(p_desde date, p_ate date)
returns table (desde date, ate date)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_hoje date := (now() at time zone 'Africa/Luanda')::date;
begin
  ate := coalesce(p_ate, v_hoje);
  desde := coalesce(p_desde, date_trunc('month', ate)::date);
  if desde > ate then raise exception 'O início do período é depois do fim.'; end if;
  if ate - desde > 400 then raise exception 'Escolha um período até 400 dias.'; end if;
  return next;
end;
$$;
revoke all on function private.colporteur_levantamentos_periodo(date, date) from public, anon, authenticated;

create or replace function public.colporteur_levantamentos(p_colporteur uuid default null, p_desde date default null, p_ate date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.colporteurs;
  v_desde date;
  v_ate date;
  v_ini timestamptz;
  v_fim timestamptz;
  v_livros jsonb;
  v_guias jsonb;
  v_mov jsonb;
  v_encomendas jsonb;
  v_dinheiro jsonb;
  v_totais jsonb;
begin
  if p_colporteur is null then
    select * into v_c from public.colporteurs where profile_id = (select auth.uid()) limit 1;
    if v_c.id is null then raise exception 'Esta conta não é de um colportor.'; end if;
  else
    select * into v_c from public.colporteurs where id = p_colporteur;
    if v_c.id is null then raise exception 'Colportor não encontrado.'; end if;
    if not (private.can_manage_colporteurs() or v_c.profile_id = (select auth.uid())) then
      raise exception 'Sem permissão para ver os levantamentos deste colportor.';
    end if;
  end if;
  select p.desde, p.ate into v_desde, v_ate from private.colporteur_levantamentos_periodo(p_desde, p_ate) p;
  v_ini := (v_desde::timestamp) at time zone 'Africa/Luanda';
  v_fim := ((v_ate + 1)::timestamp) at time zone 'Africa/Luanda';

  -- os livros: o que mexeu no período e o que tem em mão agora
  with mov as (
    select m.book_id,
           sum(m.qty) filter (where m.kind = 'entrega' and m.created >= v_ini and m.created < v_fim) as levantados,
           -sum(m.qty) filter (where m.kind = 'devolucao' and m.created >= v_ini and m.created < v_fim) as devolvidos,
           -sum(m.qty) filter (where m.kind = 'venda' and m.created >= v_ini and m.created < v_fim) as vendidos,
           sum(m.qty) filter (where m.kind = 'ajuste' and m.created >= v_ini and m.created < v_fim) as ajustes,
           sum(m.qty) as em_mao
      from public.colporteur_stock_moves m
     where m.colporteur_id = v_c.id
     group by m.book_id
  ), compras as (
    select l ->> 'book_id' as book_id, sum((l ->> 'qty')::int) as comprados
      from public.colporteur_documents d, jsonb_array_elements(d.lines) l
     where d.colporteur_id = v_c.id and d.kind = 'compra' and d.created >= v_ini and d.created < v_fim
     group by 1
  ), juntos as (
    select coalesce(mov.book_id, compras.book_id) as book_id,
           coalesce(mov.levantados, 0) as levantados, coalesce(mov.devolvidos, 0) as devolvidos,
           coalesce(mov.vendidos, 0) as vendidos, coalesce(mov.ajustes, 0) as ajustes,
           coalesce(compras.comprados, 0) as comprados, coalesce(mov.em_mao, 0) as em_mao
      from mov full join compras on compras.book_id = mov.book_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'book_id', j.book_id, 'title', coalesce(b.title, j.book_id), 'book_code', coalesce(b.book_code, ''),
           'price', round(coalesce(b.price, 0)::numeric, 2),
           'levantados', j.levantados, 'devolvidos', j.devolvidos, 'vendidos', j.vendidos, 'comprados', j.comprados,
           'ajustes', j.ajustes, 'em_mao', j.em_mao, 'valor_em_mao', round(j.em_mao * coalesce(b.price, 0)::numeric, 2)
         ) order by coalesce(b.title, j.book_id)), '[]'::jsonb)
    into v_livros
    from juntos j left join public.stock_books b on b.id = j.book_id
   where j.levantados <> 0 or j.devolvidos <> 0 or j.vendidos <> 0 or j.comprados <> 0 or j.ajustes <> 0 or j.em_mao <> 0;

  -- as guias do período
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id, 'number', d.number, 'kind', d.kind, 'created', d.created,
           'store', (select s.name from public.physical_stores s where s.id = d.store_id),
           'qtd', (select coalesce(sum((l ->> 'qty')::int), 0) from jsonb_array_elements(d.lines) l),
           'total_value', d.total_value, 'discount_value', d.discount_value, 'amount', d.amount, 'notes', d.notes
         ) order by d.created desc), '[]'::jsonb)
    into v_guias
    from public.colporteur_documents d
   where d.colporteur_id = v_c.id and d.created >= v_ini and d.created < v_fim;

  -- o dinheiro: os movimentos da conta do período e o saldo antes e depois
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'entry_date', l.entry_date, 'kind', l.kind, 'amount', l.amount, 'description', l.description,
           'method', l.method, 'reference', l.reference, 'order_id', l.order_id
         ) order by l.entry_date desc, l.id desc), '[]'::jsonb)
    into v_mov
    from public.colporteur_ledger l
   where l.colporteur_id = v_c.id and l.entry_date between v_desde and v_ate;

  select jsonb_build_object(
           'saldo_inicio', coalesce(sum(l.amount) filter (where l.entry_date < v_desde), 0),
           'saldo_fim', coalesce(sum(l.amount) filter (where l.entry_date <= v_ate), 0),
           'entregue', coalesce(-sum(l.amount) filter (where l.kind = 'pagamento_recebido' and l.entry_date between v_desde and v_ate), 0),
           'pago_ao_colportor', coalesce(sum(l.amount) filter (where l.kind = 'pagamento_feito' and l.entry_date between v_desde and v_ate), 0),
           'comissoes', coalesce(-sum(l.amount) filter (where l.kind = 'comissao' and l.entry_date between v_desde and v_ate), 0),
           'portes', coalesce(-sum(l.amount) filter (where l.kind = 'taxa_entrega' and l.entry_date between v_desde and v_ate), 0),
           'levantado_valor', coalesce(sum(l.amount) filter (where l.kind = 'entrega' and l.entry_date between v_desde and v_ate), 0),
           'devolvido_valor', coalesce(-sum(l.amount) filter (where l.kind = 'devolucao' and l.entry_date between v_desde and v_ate), 0),
           'compras_valor', coalesce(sum(l.amount) filter (where l.kind = 'compra' and l.entry_date between v_desde and v_ate), 0),
           'ajustes', coalesce(sum(l.amount) filter (where l.kind = 'ajuste' and l.entry_date between v_desde and v_ate), 0)
         )
    into v_dinheiro
    from public.colporteur_ledger l
   where l.colporteur_id = v_c.id;

  -- as encomendas do site que levantou numa loja (ou que lhe foram entregues na loja) no período
  select coalesce(jsonb_agg(jsonb_build_object(
           'delivery_id', d.id, 'order_id', d.order_id, 'order_number', coalesce(nullif(o.order_number, ''), o.id),
           'store', (select s.name from public.physical_stores s where s.id = d.pickup_store_id),
           'picked_up_at', d.picked_up_at, 'delivered_at', d.delivered_at, 'status', d.status, 'fee', d.fee,
           'source', d.source
         ) order by coalesce(d.picked_up_at, d.delivered_at) desc), '[]'::jsonb)
    into v_encomendas
    from public.colporteur_deliveries d
    join public.orders o on o.id = d.order_id
   where d.colporteur_id = v_c.id and d.source = 'loja' and d.picked_up_at is not null
     and d.picked_up_at >= v_ini and d.picked_up_at < v_fim;

  select jsonb_build_object(
           'levantados', coalesce(sum((x ->> 'levantados')::int), 0),
           'devolvidos', coalesce(sum((x ->> 'devolvidos')::int), 0),
           'vendidos', coalesce(sum((x ->> 'vendidos')::int), 0),
           'comprados', coalesce(sum((x ->> 'comprados')::int), 0),
           'em_mao', coalesce(sum((x ->> 'em_mao')::int), 0),
           'valor_em_mao', coalesce(sum((x ->> 'valor_em_mao')::numeric), 0),
           'guias', jsonb_array_length(v_guias),
           'encomendas', jsonb_array_length(v_encomendas)
         )
    into v_totais
    from jsonb_array_elements(v_livros) x;

  return jsonb_build_object(
    'colportor', jsonb_build_object('id', v_c.id, 'code', v_c.code, 'name', v_c.full_name, 'status', v_c.status,
      'store', (select s.name from public.physical_stores s where s.id = v_c.store_id)),
    'periodo', jsonb_build_object('desde', v_desde, 'ate', v_ate),
    'totais', v_totais, 'livros', v_livros, 'guias', v_guias, 'dinheiro', v_dinheiro || jsonb_build_object('movimentos', v_mov),
    'encomendas', v_encomendas
  );
end;
$$;
revoke all on function public.colporteur_levantamentos(uuid, date, date) from public, anon;
grant execute on function public.colporteur_levantamentos(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Uma linha por colportor (só a equipa)
-- ---------------------------------------------------------------------------------------------
create or replace function public.colporteur_levantamentos_resumo(p_desde date default null, p_ate date default null, p_store text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_desde date;
  v_ate date;
  v_ini timestamptz;
  v_fim timestamptz;
  v_linhas jsonb;
begin
  if not private.can_manage_colporteurs() then raise exception 'Sem permissão.'; end if;
  select p.desde, p.ate into v_desde, v_ate from private.colporteur_levantamentos_periodo(p_desde, p_ate) p;
  v_ini := (v_desde::timestamp) at time zone 'Africa/Luanda';
  v_fim := ((v_ate + 1)::timestamp) at time zone 'Africa/Luanda';

  with c as (
    select c.* from public.colporteurs c
     where c.status in ('activo', 'suspenso', 'inactivo')
       and (nullif(p_store, '') is null or c.store_id = p_store)
  ), mov as (
    select m.colporteur_id,
           coalesce(sum(m.qty) filter (where m.kind = 'entrega' and m.created >= v_ini and m.created < v_fim), 0) as levantados,
           coalesce(-sum(m.qty) filter (where m.kind = 'devolucao' and m.created >= v_ini and m.created < v_fim), 0) as devolvidos,
           coalesce(-sum(m.qty) filter (where m.kind = 'venda' and m.created >= v_ini and m.created < v_fim), 0) as vendidos,
           coalesce(sum(m.qty), 0) as em_mao,
           coalesce(sum(m.qty * coalesce(b.price, 0)::numeric), 0) as valor_em_mao
      from public.colporteur_stock_moves m
      left join public.stock_books b on b.id = m.book_id
     where m.colporteur_id in (select id from c)
     group by m.colporteur_id
  ), din as (
    select l.colporteur_id,
           coalesce(sum(l.amount) filter (where l.kind = 'entrega' and l.entry_date between v_desde and v_ate), 0) as levantado_valor,
           coalesce(-sum(l.amount) filter (where l.kind = 'pagamento_recebido' and l.entry_date between v_desde and v_ate), 0) as entregue,
           coalesce(-sum(l.amount) filter (where l.kind = 'comissao' and l.entry_date between v_desde and v_ate), 0) as comissoes,
           coalesce(sum(l.amount) filter (where l.entry_date <= v_ate), 0) as saldo
      from public.colporteur_ledger l
     where l.colporteur_id in (select id from c)
     group by l.colporteur_id
  ), enc as (
    select d.colporteur_id, count(*) as encomendas
      from public.colporteur_deliveries d
     where d.colporteur_id in (select id from c) and d.source = 'loja' and d.picked_up_at >= v_ini and d.picked_up_at < v_fim
     group by d.colporteur_id
  ), gui as (
    select d.colporteur_id, count(*) as guias
      from public.colporteur_documents d
     where d.colporteur_id in (select id from c) and d.created >= v_ini and d.created < v_fim
     group by d.colporteur_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'colporteur_id', c.id, 'code', c.code, 'name', c.full_name, 'status', c.status,
           'store', (select s.name from public.physical_stores s where s.id = c.store_id),
           'guias', coalesce(gui.guias, 0),
           'levantados', coalesce(mov.levantados, 0), 'devolvidos', coalesce(mov.devolvidos, 0),
           'vendidos', coalesce(mov.vendidos, 0), 'em_mao', coalesce(mov.em_mao, 0),
           'valor_em_mao', round(coalesce(mov.valor_em_mao, 0), 2),
           'levantado_valor', coalesce(din.levantado_valor, 0), 'entregue', coalesce(din.entregue, 0),
           'comissoes', coalesce(din.comissoes, 0), 'saldo', coalesce(din.saldo, 0),
           'encomendas', coalesce(enc.encomendas, 0)
         ) order by c.full_name), '[]'::jsonb)
    into v_linhas
    from c
    left join mov on mov.colporteur_id = c.id
    left join din on din.colporteur_id = c.id
    left join enc on enc.colporteur_id = c.id
    left join gui on gui.colporteur_id = c.id
   where c.status = 'activo' or coalesce(mov.em_mao, 0) <> 0 or coalesce(din.saldo, 0) <> 0 or coalesce(gui.guias, 0) > 0;

  return jsonb_build_object('periodo', jsonb_build_object('desde', v_desde, 'ate', v_ate), 'linhas', v_linhas);
end;
$$;
revoke all on function public.colporteur_levantamentos_resumo(date, date, text) from public, anon;
grant execute on function public.colporteur_levantamentos_resumo(date, date, text) to authenticated;
