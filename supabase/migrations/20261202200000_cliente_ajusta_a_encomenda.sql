-- O cliente ajusta a sua encomenda (pedido do dono a 2/12: «permita que o cliente possa reabrir para melhor ajustar ou
-- mudar certas coisas como o modo de pagamento ou dados de entrega como localização, número, ou anular; e se clicar em
-- anular, deve pedir a senha e trocar por um outro livro sugerível semelhante ou da mesma categoria»).
--
-- Decisões do dono (2/12):
--   - o cliente ajusta até a loja começar a preparar (entrega «Recebida» ou «Confirmada»);
--   - anular pede a senha da conta (na Edge Function, rota /order/cancel: a senha confere-se no Auth);
--   - a troca é por qualquer livro da mesma categoria; a diferença paga-se na entrega (ou devolve-se: com pagamento já
--     registado, a troca e a devolução fazem-se com a loja, que regista o reembolso).
-- Tudo fica no histórico da encomenda (public.order_events, migração 20261202190000) em nome do cliente, e a equipa
-- que trata da encomenda é avisada.

-- ---------------------------------------------------------------------------
-- 1. O tipo de aviso
-- ---------------------------------------------------------------------------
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
  if not ('order_changed' = any (v_kinds)) then v_kinds := array_append(v_kinds, 'order_changed'); end if;
  alter table public.staff_notifications drop constraint if exists staff_notifications_kind_check;
  execute format('alter table public.staff_notifications add constraint staff_notifications_kind_check check (kind = any (array[%s]))',
    (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds) as k));
end
$$;

-- ---------------------------------------------------------------------------
-- 2. Quando o cliente ainda pode mexer (null: pode). A mesma regra em app/web/src/lib/customerOrders.js
--    (customerAdjustBlock): mudar um lado obriga a mudar o outro.
-- ---------------------------------------------------------------------------
create or replace function private.encomenda_cliente_bloqueio(p_o public.orders, p_dinheiro boolean default false)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_o.status = 'cancelled' or coalesce(p_o.delivery_status, '') = 'cancelled' then 'Esta encomenda está cancelada.'
    when p_o.status = 'delivered' or coalesce(p_o.delivery_status, '') = 'delivered' then 'Esta encomenda já foi entregue.'
    when coalesce(p_o.status, 'pending') not in ('pending', 'confirmed')
      or coalesce(p_o.delivery_status, 'received') not in ('received', 'confirmed')
      then 'A loja já está a preparar a encomenda: para mudar alguma coisa, fale connosco.'
    when p_dinheiro and (coalesce(p_o.amount_paid, 0) > 0
      or coalesce(p_o.payment_status, 'pending') in ('paid', 'partially_paid', 'awaiting_confirmation', 'refunded'))
      then 'Já há um pagamento nesta encomenda: para mudar o pagamento ou os livros, fale connosco (a loja trata da diferença).'
    else null end;
$$;
revoke execute on function private.encomenda_cliente_bloqueio(public.orders, boolean) from public, anon, authenticated;

