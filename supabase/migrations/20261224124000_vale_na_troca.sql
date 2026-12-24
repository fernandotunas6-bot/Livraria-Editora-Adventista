-- Trocar um livro numa encomenda paga em parte com um vale (docs/CLIENTE-DA-CASA.md).
--
-- O vale está descontado no preço de cada livro (items[].vale). A troca punha o livro novo ao preço inteiro: o cliente perdia o
-- desconto daquele livro, e a encomenda continuava a dizer que o vale tinha sido usado por inteiro. Agora o livro novo leva o mesmo
-- desconto (até ao que o preço dele aguenta), a diferença mostrada antes de confirmar é a certa, e a compra tem de continuar a
-- chegar ao mínimo do vale. Sem vale, nada muda.
--
-- Reverter: repor as duas funções de 20261202200000; drop de private.vale_no_preco e private.encomenda_antes_do_vale.

-- O desconto por unidade que cabe num livro: como em private.vale_nos_itens, nenhum fica abaixo de 1 Kz.
create or replace function private.vale_no_preco(p_vale numeric, p_preco numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$ select least(greatest(coalesce(p_vale, 0), 0), greatest(floor(coalesce(p_preco, 0)) - 1, 0)); $$;
revoke all on function private.vale_no_preco(numeric, numeric) from public, anon, authenticated;

-- O que os livros de uma encomenda valem sem o vale: é o que conta para o mínimo.
create or replace function private.encomenda_antes_do_vale(p_items jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum((coalesce((x ->> 'price')::numeric, 0) + coalesce((x ->> 'vale')::numeric, 0)) * coalesce((x ->> 'quantity')::numeric, 1)), 0)
    from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) x;
$$;
revoke all on function private.encomenda_antes_do_vale(jsonb) from public, anon, authenticated;

create or replace function public.encomenda_sugestoes_troca(p_order_id text, p_book_id text)
returns table (id text, title text, author text, cover text, price numeric, stock numeric, diferenca numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_o public.orders;
  v_item jsonb;
  v_antigo public.stock_books;
  v_qtd numeric;
  v_preco numeric;
  v_vale numeric;
  v_minimo numeric := 0;
  v_resto numeric := 0;
begin
  select * into v_o from public.orders o where o.id = p_order_id;
  if not found or not (v_o.customer_id = auth.uid() or private.has_permission('manage_orders')) then
    raise exception 'Encomenda não encontrada.' using errcode = 'P0002';
  end if;
  select e.it into v_item from jsonb_array_elements(coalesce(v_o.items, '[]'::jsonb)) as e(it)
   where e.it ->> 'book_id' = p_book_id and coalesce(e.it ->> 'variant', '') = '' limit 1;
  if v_item is null then
    raise exception 'Esse livro não está nesta encomenda.' using errcode = 'P0002';
  end if;
  select * into v_antigo from public.stock_books b where b.id = p_book_id;
  v_qtd := greatest(coalesce((v_item ->> 'quantity')::numeric, 1), 1);
  v_preco := coalesce((v_item ->> 'price')::numeric, 0);
  -- com um vale: o livro novo leva o mesmo desconto, e a compra continua a chegar ao mínimo do vale
  v_vale := coalesce((v_item ->> 'vale')::numeric, 0);
  if v_o.vale_id is not null then
    select v.minimo into v_minimo from public.vales v where v.id = v_o.vale_id;
    v_resto := private.encomenda_antes_do_vale(v_o.items) - (v_preco + v_vale) * v_qtd;
  end if;
  return query
    select b.id, b.title, b.author, coalesce(nullif(b.cover_image, ''), b.cover), round(public.effective_price(b)::numeric, 2),
           coalesce(b.stock, 0)::numeric, round((public.effective_price(b)::numeric - private.vale_no_preco(v_vale, public.effective_price(b)::numeric) - v_preco) * v_qtd, 2)
      from public.stock_books b
     where b.id <> p_book_id
       and b.active is not false
       and coalesce(b.digital, false) = coalesce(v_antigo.digital, false)
       and coalesce(b.stock, 0) >= v_qtd
       and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0)
       and public.effective_price(b) > 0
       and v_resto + public.effective_price(b)::numeric * v_qtd >= coalesce(v_minimo, 0)
       and v_antigo.id is not null and private.encomenda_mesma_categoria(v_antigo, b)
     order by abs(public.effective_price(b)::numeric - v_preco - v_vale), b.sales_count desc nulls last, b.title
     limit 12;
end;
$$;
revoke all on function public.encomenda_sugestoes_troca(text, text) from public, anon;
grant execute on function public.encomenda_sugestoes_troca(text, text) to authenticated;

