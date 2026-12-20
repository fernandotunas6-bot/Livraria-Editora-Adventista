-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- O stock por loja na loja online (pergunta do dono de 28/11: «se a Catumbela registar 23 d'O Grande Conflito, o
-- Lubango 12 e o Huambo 3, ou se só uma loja o tiver, como é que o cliente compra?»). Fase 1 (docs/STOCK-POR-LOJA.md).
--
-- Até aqui a loja online vendia contra o stock total (stock_books.stock, a soma das lojas): um levantamento no Huambo
-- de 5 livros entrava com 3 no Huambo e 35 nas outras, e uma entrega ia sempre para a loja da província, tivesse ou
-- não os livros. Agora:
--   1. cada loja tem a sua quantidade de cada produto (private.stock_na_loja), quando a sabe: a do KanGest dela
--      (sincronizado há menos de 24 h, menos as encomendas do site que ele ainda não emitiu), ou 0 se marcou «não
--      temos». Sem dados (a loja ainda não tem o KanGest nem marcou nada), não se sabe, e nada muda para ela;
--   2. um levantamento numa loja que sabe que não tem o suficiente não entra: a mensagem diz onde há;
--   3. uma entrega sai da loja da província se ela tiver tudo (ou não se souber); senão, da loja que tiver tudo;
--      se nenhuma tiver tudo, fica a da província, para a equipa resolver (transferência, fase 2);
--   4. a página do produto e o carrinho lêem as quantidades por loja (public.disponibilidade_por_loja), até 20: acima
--      disso diz-se «mais de 20», para não publicar o inventário inteiro.
-- A equipa continua a mudar a loja de uma encomenda no painel: uma mudança à mão nunca é recusada.

-- ---------------------------------------------------------------------------
-- 1. A quantidade de um produto numa loja (null: a loja não o sabe)
-- ---------------------------------------------------------------------------
create or replace function private.stock_na_loja(p_store_id text, p_book_id text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kangest numeric;
  v_pendente numeric;
begin
  if p_store_id is null or p_book_id is null then
    return null;
  end if;
  -- o KanGest da loja: os postos activos, sincronizados nas últimas 24 horas, que contam para o site; os produtos com
  -- variantes (tamanhos, edições) ficam de fora, como no recálculo do stock (kangest_recalcular_stock)
  select sum(k.disponivel) into v_kangest
  from public.kangest_stock k
  join public.kangest_postos p on k.ligacao = 'posto:' || p.id::text
  join public.stock_books b on b.kigest_ref = k.referencia
  where k.store_id = p_store_id and b.id = p_book_id and k.online
    and p.estado = 'activo' and p.revogado_em is null and p.ultima_sinc > now() - interval '24 hours'
    and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0);
  if v_kangest is not null then
    -- as encomendas do site desta loja que o posto ainda não emitiu (a mesma regra do recálculo do stock)
    select coalesce(sum((it ->> 'quantity')::numeric), 0) into v_pendente
    from public.kangest_fila f
    join public.orders o on o.id = f.order_id
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) it
    where f.accao = 'ne' and f.estado in ('pendente', 'processando', 'erro')
      and o.store_id = p_store_id and it ->> 'book_id' = p_book_id and coalesce(it ->> 'digital', '') <> 'true'
      and not private.kangest_cancelada(o);
    return greatest(floor(v_kangest - v_pendente), 0)::integer;
  end if;
  -- sem o KanGest: «não temos» é 0; «temos» ou nada marcado não diz quantos
  if exists (select 1 from public.store_stock x where x.store_id = p_store_id and x.book_id = p_book_id and x.available = false) then
    return 0;
  end if;
  return null;
end;
$$;
revoke all on function private.stock_na_loja(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. O que falta numa loja para uma encomenda (só o que a loja sabe que não tem)
-- ---------------------------------------------------------------------------
create or replace function private.faltas_na_loja(p_store_id text, p_items jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with pedidos as (
    select it ->> 'book_id' as book_id, max(it ->> 'title') as title, sum(coalesce((it ->> 'quantity')::int, 1)) as pedido
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) it
    where coalesce(it ->> 'digital', '') <> 'true' and it ->> 'book_id' is not null
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('book_id', p.book_id, 'title', p.title, 'pedido', p.pedido, 'tem', x.q) order by p.title), '[]'::jsonb)
  from pedidos p
  cross join lateral (select private.stock_na_loja(p_store_id, p.book_id) as q) x
  where x.q is not null and x.q < p.pedido;