-- a equipa que trata da encomenda fica a saber o que o cliente mudou
create or replace function private.encomenda_avisar_mudanca(p_o public.orders, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.staff_notifications (staff_id, kind, severity, title, body, order_id)
  select r.profile_id, 'order_changed', 'high',
         left('O cliente alterou a encomenda ' || coalesce(p_o.order_number, p_o.id), 120),
         left(p_texto, 500), p_o.id
    from public.ops_recipients_da_encomenda(p_o.id, 'new_order', p_o.store_id, false) r;
end;
$$;
revoke execute on function private.encomenda_avisar_mudanca(public.orders, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Ajustar: o modo de pagamento e os dados da entrega (a morada dentro da mesma província, a referência, o ponto no
--    mapa, os telefones). Mudar de província muda a loja e os portes: isso faz-se com a loja.
-- ---------------------------------------------------------------------------
create or replace function public.encomenda_cliente_ajustar(p_order_id text, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_o public.orders;
  v_bloqueio text;
  v_metodo public.payment_methods;
  v_mudou text[] := array[]::text[];
  v_entrega boolean;
  v_novo public.orders;
  v_k text;
  v_v text;
  v_mun record;
  v_lat double precision;
  v_lng double precision;
  v_tel text;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para alterar a encomenda.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_dados, 'null'::jsonb)) <> 'object' then
    raise exception 'Nada para alterar.' using errcode = '22023';
  end if;
  select * into v_o from public.orders o where o.id = p_order_id for update;
  if not found or v_o.customer_id is distinct from auth.uid() then
    raise exception 'Encomenda não encontrada.' using errcode = 'P0002';
  end if;
  v_bloqueio := private.encomenda_cliente_bloqueio(v_o, p_dados ? 'payment_method_code');
  if v_bloqueio is not null then
    raise exception '%', v_bloqueio using errcode = 'P0001';
  end if;
  v_novo := v_o;
  v_entrega := coalesce(v_o.shipping_method, '') in ('delivery', 'express');

  -- o modo de pagamento: um dos activos, e aceite para este modo de envio
  if nullif(p_dados ->> 'payment_method_code', '') is not null and p_dados ->> 'payment_method_code' is distinct from v_o.payment_method_code then
    select * into v_metodo from public.payment_methods m where m.code = p_dados ->> 'payment_method_code' and m.enabled;
    if not found then
      raise exception 'Esse modo de pagamento não está disponível.' using errcode = 'P0001';
    end if;
    if v_metodo.shipping_methods is not null and cardinality(v_metodo.shipping_methods) > 0
       and not (coalesce(v_o.shipping_method, '') = any (v_metodo.shipping_methods)) then
      raise exception 'O pagamento «%» não serve para este modo de entrega.', v_metodo.name using errcode = 'P0001';
    end if;
    v_novo.payment_method_code := v_metodo.code;
    v_novo.payment_method_name := v_metodo.name;
    v_novo.payment_category := v_metodo.category;
    v_novo.payment_method := v_metodo.code;
    v_mudou := v_mudou || ('pagamento: ' || v_metodo.name);
  end if;

  -- a província não muda aqui
  if (p_dados ? 'delivery_province' and p_dados ->> 'delivery_province' is distinct from v_o.delivery_province)
     or (p_dados ? 'delivery_province_id' and p_dados ->> 'delivery_province_id' is distinct from v_o.delivery_province_id) then
    raise exception 'Para entregar noutra província, fale connosco: muda a loja e os portes.' using errcode = 'P0001';
  end if;

  -- o município, dentro da mesma província
  if nullif(p_dados ->> 'delivery_municipality_id', '') is not null and p_dados ->> 'delivery_municipality_id' is distinct from v_o.delivery_municipality_id then
    if not v_entrega then raise exception 'É um levantamento: não há morada a mudar.' using errcode = 'P0001'; end if;
    select m.id, m.name, m.province into v_mun from public.angola_municipalities m where m.id = p_dados ->> 'delivery_municipality_id';
    if v_mun.id is null or v_mun.province is distinct from v_o.delivery_province_id then
      raise exception 'Escolha um município da mesma província.' using errcode = 'P0001';
    end if;
    v_novo.delivery_municipality_id := v_mun.id;
    v_novo.delivery_municipality := v_mun.name;
    v_mudou := v_mudou || ('município: ' || v_mun.name);
  end if;

  -- a morada e a referência
  foreach v_k in array array['delivery_locality', 'delivery_street', 'delivery_reference'] loop
    if p_dados ? v_k then
      v_v := left(nullif(btrim(regexp_replace(coalesce(p_dados ->> v_k, ''), '\s+', ' ', 'g')), ''), 200);
      if v_v is distinct from (to_jsonb(v_o) ->> v_k) then
        if not v_entrega then raise exception 'É um levantamento: não há morada a mudar.' using errcode = 'P0001'; end if;
        if v_k = 'delivery_street' and v_v is null then raise exception 'Escreva a rua ou a zona.' using errcode = 'P0001'; end if;
        v_novo := jsonb_populate_record(v_novo, jsonb_build_object(v_k, v_v));
        v_mudou := v_mudou || (case v_k when 'delivery_locality' then 'bairro' when 'delivery_street' then 'rua' else 'referência' end);
      end if;
    end if;
  end loop;

  -- o ponto no mapa (dentro de Angola)
  if p_dados ? 'delivery_gps_lat' or p_dados ? 'delivery_gps_lng' then
    if not v_entrega then raise exception 'É um levantamento: não há ponto de entrega.' using errcode = 'P0001'; end if;
    begin
      v_lat := (p_dados ->> 'delivery_gps_lat')::double precision;
      v_lng := (p_dados ->> 'delivery_gps_lng')::double precision;
    exception when others then
      raise exception 'O ponto no mapa não é válido.' using errcode = 'P0001';
    end;
    if v_lat is null or v_lng is null or v_lat not between -18.2 and -4.3 or v_lng not between 11.6 and 24.2 then
      raise exception 'O ponto no mapa tem de ficar em Angola.' using errcode = 'P0001';
    end if;
    if v_lat is distinct from v_o.delivery_gps_lat or v_lng is distinct from v_o.delivery_gps_lng then
      v_novo.delivery_gps_lat := v_lat;
      v_novo.delivery_gps_lng := v_lng;
      v_novo.delivery_gps_updated_at := now();
      v_mudou := v_mudou || 'ponto no mapa'::text;
    end if;
  end if;

  -- os telefones (9 algarismos de Angola, com ou sem o 244)
  foreach v_k in array array['phone', 'delivery_relative_phone'] loop
    if p_dados ? v_k then
      v_tel := regexp_replace(coalesce(p_dados ->> v_k, ''), '\D', '', 'g');
      if v_tel ~ '^244[0-9]{9}$' then v_tel := substr(v_tel, 4); end if;
      if v_tel = '' and v_k = 'delivery_relative_phone' then
        v_tel := null;
      elsif v_tel !~ '^9[0-9]{8}$' then
        raise exception 'O telefone tem de ter 9 algarismos (ex.: 923 000 000).' using errcode = 'P0001';
      end if;
      -- o de antes, da mesma forma (podia estar gravado com +244)
      v_v := regexp_replace(coalesce(to_jsonb(v_o) ->> v_k, ''), '\D', '', 'g');
      if v_v ~ '^244[0-9]{9}$' then v_v := substr(v_v, 4); end if;
      if coalesce(v_tel, '') is distinct from v_v then
        v_novo := jsonb_populate_record(v_novo, jsonb_build_object(v_k, v_tel));
        v_mudou := v_mudou || (case v_k when 'phone' then 'telefone' else 'telefone do contacto próximo' end);
      end if;
    end if;
  end loop;
  if p_dados ? 'delivery_relative_name' then
    v_v := left(nullif(btrim(p_dados ->> 'delivery_relative_name'), ''), 120);
    if v_v is distinct from v_o.delivery_relative_name then
      v_novo.delivery_relative_name := v_v;
      v_mudou := v_mudou || 'contacto próximo'::text;
    end if;
  end if;

  if cardinality(v_mudou) = 0 then
    return jsonb_build_object('ok', true, 'mudou', '[]'::jsonb);
  end if;
  if v_entrega then
    v_novo.delivery_address_full := nullif(concat_ws(', ', nullif(btrim(v_novo.delivery_street), ''), nullif(btrim(v_novo.delivery_locality), ''),
      nullif(btrim(v_novo.delivery_municipality), ''), nullif(btrim(v_novo.delivery_province), '')), '');
  end if;

  perform set_config('livraria.motivo', left(coalesce(nullif(btrim(p_dados ->> 'nota'), ''), 'Alterado pelo cliente'), 300), true);
  update public.orders o
     set payment_method_code = v_novo.payment_method_code, payment_method_name = v_novo.payment_method_name,
         payment_category = v_novo.payment_category, payment_method = v_novo.payment_method,
         delivery_municipality_id = v_novo.delivery_municipality_id, delivery_municipality = v_novo.delivery_municipality,
         delivery_locality = v_novo.delivery_locality, delivery_street = v_novo.delivery_street,
         delivery_reference = v_novo.delivery_reference, delivery_address_full = v_novo.delivery_address_full,
         delivery_gps_lat = v_novo.delivery_gps_lat, delivery_gps_lng = v_novo.delivery_gps_lng,
         delivery_gps_updated_at = v_novo.delivery_gps_updated_at,
         phone = v_novo.phone, delivery_relative_name = v_novo.delivery_relative_name,
         delivery_relative_phone = v_novo.delivery_relative_phone, updated = now()
   where o.id = p_order_id;
  perform set_config('livraria.motivo', '', true);
  perform private.encomenda_avisar_mudanca(v_o, 'Mudou: ' || array_to_string(v_mudou, ', ') || '.'
    || coalesce(' Nota: ' || nullif(btrim(p_dados ->> 'nota'), ''), ''));
  return jsonb_build_object('ok', true, 'mudou', to_jsonb(v_mudou));
end;
$$;
revoke all on function public.encomenda_cliente_ajustar(text, jsonb) from public, anon;
grant execute on function public.encomenda_cliente_ajustar(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Trocar um livro: as sugestões (da mesma categoria, à venda e com stock) e a troca
-- ---------------------------------------------------------------------------
-- A categoria: o género do livro; sem género, a mesma colecção; sem nenhuma das duas, o mesmo tipo de produto.
create or replace function private.encomenda_mesma_categoria(p_a public.stock_books, p_b public.stock_books)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(btrim(p_a.genre), '') is not null then lower(btrim(coalesce(p_b.genre, ''))) = lower(btrim(p_a.genre))
    when p_a.collection_id is not null then p_b.collection_id is not distinct from p_a.collection_id
    else coalesce(p_b.product_type, 'livro') = coalesce(p_a.product_type, 'livro') end;
$$;
revoke execute on function private.encomenda_mesma_categoria(public.stock_books, public.stock_books) from public, anon, authenticated;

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
  return query
    select b.id, b.title, b.author, coalesce(nullif(b.cover_image, ''), b.cover), round(public.effective_price(b)::numeric, 2),
           coalesce(b.stock, 0)::numeric, round((public.effective_price(b)::numeric - v_preco) * v_qtd, 2)
      from public.stock_books b
     where b.id <> p_book_id
       and b.active is not false
       and coalesce(b.digital, false) = coalesce(v_antigo.digital, false)
       and coalesce(b.stock, 0) >= v_qtd
       and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0)
       and public.effective_price(b) > 0
       and v_antigo.id is not null and private.encomenda_mesma_categoria(v_antigo, b)
     order by abs(public.effective_price(b)::numeric - v_preco), b.sales_count desc nulls last, b.title
     limit 12;
end;
$$;
revoke all on function public.encomenda_sugestoes_troca(text, text) from public, anon;
grant execute on function public.encomenda_sugestoes_troca(text, text) to authenticated;

-- A troca: o livro novo (da mesma categoria, à venda e com stock) entra no lugar do antigo, com a mesma quantidade, e
-- o stock acerta-se dos dois lados (como no place_order). O total muda pela diferença: paga-se na entrega. Só sem
-- pagamento registado (com pagamento, a loja trata da diferença) e antes de a loja registar a NE no KanGest.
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

  -- o stock: o antigo volta, o novo sai (o mesmo que o place_order e o cancelamento fazem)
  if not coalesce(v_antigo.digital, false) then
    update public.stock_books set stock = coalesce(stock, 0) + v_qtd, sales_count = greatest(coalesce(sales_count, 0) - v_qtd, 0) where id = p_book_antigo;
    update public.stock_books set stock = coalesce(stock, 0) - v_qtd, sales_count = coalesce(sales_count, 0) + v_qtd where id = p_book_novo;
  end if;

  v_items := jsonb_set(v_o.items, array[v_pos::text], jsonb_strip_nulls(jsonb_build_object(
    'book_id', v_novo.id, 'title', v_novo.title, 'book_code', coalesce(v_novo.book_code, ''),
    'product_type', coalesce(v_novo.product_type, 'livro'),
    'quantity', v_qtd, 'price', v_preco, 'list_price', round(coalesce(v_novo.price, v_preco)::numeric, 2),
    'digital', case when coalesce(v_novo.digital, false) then true end,
    'troca_de', v_item ->> 'title')));
  v_total := round(coalesce(v_o.total, 0) - v_preco_antigo * v_qtd + v_preco * v_qtd, 2);

  perform set_config('livraria.motivo', left('Troca pedida pelo cliente: «' || coalesce(v_item ->> 'title', 'livro') || '» por «' || v_novo.title || '»', 300), true);
  update public.orders o set items = v_items, total = v_total, updated = now() where o.id = p_order_id;
  perform set_config('livraria.motivo', '', true);
  perform private.encomenda_avisar_mudanca(v_o, 'Trocou «' || coalesce(v_item ->> 'title', 'livro') || '» por «' || v_novo.title
    || '». Total: ' || private.encomenda_kz(v_o.total) || ' → ' || private.encomenda_kz(v_total) || '.');
  return jsonb_build_object('ok', true, 'total', v_total, 'diferenca', v_total - coalesce(v_o.total, 0), 'titulo', v_novo.title);
end;
$$;
revoke all on function public.encomenda_cliente_trocar(text, text, text) from public, anon;
grant execute on function public.encomenda_cliente_trocar(text, text, text) to authenticated;
