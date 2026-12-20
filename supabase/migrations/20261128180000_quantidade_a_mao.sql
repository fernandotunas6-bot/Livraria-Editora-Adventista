-- A quantidade à mão para as lojas sem KanGest (docs/STOCK-POR-LOJA.md, fase 2, ponto 4).
--
-- Até aqui, uma loja sem o KanGest (a Catumbela e o Lubango, a 28/11) só dizia «temos» ou «não temos»: com «temos»,
-- a quantidade ficava «não se sabe», e o site não recusava nada nem pedia transferências para essa loja. Agora, em
-- «Disponibilidade nas lojas», a loja escreve quantos pode vender, e esse número conta como o do KanGest:
--   - o que o site vende dessa loja depois da contagem sai do número, e as transferências entram e saem dele;
--   - a contagem vale `store_count_valid_days` dias (14 por omissão; Configurações → Regras da loja), porque o balcão
--     vende sem o site saber. Passado o prazo, a loja volta a «não se sabe», e nada se recusa por um número velho;
--   - o KanGest manda: com um posto sincronizado nas últimas 24 h, a contagem não conta.
-- É a opção manual ao lado do automático (o KanGest).
--
-- Conta-se o que se pode vender: o que está na prateleira, sem o que já está separado para encomendas. Na dúvida, o
-- cálculo erra para menos (uma transferência pedida antes da contagem sai outra vez), nunca para mais.
--
-- A contagem fica numa tabela à parte (store_stock_contagem), que só as funções lêem: a store_stock é pública, e o
-- número exacto não se publica (a loja online mostra até 20, decisão do dono de 28/11).
--
-- Reverter:
--   drop function public.store_stock_contar(text, jsonb); drop function public.store_stock_da_loja(text);
--   a private.stock_na_loja e a public.store_stock_set da migração 20261128170000 e da 20261114180000;
--   drop function private.stock_na_loja_e_origem(text, text); drop function private.dias_da_contagem();
--   drop table public.store_stock_contagem; alter table public.site_settings drop column store_count_valid_days.

-- ---------------------------------------------------------------------------------------------
-- 1. A contagem e o prazo
-- ---------------------------------------------------------------------------------------------
create table if not exists public.store_stock_contagem (
  store_id text not null references public.physical_stores (id) on delete cascade,
  book_id text not null references public.stock_books (id) on delete cascade,
  quantidade integer not null check (quantidade between 0 and 100000),
  contado_em timestamptz not null default now(),
  contado_por uuid references public.profiles (id) on delete set null,
  primary key (store_id, book_id)
);
create index if not exists store_stock_contagem_book_idx on public.store_stock_contagem (book_id);
create index if not exists store_stock_contagem_contado_por_idx on public.store_stock_contagem (contado_por);
comment on table public.store_stock_contagem is
  'Quantos exemplares uma loja sem KanGest pode vender, contados à mão (migração 20261128180000). '
  'Só as funções a lêem e escrevem (public.store_stock_contar, public.store_stock_da_loja).';
alter table public.store_stock_contagem enable row level security;
revoke all on public.store_stock_contagem from public, anon, authenticated;
grant all on public.store_stock_contagem to service_role;

alter table public.site_settings
  add column if not exists store_count_valid_days integer not null default 14;
alter table public.site_settings drop constraint if exists site_settings_store_count_valid_days_check;
alter table public.site_settings add constraint site_settings_store_count_valid_days_check
  check (store_count_valid_days between 1 and 90);
comment on column public.site_settings.store_count_valid_days is
  'Dias em que uma contagem à mão do stock de uma loja conta no site (migração 20261128180000).';

create or replace function private.dias_da_contagem()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.store_count_valid_days from public.site_settings s order by s.created asc, s.id desc limit 1), 14);
$$;
revoke all on function private.dias_da_contagem() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. O stock de cada loja, e de onde vem o número
-- ---------------------------------------------------------------------------------------------
-- origem: 'kangest' (o posto da loja), 'contagem' (à mão, dentro do prazo), 'marca' («não temos» = 0), ou nula com a
-- quantidade nula (não se sabe).
create or replace function private.stock_na_loja_e_origem(p_store_id text, p_book_id text, out a_venda integer, out origem text)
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
  v_contado integer;
  v_em timestamptz;
  v_vendido numeric;
