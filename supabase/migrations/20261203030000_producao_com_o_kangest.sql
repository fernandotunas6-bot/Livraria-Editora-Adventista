-- A tiragem de uma ordem de produção e o KanGest (2026-12-03).
--
-- production_complete (20261108191000) somava a tiragem ao stock do produto no site (stock_books.stock). Desde o
-- KanGest (20261119120000 e seguintes), o stock de um produto ligado ao KanGest (stock_books.kigest_ref) é o das
-- lojas: kangest_recalcular_stock volta a escrevê-lo a partir delas a cada sincronização, e a tiragem somada à mão
-- desaparecia na seguinte, sem ninguém dar por isso.
--
-- Agora, ao concluir:
-- - um produto ligado ao KanGest pede a loja que recebe a tiragem. O stock do site não muda: a equipa dessa loja é
--   avisada (o aviso «production_receipt», a quem prepara as encomendas) para registar a entrada no KanGest, e o
--   stock chega ao site pela sincronização de sempre. A ordem guarda a loja e received_via = 'kangest';
-- - um produto sem KanGest fica como antes (a tiragem soma-se ao stock do site, com o motivo «produção»), com
--   received_via = 'site'.
--
-- Reverter: drop function public.production_complete(uuid, integer, text) e repor a de 20261108191000; repor
-- private.production_order_before_save de 20261108191000; alter table public.production_orders drop column
-- received_store_id, drop column received_via; tirar 'production_receipt' da regra dos avisos da equipa.

select private.check_list_add('public.staff_notifications', 'staff_notifications_kind_check', 'kind', array['production_receipt']);

alter table public.production_orders
  add column if not exists received_store_id text references public.physical_stores (id) on delete set null,
  add column if not exists received_via text check (received_via is null or received_via in ('site', 'kangest'));
create index if not exists production_orders_received_store_idx on public.production_orders (received_store_id);
comment on column public.production_orders.received_store_id is 'A loja que recebeu a tiragem (produtos do KanGest: a entrada regista-se no KanGest dela).';
comment on column public.production_orders.received_via is 'Como a tiragem entrou no stock: site (somada ao stock do site) ou kangest (pela entrada no KanGest da loja).';

-- As colunas da conclusão só as escreve a função.
create or replace function private.production_order_before_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.title := btrim(coalesce(new.title, ''));
  new.notes := coalesce(new.notes, '');
  new.book_id := nullif(btrim(coalesce(new.book_id, '')), '');
  if tg_op = 'INSERT' then
    new.code := private.formata_codigo('PRD-', private.codigo_seguinte('PRD-'));
    new.created := now();
    new.created_by := coalesce(new.created_by, auth.uid());
    -- Concluir e cancelar são pela função (o stock e o registo vão com eles).
    if new.status in ('concluida', 'cancelada') then
      raise exception 'Uma ordem nova começa planeada ou em curso.';
    end if;
    new.completed_at := null;
    new.completed_by := null;
    new.received_quantity := null;
    new.received_store_id := null;
    new.received_via := null;
    new.cancelled_at := null;
  else
    new.code := old.code;
    new.created := old.created;
    new.created_by := old.created_by;
    if coalesce(current_setting('livraria.producao_funcao', true), '') <> '1' then
      new.received_store_id := old.received_store_id;
      new.received_via := old.received_via;
    end if;
    -- Fechada (concluída ou cancelada): só as notas mudam.
    if old.status in ('concluida', 'cancelada') then
      if (to_jsonb(new) - array['notes', 'updated']) is distinct from (to_jsonb(old) - array['notes', 'updated'])
         and coalesce(current_setting('livraria.producao_funcao', true), '') <> '1' then
        raise exception 'A ordem % já está %: só as notas mudam.', old.code,
          case old.status when 'concluida' then 'concluída' else 'cancelada' end;
      end if;
    elsif new.status in ('concluida', 'cancelada')
          and coalesce(current_setting('livraria.producao_funcao', true), '') <> '1' then
      raise exception 'Concluir ou cancelar uma ordem é pelos botões (a tiragem entra no stock ao concluir).';
    end if;
  end if;
  new.updated := now();
  return new;
end;
$$;
revoke all on function private.production_order_before_save() from public, anon, authenticated;

