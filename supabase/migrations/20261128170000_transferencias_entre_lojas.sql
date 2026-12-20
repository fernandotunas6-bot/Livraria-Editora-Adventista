-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- As transferências entre lojas (o stock por loja, fase 2; docs/STOCK-POR-LOJA.md). Decisão do dono de 28/11: quando
-- nenhuma loja tem tudo, os livros juntam-se numa loja por transferência, com um só envio e um só porte.
--
-- Ao criar uma encomenda (depois de 20261128160000):
--   - um levantamento numa loja que não tem tudo entra se as outras lojas tiverem o que falta: os livros vão para a loja
--     escolhida por transferência (antes era recusado). Só se recusa quando nem todas as lojas juntas chegam;
--   - uma entrega sai da loja que tenha tudo, como antes; se nenhuma tiver, junta-se tudo na loja da província por
--     transferência, e sai num só envio;
--   - cada transferência fica em public.stock_transferencias («pedida» → «enviada» → «recebida», ou «cancelada»), e a
--     equipa das duas lojas é avisada (o tipo de aviso «stock_transfer»).
-- O stock de cada loja conta-as: o que sai de uma loja deixa de estar à venda lá enquanto está «pedida»; o que entra
-- noutra conta para a encomenda até chegar. Ao enviar e ao receber, a loja regista a saída e a entrada no KanGest.

-- ---------------------------------------------------------------------------
-- 1. O tipo de aviso novo (o padrão de 20261119140000_painel_gestao.sql)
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
  if not ('stock_transfer' = any (v_kinds)) then v_kinds := array_append(v_kinds, 'stock_transfer'); end if;
  alter table public.staff_notifications drop constraint if exists staff_notifications_kind_check;
  execute format('alter table public.staff_notifications add constraint staff_notifications_kind_check check (kind = any (array[%s]))',
    (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds) as k));
end
$$;

-- ---------------------------------------------------------------------------
-- 2. As transferências
-- ---------------------------------------------------------------------------
create table if not exists public.stock_transferencias (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders (id) on delete cascade,
  book_id text not null references public.stock_books (id) on delete cascade,
  titulo text not null default '' check (char_length(titulo) <= 300),
  quantidade integer not null check (quantidade > 0),
  de_loja text not null references public.physical_stores (id) on delete restrict,
  para_loja text not null references public.physical_stores (id) on delete restrict,
  estado text not null default 'pedida' check (estado in ('pedida', 'enviada', 'recebida', 'cancelada')),
  criado timestamptz not null default now(),
  enviado_em timestamptz,
  recebido_em timestamptz,
  actualizado timestamptz not null default now(),
  actualizado_por uuid references public.profiles (id) on delete set null,
  check (de_loja <> para_loja)
);
create index if not exists stock_transferencias_order_idx on public.stock_transferencias (order_id);
create index if not exists stock_transferencias_book_idx on public.stock_transferencias (book_id);
create index if not exists stock_transferencias_de_idx on public.stock_transferencias (de_loja, estado);
create index if not exists stock_transferencias_para_idx on public.stock_transferencias (para_loja, estado);
create index if not exists stock_transferencias_actualizado_por_idx on public.stock_transferencias (actualizado_por);
alter table public.stock_transferencias enable row level security;
revoke all on public.stock_transferencias from anon;
revoke insert, update, delete on public.stock_transferencias from authenticated;
drop policy if exists "transferencias: quem gere as encomendas" on public.stock_transferencias;
create policy "transferencias: quem gere as encomendas" on public.stock_transferencias
  for select to authenticated using ((select private.has_permission('manage_orders')));
comment on table public.stock_transferencias is
  'As transferências entre lojas de uma encomenda (migração 20261128170000; docs/STOCK-POR-LOJA.md): pedida → enviada → recebida, ou cancelada.';

-- ---------------------------------------------------------------------------
-- 3. O stock de cada loja passa a contar as transferências (20261128160000, mais as duas linhas das transferências)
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
  v_sai numeric;
  v_entra numeric;
