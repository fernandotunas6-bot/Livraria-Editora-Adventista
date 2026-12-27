-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Um livro que se paga pelo seu próprio link de Multicaixa Express, e cuja venda fica só no site.
--
-- Começa como teste, com o Hinário Umbundu: no carrinho, com este livro, o único pagamento é o Multicaixa Express,
-- pelo link que o livro tem, mesmo que o Multicaixa Express esteja desligado para o resto da loja. A encomenda não
-- vai para o KanGest (nem nota de encomenda, nem factura). O checkout está na Edge Function (POST /checkout); aqui
-- ficam as colunas e o gatilho do KanGest.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. O link de pagamento do livro (vazio = paga-se como os outros)
-- ---------------------------------------------------------------------------------------------------------------
alter table public.stock_books add column if not exists pagamento_link text not null default '';
alter table public.stock_books drop constraint if exists stock_books_pagamento_link_valido;
alter table public.stock_books add constraint stock_books_pagamento_link_valido
  check (pagamento_link = '' or (pagamento_link ~ '^https://[^[:space:]]+$' and length(pagamento_link) <= 500));
comment on column public.stock_books.pagamento_link is
  'Link de pagamento Multicaixa Express só deste livro. Com ele, o carrinho só oferece esse pagamento e a venda não vai para o KanGest.';

-- ---------------------------------------------------------------------------------------------------------------
-- 2. A encomenda guarda o link com que se paga e que não vai para o KanGest
-- ---------------------------------------------------------------------------------------------------------------
-- Ficam na encomenda, e não se lêem do livro: se o link mudar ou sair depois do teste, as encomendas já feitas
-- continuam com o link que o cliente recebeu, e uma encomenda paga mais tarde também não chega ao KanGest.
alter table public.orders add column if not exists pagamento_link text not null default '';
alter table public.orders add column if not exists fora_do_kangest boolean not null default false;
comment on column public.orders.pagamento_link is 'O link de pagamento próprio do livro desta encomenda (stock_books.pagamento_link).';
comment on column public.orders.fora_do_kangest is 'A venda fica só no site: o KanGest não recebe nota de encomenda nem factura.';

-- ---------------------------------------------------------------------------------------------------------------
-- 3. O gatilho das encomendas salta as que ficam fora do KanGest
-- ---------------------------------------------------------------------------------------------------------------
-- Igual a 20261125150000_kangest_encomendas_postos.sql, com uma condição a mais no início. É o único sítio que põe
-- encomendas na fila do KanGest: os outros gatilhos (kangest_fila_concluida) só dão seguimento ao que já lá está.
create or replace function private.orders_kangest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.fora_do_kangest then
    return new;
  end if;
  if not private.kangest_activo() and private.kangest_posto_da_loja(new.store_id) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if not private.kangest_cancelada(new) then
      insert into public.kangest_fila (order_id, accao) values (new.id, 'ne') on conflict do nothing;
      if coalesce(new.payment_status, '') = 'paid' then
        insert into public.kangest_fila (order_id, accao) values (new.id, 'fr') on conflict do nothing;
      end if;
    end if;
    return new;
  end if;

  if coalesce(new.payment_status, '') = 'paid' and coalesce(old.payment_status, '') <> 'paid' and not private.kangest_cancelada(new) then
    -- encomenda de antes da activação: a NE também vai (a FR sai dela)
    insert into public.kangest_fila (order_id, accao) values (new.id, 'ne') on conflict do nothing;
    insert into public.kangest_fila (order_id, accao) values (new.id, 'fr') on conflict do nothing;
  end if;
  -- reembolsada depois de facturada: a nota de crédito anula a FR no KanGest (o stock volta à loja da venda)
  if coalesce(new.payment_status, '') = 'refunded' and coalesce(old.payment_status, '') <> 'refunded'
     and exists (select 1 from public.kangest_fila where order_id = new.id and accao = 'fr' and estado = 'feito') then
    insert into public.kangest_fila (order_id, accao) values (new.id, 'nc') on conflict do nothing;
  end if;
  if private.kangest_cancelada(new) and not private.kangest_cancelada(old) then
    -- a NE (e a FR) que ainda não saíram deixam de ir; a NE que já saiu anula-se (se já houver FR, é a NC que trata)
    update public.kangest_fila set estado = 'ignorado', erro = 'Encomenda cancelada antes de chegar ao KanGest.', actualizado = now()
      where order_id = new.id and accao in ('ne', 'fr') and estado in ('pendente', 'erro');
    if exists (select 1 from public.kangest_fila where order_id = new.id and accao = 'ne' and estado = 'feito')
       and not exists (select 1 from public.kangest_fila where order_id = new.id and accao = 'fr' and estado = 'feito') then
      insert into public.kangest_fila (order_id, accao) values (new.id, 'anular') on conflict do nothing;
    end if;
  end if;
  return new;
end;
$$;