drop function if exists public.production_complete(uuid, integer);
create or replace function public.production_complete(p_order_id uuid, p_received integer default null, p_store_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.production_orders;
  v_qty integer;
  v_falta text;
  v_stock integer;
  v_ref text;
  v_titulo text;
  v_loja text;
begin
  if not private.has_permission('manage_production') then
    raise exception 'Sem permissão para concluir ordens de produção.' using errcode = '42501';
  end if;
  select * into v_order from public.production_orders where id = p_order_id for update;
  if not found then raise exception 'Ordem de produção não encontrada.'; end if;
  if v_order.status = 'concluida' then raise exception 'A ordem % já foi concluída.', v_order.code; end if;
  if v_order.status = 'cancelada' then raise exception 'A ordem % está cancelada.', v_order.code; end if;
  if v_order.book_id is null then
    raise exception 'Ligue a ordem % a um produto do catálogo antes de concluir: é aí que a tiragem entra no stock.', v_order.code;
  end if;
  select string_agg(s.name, ', ' order by s.position) into v_falta
  from public.production_stages s
  where s.order_id = p_order_id and s.status not in ('concluida', 'nao_aplica');
  if v_falta is not null then
    raise exception 'Faltam etapas por concluir: %.', v_falta;
  end if;
  v_qty := coalesce(p_received, v_order.quantity);
  if v_qty < 0 or v_qty > 1000000 then raise exception 'Quantidade recebida inválida.'; end if;

  select nullif(btrim(coalesce(b.kigest_ref, '')), ''), b.title into v_ref, v_titulo
    from public.stock_books b where b.id = v_order.book_id;
  if not found then raise exception 'O produto da ordem já não existe no catálogo.'; end if;

  perform set_config('livraria.producao_funcao', '1', true);

  -- Um produto do KanGest: o stock é o das lojas. A loja que recebe regista a entrada no KanGest dela.
  if v_ref is not null then
    if p_store_id is null then
      raise exception 'Escolha a loja que recebe a tiragem: o stock de «%» é o do KanGest das lojas.', v_titulo;
    end if;
    select s.name into v_loja from public.physical_stores s where s.id = p_store_id;
    if v_loja is null then raise exception 'Loja desconhecida.'; end if;
    update public.production_orders
    set status = 'concluida', received_quantity = v_qty, completed_at = now(), completed_by = auth.uid(),
        received_store_id = p_store_id, received_via = 'kangest',
        start_date = coalesce(start_date, (now() at time zone 'Africa/Luanda')::date)
    where id = p_order_id;
    perform set_config('livraria.producao_funcao', '', true);
    -- um aviso que falhe não desfaz a conclusão: a ordem diz para onde foi
    begin
      perform private.notify_staff('preparation', p_store_id, 'production_receipt',
        left('Tiragem da Editora: receber ' || v_qty || ' × ' || v_titulo, 120),
        left('Ordem ' || v_order.code || '. Registe no KanGest da loja a entrada de ' || v_qty || ' exemplares (referência '
             || v_ref || '). O stock do site actualiza-se sozinho a seguir.', 500));
    exception when others then
      raise warning 'Produção: o aviso da ordem % à loja falhou (%).', v_order.code, sqlerrm;
    end;
    return jsonb_build_object('code', v_order.code, 'received', v_qty, 'stock', null, 'kangest', true,
                              'loja', v_loja, 'referencia', v_ref);
  end if;

  -- Sem KanGest: a tiragem soma-se ao stock do site, com o motivo «produção» e o código da ordem no histórico.
  perform set_config('app.stock_reason', 'producao', true);
  perform set_config('app.stock_ref', v_order.code, true);
  update public.stock_books set stock = coalesce(stock, 0) + v_qty
  where id = v_order.book_id
  returning stock into v_stock;

  update public.production_orders
  set status = 'concluida', received_quantity = v_qty, completed_at = now(), completed_by = auth.uid(),
      received_store_id = p_store_id, received_via = 'site',
      start_date = coalesce(start_date, (now() at time zone 'Africa/Luanda')::date)
  where id = p_order_id;
  perform set_config('livraria.producao_funcao', '', true);
  perform set_config('app.stock_reason', '', true);
  perform set_config('app.stock_ref', '', true);

  return jsonb_build_object('code', v_order.code, 'received', v_qty, 'stock', v_stock, 'kangest', false);
end;
$$;
revoke all on function public.production_complete(uuid, integer, text) from public, anon;
grant execute on function public.production_complete(uuid, integer, text) to authenticated;