begin
  if p_store_id is null or p_book_id is null then
    return null;
  end if;
  select sum(k.disponivel) into v_kangest
  from public.kangest_stock k
  join public.kangest_postos p on k.ligacao = 'posto:' || p.id::text
  join public.stock_books b on b.kigest_ref = k.referencia
  where k.store_id = p_store_id and b.id = p_book_id and k.online
    and p.estado = 'activo' and p.revogado_em is null and p.ultima_sinc > now() - interval '24 hours'
    and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0);
  if v_kangest is not null then
    select coalesce(sum((it ->> 'quantity')::numeric), 0) into v_pendente
    from public.kangest_fila f
    join public.orders o on o.id = f.order_id
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) it
    where f.accao = 'ne' and f.estado in ('pendente', 'processando', 'erro')
      and o.store_id = p_store_id and it ->> 'book_id' = p_book_id and coalesce(it ->> 'digital', '') <> 'true'
      and not private.kangest_cancelada(o);
    -- o que esta loja ainda tem de mandar a outra (até sair, continua no KanGest dela); o que vem de outra para uma
    -- encomenda desta (até chegar, ainda não está no KanGest dela)
    select coalesce(sum(t.quantidade), 0) into v_sai
    from public.stock_transferencias t where t.de_loja = p_store_id and t.book_id = p_book_id and t.estado = 'pedida';
    select coalesce(sum(t.quantidade), 0) into v_entra
    from public.stock_transferencias t where t.para_loja = p_store_id and t.book_id = p_book_id and t.estado in ('pedida', 'enviada');
    return greatest(floor(v_kangest - v_pendente - v_sai + v_entra), 0)::integer;
  end if;
  if exists (select 1 from public.store_stock x where x.store_id = p_store_id and x.book_id = p_book_id and x.available = false) then
    return 0;
  end if;
  return null;