create or replace function public.encomenda_cliente_trocar(p_order_id text, p_book_antigo text, p_book_novo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_o public.orders;
  v_bloqueio text;
  v_pos integer;
  v_item jsonb;
  v_antigo public.stock_books;
  v_novo public.stock_books;
  v_qtd numeric;
  v_preco_antigo numeric;
  v_preco numeric;
  v_items jsonb;
  v_total numeric;
  v_vale_antigo numeric;
  v_vale numeric;
  v_perdido numeric;
  v_minimo numeric;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para trocar um livro.' using errcode = '42501';
  end if;
  select * into v_o from public.orders o where o.id = p_order_id for update;
  if not found or v_o.customer_id is distinct from auth.uid() then
    raise exception 'Encomenda não encontrada.' using errcode = 'P0002';
  end if;
  v_bloqueio := private.encomenda_cliente_bloqueio(v_o, true);
  if v_bloqueio is not null then
    raise exception '%', v_bloqueio using errcode = 'P0001';
  end if;
  if exists (select 1 from public.kangest_fila f where f.order_id = p_order_id and f.accao = 'ne' and f.estado = 'feito')
     and not exists (select 1 from public.kangest_fila f where f.order_id = p_order_id and f.accao = 'anular' and f.estado = 'feito') then
    raise exception 'A loja já registou esta encomenda: para trocar um livro, fale connosco.' using errcode = 'P0001';
  end if;

  select e.pos - 1, e.it into v_pos, v_item
    from jsonb_array_elements(coalesce(v_o.items, '[]'::jsonb)) with ordinality as e(it, pos)
   where e.it ->> 'book_id' = p_book_antigo and coalesce(e.it ->> 'variant', '') = ''
   limit 1;
  if v_item is null then
    raise exception 'Esse livro não está nesta encomenda.' using errcode = 'P0001';
  end if;
  v_qtd := greatest(coalesce((v_item ->> 'quantity')::numeric, 1), 1);
  v_preco_antigo := coalesce((v_item ->> 'price')::numeric, 0);

  select * into v_antigo from public.stock_books b where b.id = p_book_antigo;
  select * into v_novo from public.stock_books b where b.id = p_book_novo for update;
  if v_novo.id is null or v_novo.id = p_book_antigo or v_novo.active is false then
    raise exception 'Esse livro não está à venda.' using errcode = 'P0001';
  end if;
  if v_novo.versions is not null and jsonb_typeof(v_novo.versions) = 'array' and jsonb_array_length(v_novo.versions) > 0 then
    raise exception 'Esse livro tem várias edições: escolha-o na loja, numa encomenda nova.' using errcode = 'P0001';
  end if;
  if coalesce(v_novo.digital, false) <> coalesce(v_antigo.digital, false) or v_antigo.id is null
     or not private.encomenda_mesma_categoria(v_antigo, v_novo) then
    raise exception 'A troca é por um livro da mesma categoria.' using errcode = 'P0001';
  end if;
  if coalesce(v_novo.stock, 0) < v_qtd then
    raise exception 'Já não há «%» que chegue: escolha outro.', v_novo.title using errcode = 'P0001';
  end if;
  v_preco := round(public.effective_price(v_novo)::numeric, 2);
  if coalesce(v_preco, 0) <= 0 then
    raise exception 'Esse livro não tem preço.' using errcode = 'P0001';
  end if;

  -- o vale da casa: o livro novo leva o desconto que o antigo levava, até ao que o preço dele aguenta
  v_vale_antigo := coalesce((v_item ->> 'vale')::numeric, 0);
  v_vale := private.vale_no_preco(v_vale_antigo, v_preco);
  v_perdido := (v_vale_antigo - v_vale) * v_qtd;
  if v_o.vale_id is not null then
    select v.minimo into v_minimo from public.vales v where v.id = v_o.vale_id;
    if private.encomenda_antes_do_vale(v_o.items) + (v_preco - v_preco_antigo - v_vale_antigo) * v_qtd < coalesce(v_minimo, 0) then
      raise exception 'O vale que usou é para compras a partir de %. Escolha um livro com que a encomenda lá chegue.', private.kz(v_minimo) using errcode = 'P0001';
    end if;
  end if;

  -- o stock: o antigo volta, o novo sai (o mesmo que o place_order e o cancelamento fazem)
  if not coalesce(v_antigo.digital, false) then
    update public.stock_books set stock = coalesce(stock, 0) + v_qtd, sales_count = greatest(coalesce(sales_count, 0) - v_qtd, 0) where id = p_book_antigo;
    update public.stock_books set stock = coalesce(stock, 0) - v_qtd, sales_count = coalesce(sales_count, 0) + v_qtd where id = p_book_novo;
  end if;

  v_items := jsonb_set(v_o.items, array[v_pos::text], jsonb_strip_nulls(jsonb_build_object(
    'book_id', v_novo.id, 'title', v_novo.title, 'book_code', coalesce(v_novo.book_code, ''),
    'product_type', coalesce(v_novo.product_type, 'livro'),
    'quantity', v_qtd, 'price', v_preco - v_vale, 'vale', case when v_vale > 0 then v_vale end, 'list_price', round(coalesce(v_novo.price, v_preco)::numeric, 2),
    'digital', case when coalesce(v_novo.digital, false) then true end,
    'troca_de', v_item ->> 'title')));
  v_total := round(coalesce(v_o.total, 0) - v_preco_antigo * v_qtd + (v_preco - v_vale) * v_qtd, 2);

  perform set_config('livraria.motivo', left('Troca pedida pelo cliente: «' || coalesce(v_item ->> 'title', 'livro') || '» por «' || v_novo.title || '»', 300), true);
  update public.orders o set items = v_items, total = v_total, updated = now(),
         vale_valor = case when v_perdido > 0 then nullif(o.vale_valor - v_perdido, 0) else o.vale_valor end where o.id = p_order_id;
  if v_perdido > 0 and v_o.vale_id is not null then
    update public.vales v set usado_valor = v.usado_valor - v_perdido where v.id = v_o.vale_id and v.order_id = p_order_id;
  end if;
  perform set_config('livraria.motivo', '', true);
  perform private.encomenda_avisar_mudanca(v_o, 'Trocou «' || coalesce(v_item ->> 'title', 'livro') || '» por «' || v_novo.title
    || '». Total: ' || private.encomenda_kz(v_o.total) || ' → ' || private.encomenda_kz(v_total) || '.');
  return jsonb_build_object('ok', true, 'total', v_total, 'diferenca', v_total - coalesce(v_o.total, 0), 'titulo', v_novo.title);
end;
$$;
revoke all on function public.encomenda_cliente_trocar(text, text, text) from public, anon;
grant execute on function public.encomenda_cliente_trocar(text, text, text) to authenticated;