begin
  if p_store_id is null or p_book_id is null then
    return;
  end if;

  -- 1. O KanGest da loja (como na migração 20261128170000)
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
    select coalesce(sum(t.quantidade), 0) into v_sai
    from public.stock_transferencias t where t.de_loja = p_store_id and t.book_id = p_book_id and t.estado = 'pedida';
    select coalesce(sum(t.quantidade), 0) into v_entra
    from public.stock_transferencias t where t.para_loja = p_store_id and t.book_id = p_book_id and t.estado in ('pedida', 'enviada');
    a_venda := greatest(floor(v_kangest - v_pendente - v_sai + v_entra), 0)::integer;
    origem := 'kangest';
    return;
  end if;

  -- 2. A contagem à mão, dentro do prazo (os produtos com tamanhos ou edições não a levam)
  select c.quantidade, c.contado_em into v_contado, v_em
  from public.store_stock_contagem c
  join public.stock_books b on b.id = c.book_id
  where c.store_id = p_store_id and c.book_id = p_book_id
    and c.contado_em > now() - make_interval(days => private.dias_da_contagem())
    and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0);
  if v_contado is not null then
    -- o que o site vendeu desta loja depois da contagem (cada encomenda tira tudo da sua loja; o que lhe vem de outra
    -- loja entra pela transferência, abaixo)
    select coalesce(sum((it ->> 'quantity')::numeric), 0) into v_vendido
    from public.orders o
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) it
    where o.store_id = p_store_id and o.created > v_em
      and it ->> 'book_id' = p_book_id and coalesce(it ->> 'digital', '') <> 'true'
      and not private.kangest_cancelada(o);
    -- o que sai para outra loja: o que ainda não saiu (estava na prateleira), e o que saiu depois da contagem
    select coalesce(sum(t.quantidade), 0) into v_sai
    from public.stock_transferencias t
    where t.de_loja = p_store_id and t.book_id = p_book_id
      and (t.estado = 'pedida' or (t.estado in ('enviada', 'recebida') and t.enviado_em > v_em));
    -- o que vem de outra loja para as encomendas desta, feitas depois da contagem (já tiradas acima)
    select coalesce(sum(t.quantidade), 0) into v_entra
    from public.stock_transferencias t
    join public.orders o on o.id = t.order_id
    where t.para_loja = p_store_id and t.book_id = p_book_id and t.estado <> 'cancelada'
      and o.created > v_em and not private.kangest_cancelada(o);
    a_venda := greatest(floor(v_contado - v_vendido - v_sai + v_entra), 0)::integer;
    origem := 'contagem';
    return;
  end if;

  -- 3. A marca «não temos»
  if exists (select 1 from public.store_stock x where x.store_id = p_store_id and x.book_id = p_book_id and x.available = false) then
    a_venda := 0;
    origem := 'marca';
  end if;
end;
$$;
revoke all on function private.stock_na_loja_e_origem(text, text) from public, anon, authenticated;