end;
$$;
revoke all on function private.stock_na_loja(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. O plano: de que lojas vem o que falta à loja de destino (null se as lojas juntas não chegam)
-- ---------------------------------------------------------------------------
create or replace function private.plano_de_transferencia(p_para text, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  f jsonb;
  v_falta integer;
  r record;
  v_leva integer;
  v_plano jsonb := '[]'::jsonb;
begin
  for f in select * from jsonb_array_elements(private.faltas_na_loja(p_para, p_items)) loop
    v_falta := (f ->> 'pedido')::int - (f ->> 'tem')::int;
    -- primeiro a loja com mais (menos viagens)
    for r in
      select s.id, x.q from public.physical_stores s
      cross join lateral (select private.stock_na_loja(s.id, f ->> 'book_id') as q) x
      where s.active and s.id <> p_para and x.q is not null and x.q > 0
      order by x.q desc, s.id
    loop
      exit when v_falta <= 0;
      v_leva := least(v_falta, r.q);
      v_plano := v_plano || jsonb_build_array(jsonb_build_object(
        'book_id', f ->> 'book_id', 'titulo', f ->> 'title', 'quantidade', v_leva, 'de_loja', r.id));
      v_falta := v_falta - v_leva;
    end loop;
    if v_falta > 0 then
      return null;
    end if;
  end loop;
  return v_plano;
end;
$$;
revoke all on function private.plano_de_transferencia(text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. A loja da encomenda: com as transferências (20261128160000, com o plano)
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
  v_plano jsonb;
begin
  if tg_op = 'INSERT' then
    if new.store_id is null then
      v_loja := private.loja_da_encomenda(new.shipping_method, new.pickup_store, new.delivery_province);
      if v_loja is not null and coalesce(new.shipping_method, '') <> 'digital' then
        v_faltas := private.faltas_na_loja(v_loja, new.items);
        if jsonb_array_length(v_faltas) > 0 then
          if coalesce(new.shipping_method, '') = 'pickup' then
            -- levantamento: o que falta vem de outras lojas (o gatilho orders_transferencias pede-o); só se recusa
            -- quando as lojas juntas não chegam
            v_plano := private.plano_de_transferencia(v_loja, new.items);
            if v_plano is null then
              raise exception '%', private.mensagem_faltas_na_loja(v_loja, v_faltas, new.items) using errcode = 'P0001';
            end if;
          else
            -- entrega: sai de uma loja que tenha tudo; se nenhuma tiver, fica a da província, que recebe o resto por
            -- transferência (um só envio)
            v_outra := private.loja_com_tudo(new.items, v_loja);
            if v_outra is not null then
              v_loja := v_outra;
            else
              v_plano := private.plano_de_transferencia(v_loja, new.items);
            end if;
          end if;
        end if;
      end if;
      new.store_id := v_loja;
      -- o plano passa ao gatilho de depois (orders_transferencias), que cria as transferências: calculado aqui, antes
      -- de a própria encomenda entrar na fila do KanGest e contar contra a loja
      if v_plano is not null and jsonb_array_length(v_plano) > 0 then
        perform set_config('app.transferencias_' || new.id, v_plano::text, true);
      end if;
    end if;
  elsif new.shipping_method is distinct from old.shipping_method
     or new.pickup_store is distinct from old.pickup_store
     or new.delivery_province is distinct from old.delivery_province then
    new.store_id := private.loja_da_encomenda(new.shipping_method, new.pickup_store, new.delivery_province);
  end if;
  return new;
end;
$$;
revoke all on function private.orders_loja() from public, anon, authenticated;

-- a mensagem do levantamento recusado: agora só quando as lojas juntas não chegam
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
begin
  select s.name into v_loja from public.physical_stores s where s.id = p_store_id;
  select string_agg(
    case when (f ->> 'tem')::int = 0 then format('«%s»', f ->> 'title')
         else format('«%s» (só tem %s, pediu %s)', f ->> 'title', f ->> 'tem', f ->> 'pedido') end, '; ')
    into v_linhas
  from jsonb_array_elements(p_faltas) f;
  return format('A loja %s não tem: %s. Nem juntando as outras lojas há o suficiente: diminua a quantidade, ou fale connosco para encomendarmos.',
    coalesce(v_loja, 'escolhida'), v_linhas);
end;
$$;
revoke all on function private.mensagem_faltas_na_loja(text, jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Depois de criar a encomenda: as transferências e os avisos às duas lojas
-- ---------------------------------------------------------------------------
create or replace function private.orders_transferencias()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plano jsonb;
  t jsonb;
  v_numero text := coalesce(new.order_number, new.id);
  v_para text;
  v_de text;
begin
  if new.store_id is null then
    return null;
  end if;
  v_plano := nullif(current_setting('app.transferencias_' || new.id, true), '')::jsonb;
  if v_plano is null or jsonb_array_length(v_plano) = 0 then
    return null;
  end if;
  perform set_config('app.transferencias_' || new.id, '', true);
  select s.name into v_para from public.physical_stores s where s.id = new.store_id;
  for t in select * from jsonb_array_elements(v_plano) loop
    insert into public.stock_transferencias (order_id, book_id, titulo, quantidade, de_loja, para_loja)
    values (new.id, t ->> 'book_id', left(coalesce(t ->> 'titulo', ''), 300), (t ->> 'quantidade')::int, t ->> 'de_loja', new.store_id);
    select s.name into v_de from public.physical_stores s where s.id = t ->> 'de_loja';
    -- quem prepara as encomendas na loja de onde sai, e na que as recebe; um aviso que falhe nunca impede a encomenda
    begin
      perform private.notify_staff('preparation', t ->> 'de_loja', 'stock_transfer',
        'Transferência: enviar ' || (t ->> 'quantidade') || ' × ' || coalesce(t ->> 'titulo', '') || ' para ' || coalesce(v_para, 'outra loja'),
        'Para a encomenda ' || v_numero || '. Marque «enviada» na encomenda, no painel, quando sair, e registe a saída no KanGest.',
        new.id);
      perform private.notify_staff('preparation', new.store_id, 'stock_transfer',
        'Transferência: vêm ' || (t ->> 'quantidade') || ' × ' || coalesce(t ->> 'titulo', '') || ' de ' || coalesce(v_de, 'outra loja'),
        'Para a encomenda ' || v_numero || '. Marque «recebida» na encomenda quando chegar, e registe a entrada no KanGest.',
        new.id);
    exception when others then
      raise warning 'Transferências: o aviso da encomenda % falhou (%).', v_numero, sqlerrm;
    end;
  end loop;
  return null;
end;
$$;
revoke all on function private.orders_transferencias() from public, anon, authenticated;
drop trigger if exists orders_transferencias on public.orders;
create trigger orders_transferencias after insert on public.orders
  for each row execute function private.orders_transferencias();

-- uma encomenda cancelada cancela as transferências que ainda não saíram
create or replace function private.orders_transferencias_canceladas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.stock_transferencias set estado = 'cancelada', actualizado = now()
    where order_id = new.id and estado = 'pedida';
  end if;
  return null;
end;
$$;
revoke all on function private.orders_transferencias_canceladas() from public, anon, authenticated;
drop trigger if exists orders_transferencias_canceladas on public.orders;
create trigger orders_transferencias_canceladas after update of status on public.orders
  for each row execute function private.orders_transferencias_canceladas();

-- ---------------------------------------------------------------------------
-- 7. A equipa marca o passo: enviada, recebida ou cancelada
-- ---------------------------------------------------------------------------
create or replace function public.stock_transferencia_marcar(p_id uuid, p_estado text)
returns public.stock_transferencias
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transferencias;
begin
  if not (select private.has_permission('manage_orders')) then
    raise exception 'Sem permissão para as transferências.' using errcode = '42501';
  end if;
  select * into t from public.stock_transferencias where id = p_id for update;
  if not found then
    raise exception 'Transferência desconhecida.' using errcode = '22023';
  end if;
  if not ((t.estado = 'pedida' and p_estado in ('enviada', 'cancelada')) or (t.estado = 'enviada' and p_estado = 'recebida')) then
    raise exception 'Uma transferência «%» não passa a «%».', t.estado, p_estado using errcode = '22023';
  end if;
  update public.stock_transferencias
     set estado = p_estado, actualizado = now(), actualizado_por = auth.uid(),
         enviado_em = case when p_estado = 'enviada' then now() else enviado_em end,
         recebido_em = case when p_estado = 'recebida' then now() else recebido_em end
   where id = p_id
  returning * into t;
  return t;
end;
$$;
revoke all on function public.stock_transferencia_marcar(uuid, text) from public, anon;
grant execute on function public.stock_transferencia_marcar(uuid, text) to authenticated;