$$;
revoke all on function private.faltas_na_loja(text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. A loja que tem tudo (a preferida, se tiver; senão, a que sabe que tem tudo e com mais desses livros)
-- ---------------------------------------------------------------------------
create or replace function private.loja_com_tudo(p_items jsonb, p_preferida text, p_so_levantamento boolean default false)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with pedidos as (
    select it ->> 'book_id' as book_id, sum(coalesce((it ->> 'quantity')::int, 1)) as pedido
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) it
    where coalesce(it ->> 'digital', '') <> 'true' and it ->> 'book_id' is not null
    group by 1
  ),
  candidatas as (
    select s.id,
      bool_and(x.q is not null and x.q >= p.pedido) as tem_tudo,
      sum(coalesce(x.q, 0)) as total
    from public.physical_stores s
    cross join pedidos p
    cross join lateral (select private.stock_na_loja(s.id, p.book_id) as q) x
    where s.active and (not p_so_levantamento or s.pickup_enabled)
    group by s.id
  )
  select c.id from candidatas c
  where c.tem_tudo
  order by (c.id = p_preferida) desc, c.total desc, c.id
  limit 1;
$$;
revoke all on function private.loja_com_tudo(jsonb, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. A mensagem para o cliente quando a loja de levantamento não tem o suficiente
-- ---------------------------------------------------------------------------
create or replace function private.mensagem_faltas_na_loja(p_store_id text, p_faltas jsonb, p_items jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loja text;
  v_linhas text;
  v_outra text;
  v_nome_outra text;
begin
  select s.name into v_loja from public.physical_stores s where s.id = p_store_id;
  select string_agg(
    case when (f ->> 'tem')::int = 0 then format('«%s»', f ->> 'title')
         else format('«%s» (só tem %s, pediu %s)', f ->> 'title', f ->> 'tem', f ->> 'pedido') end, '; ')
    into v_linhas
  from jsonb_array_elements(p_faltas) f;
  v_outra := private.loja_com_tudo(p_items, null, true);
  if v_outra is not null then
    select s.name into v_nome_outra from public.physical_stores s where s.id = v_outra;
  end if;
  return format('A loja %s não tem: %s.', coalesce(v_loja, 'escolhida'), v_linhas)
    || case when v_nome_outra is not null then format(' A %s tem tudo: escolha-a para levantar, ou receba em casa.', v_nome_outra)
            else ' Escolha outra loja, receba em casa, ou diminua a quantidade.' end;
end;
$$;
revoke all on function private.mensagem_faltas_na_loja(text, jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. A loja da encomenda (o gatilho de 20261114180000, com o stock por loja ao criar)
-- ---------------------------------------------------------------------------
create or replace function private.orders_loja()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loja text;
  v_faltas jsonb;
  v_outra text;
begin
  if tg_op = 'INSERT' then
    -- Quem cria a encomenda com a loja já escolhida (uma venda ao balcão, um dia) fica com ela.
    if new.store_id is null then
      v_loja := private.loja_da_encomenda(new.shipping_method, new.pickup_store, new.delivery_province);
      if v_loja is not null and coalesce(new.shipping_method, '') <> 'digital' then
        v_faltas := private.faltas_na_loja(v_loja, new.items);
        if jsonb_array_length(v_faltas) > 0 then
          if coalesce(new.shipping_method, '') = 'pickup' then
            -- a loja de levantamento sabe que não tem o suficiente: a encomenda não entra, e diz-se onde há
            raise exception '%', private.mensagem_faltas_na_loja(v_loja, v_faltas, new.items) using errcode = 'P0001';
          end if;
          -- entrega: sai de uma loja que tenha tudo; se nenhuma tiver, fica a da província (a equipa resolve)
          v_outra := private.loja_com_tudo(new.items, v_loja);
          if v_outra is not null then
            v_loja := v_outra;
          end if;
        end if;
      end if;
      new.store_id := v_loja;
    end if;
  elsif new.shipping_method is distinct from old.shipping_method
     or new.pickup_store is distinct from old.pickup_store
     or new.delivery_province is distinct from old.delivery_province then
    -- uma mudança da equipa no painel nunca é recusada (a opção manual)
    new.store_id := private.loja_da_encomenda(new.shipping_method, new.pickup_store, new.delivery_province);
  end if;
  return new;
end;
$$;
revoke all on function private.orders_loja() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. O que a página do produto e o carrinho lêem: a quantidade de cada loja activa, até 20
-- ---------------------------------------------------------------------------
create or replace function public.disponibilidade_por_loja(p_book_ids text[])
returns table (store_id text, book_id text, quantidade integer, mais_de_20 boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, b.id,
    case when x.q is null then null else least(x.q, 20) end,
    coalesce(x.q > 20, false)
  from public.physical_stores s
  join public.stock_books b on b.id = any ((coalesce(p_book_ids, array[]::text[]))[1:60]) and coalesce(b.active, true)
  cross join lateral (select private.stock_na_loja(s.id, b.id) as q) x
  where s.active;
$$;
revoke all on function public.disponibilidade_por_loja(text[]) from public;
grant execute on function public.disponibilidade_por_loja(text[]) to anon, authenticated;
comment on function public.disponibilidade_por_loja(text[]) is
  'O stock por loja para a loja online (migração 20261128160000): a quantidade de cada produto em cada loja activa, até 20 (mais_de_20 acima disso); null quando a loja não o sabe.';