-- A de sempre, que os gatilhos e a disponibilidade_por_loja chamam, passa a ler a de cima.
create or replace function private.stock_na_loja(p_store_id text, p_book_id text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select d.a_venda from private.stock_na_loja_e_origem(p_store_id, p_book_id) d;
$$;
revoke all on function private.stock_na_loja(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Escrever a contagem
-- ---------------------------------------------------------------------------------------------
-- p_contagens: {"<produto>": 12, "<outro>": null}. Um número grava a contagem (agora, por quem chama) e marca a loja
-- com «temos» ou «não temos»; null apaga a contagem e deixa a marca. Devolve quantos produtos mudaram.
create or replace function public.store_stock_contar(p_store_id text, p_contagens jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
  v_m integer := 0;
  v_mau text;
begin
  if not private.can_edit_store_stock(p_store_id) then
    raise exception 'Sem permissão para marcar o stock desta loja.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.physical_stores s where s.id = p_store_id) then
    raise exception 'Loja desconhecida.' using errcode = '22023';
  end if;
  if p_contagens is null or jsonb_typeof(p_contagens) <> 'object' then
    raise exception 'As contagens vêm como {"produto": quantidade}.' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_object_keys(p_contagens)) > 2000 then
    raise exception 'No máximo 2000 produtos de cada vez.' using errcode = '22023';
  end if;

  select e.key into v_mau from jsonb_each(p_contagens) e
  where not (jsonb_typeof(e.value) = 'null'
             or (jsonb_typeof(e.value) = 'number' and e.value::text ~ '^[0-9]{1,6}$' and e.value::text::integer <= 100000))
  limit 1;
  if v_mau is not null then
    raise exception 'A quantidade tem de ser um número inteiro entre 0 e 100 000.' using errcode = '22023';
  end if;

  select b.title into v_mau from jsonb_each(p_contagens) e
  join public.stock_books b on b.id = e.key
  where jsonb_typeof(e.value) = 'number'
    and b.versions is not null and jsonb_typeof(b.versions) = 'array' and jsonb_array_length(b.versions) > 0
  limit 1;
  if v_mau is not null then
    raise exception '«%» tem tamanhos ou edições: marque «temos» ou «não temos», sem a quantidade.', v_mau using errcode = '22023';
  end if;

  delete from public.store_stock_contagem c
  using jsonb_each(p_contagens) e
  where c.store_id = p_store_id and c.book_id = e.key and jsonb_typeof(e.value) = 'null';
  get diagnostics v_m = row_count;

  -- contar outra vez o mesmo número também conta: confirma-o, e o prazo recomeça
  insert into public.store_stock_contagem (store_id, book_id, quantidade, contado_em, contado_por)
  select p_store_id, b.id, e.value::text::integer, now(), auth.uid()
  from jsonb_each(p_contagens) e
  join public.stock_books b on b.id = e.key
  where jsonb_typeof(e.value) = 'number'
  on conflict (store_id, book_id) do update
    set quantidade = excluded.quantidade, contado_em = excluded.contado_em, contado_por = excluded.contado_por;
  get diagnostics v_n = row_count;

  insert into public.store_stock (store_id, book_id, available, updated, updated_by)
  select p_store_id, b.id, e.value::text::integer > 0, now(), auth.uid()
  from jsonb_each(p_contagens) e
  join public.stock_books b on b.id = e.key
  where jsonb_typeof(e.value) = 'number'
  on conflict (store_id, book_id) do update
    set available = excluded.available, updated = excluded.updated, updated_by = excluded.updated_by
    where public.store_stock.available is distinct from excluded.available;

  return v_n + v_m;
end;
$$;
revoke all on function public.store_stock_contar(text, jsonb) from public, anon;
grant execute on function public.store_stock_contar(text, jsonb) to authenticated, service_role;

-- «Temos», «não temos» e «por marcar» substituem a contagem: quem marca à mão deixa de dizer quantos.
create or replace function public.store_stock_set(p_store_id text, p_book_ids text[], p_available boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
begin
  if not private.can_edit_store_stock(p_store_id) then
    raise exception 'Sem permissão para marcar o stock desta loja.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.physical_stores s where s.id = p_store_id) then
    raise exception 'Loja desconhecida.' using errcode = '22023';
  end if;
  if p_book_ids is null or cardinality(p_book_ids) = 0 then
    return 0;
  end if;
  if cardinality(p_book_ids) > 2000 then
    raise exception 'No máximo 2000 produtos de cada vez.' using errcode = '22023';
  end if;

  delete from public.store_stock_contagem c where c.store_id = p_store_id and c.book_id = any (p_book_ids);

  if p_available is null then
    delete from public.store_stock where store_id = p_store_id and book_id = any (p_book_ids);
    get diagnostics v_n = row_count;
    return v_n;
  end if;

  insert into public.store_stock (store_id, book_id, available, updated, updated_by)
  select p_store_id, b.id, p_available, now(), auth.uid()
  from public.stock_books b
  where b.id = any (p_book_ids)
  on conflict (store_id, book_id) do update
    set available = excluded.available, updated = excluded.updated, updated_by = excluded.updated_by
    where public.store_stock.available is distinct from excluded.available;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.store_stock_set(text, text[], boolean) from public, anon;
grant execute on function public.store_stock_set(text, text[], boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. O que o painel mostra de uma loja
-- ---------------------------------------------------------------------------------------------
-- Para cada produto com dados nesta loja: o que está à venda no site, de onde vem o número, e a última contagem
-- (mesmo fora do prazo, para o painel dizer «contados há 20 dias»). Só quem marca o stock da loja.
create or replace function public.store_stock_da_loja(p_store_id text)
returns table (produto text, a_venda integer, origem text, contado integer, contado_em timestamptz, contagem_valida boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_dias integer := private.dias_da_contagem();
begin
  if not private.can_edit_store_stock(p_store_id) then
    raise exception 'Sem permissão para ver o stock desta loja.' using errcode = '42501';
  end if;
  return query
  select b.id, d.a_venda, d.origem, c.quantidade, c.contado_em,
         coalesce(c.contado_em > now() - make_interval(days => v_dias), false)
  from (
    select x.book_id from public.store_stock x where x.store_id = p_store_id
    union
    select y.book_id from public.store_stock_contagem y where y.store_id = p_store_id
    union
    select z.id from public.kangest_stock k join public.stock_books z on z.kigest_ref = k.referencia where k.store_id = p_store_id
  ) ids
  join public.stock_books b on b.id = ids.book_id
  cross join lateral private.stock_na_loja_e_origem(p_store_id, b.id) d
  left join public.store_stock_contagem c on c.store_id = p_store_id and c.book_id = b.id;
end;
$$;
revoke all on function public.store_stock_da_loja(text) from public, anon;
grant execute on function public.store_stock_da_loja(text) to authenticated, service_role;
