-- KANGEST ONE, fase B3: o stock à venda a sair do livro único de stock, **desligado por omissão**.
--
-- Era a 20261127140000 (rascunho, à espera do staging). Passou para depois do stock por loja (#208 a #211), porque também
-- lhe muda a fonte: no modo «livro», o stock de cada loja (`private.stock_na_loja_e_origem`) sai do livro. O ensaio do
-- restauro (#205) aplica esta migração sobre a cópia da produção em cada PR, e a conferência
-- (`public.stock_livro_conferencia`) diz, loja a loja, se o livro bate com as fotografias antes de se ligar. A 29/11, na
-- produção: Huambo, 409 referências, todas iguais (364 801 unidades nos dois lados).
--
-- O stock à venda no site e o «temos / não temos» de cada loja passam a poder sair do livro único de stock
-- (`stock_movimentos`, fases B1 e B2), em vez das fotografias que cada posto manda (`kangest_stock`).
--
-- **Desligado por omissão.** Um interruptor (`private.stock_livro_definicoes`, `fonte`) diz de onde sai o stock:
-- - `fotografias` (por omissão): como até aqui; nada muda com esta migração;
-- - `livro`: o disponível é a soma do livro dos postos que contam para o site (`stock_online`) com as reservas do site
--   ainda por libertar; o de cada loja, a soma do livro dessa loja.
-- Só se muda com `stock_livro_mudar_fonte` (o servidor; fica no registo de segurança), depois de o livro bater certo no
-- staging e numa cópia da produção (a soma do livro = o stock de hoje, loja a loja).

create table if not exists private.stock_livro_definicoes (
  chave text primary key,
  valor text not null
);
alter table private.stock_livro_definicoes enable row level security;
revoke all on private.stock_livro_definicoes from public, anon, authenticated;
insert into private.stock_livro_definicoes (chave, valor) values ('fonte', 'fotografias') on conflict (chave) do nothing;

create or replace function private.stock_livro_fonte()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select d.valor from private.stock_livro_definicoes d where d.chave = 'fonte'), 'fotografias');
$$;
revoke all on function private.stock_livro_fonte() from public, anon, authenticated;

create index if not exists stock_movimentos_referencia_idx on public.stock_movimentos (referencia);

-- O disponível de uma referência pelo livro: os postos que contam para o site e as reservas do site por libertar.
create or replace function public.stock_livro_disponivel(p_referencia text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(m.quantidade), 0)
    from public.stock_movimentos m
    left join public.kangest_postos k on k.id = m.posto_id
   where m.referencia = p_referencia
     and ((m.posto_id is not null and k.stock_online and k.revogado_em is null) or (m.posto_id is null and m.origem like 'site:%'));
$$;
revoke all on function public.stock_livro_disponivel(text) from public, anon, authenticated;
grant execute on function public.stock_livro_disponivel(text) to service_role;

-- O disponível de uma referência em cada loja, pelo livro: os movimentos dos postos que não foram revogados (como as
-- fotografias, que só contam os postos activos: o HUA2 contou a dobrar até ser revogado, a 28/11) e as reservas do site.
create or replace function public.stock_livro_por_loja(p_referencia text)
returns table (store_id text, disponivel numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select m.store_id, sum(m.quantidade)
    from public.stock_movimentos m
    left join public.kangest_postos k on k.id = m.posto_id
   where m.referencia = p_referencia and m.store_id is not null
     and (m.posto_id is null or k.revogado_em is null)
   group by m.store_id;
$$;
revoke all on function public.stock_livro_por_loja(text) from public, anon, authenticated;
grant execute on function public.stock_livro_por_loja(text) to service_role;

-- O recálculo: com a fonte «livro», pelo livro; senão, exactamente como em 20261125140000.
create or replace function public.kangest_recalcular_stock(p_referencia text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
  b record;
  v_disp numeric;
  v_online boolean;
  v_pendente numeric;
begin
  if coalesce(btrim(p_referencia), '') = '' then
    return 0;
  end if;
  -- B3: com a fonte «livro», o stock à venda e o «temos / não temos» saem do livro único de stock
  if private.stock_livro_fonte() = 'livro' then
    v_disp := public.stock_livro_disponivel(p_referencia);
    v_online := exists (select 1 from public.stock_movimentos m join public.kangest_postos k on k.id = m.posto_id
                         where m.referencia = p_referencia and k.stock_online);
    for b in
      select id from public.stock_books
      where kigest_ref = p_referencia
        and (versions is null or jsonb_typeof(versions) <> 'array' or jsonb_array_length(versions) = 0)
    loop
      if v_online then
        perform set_config('app.stock_reason', 'kangest', true);
        perform set_config('app.stock_ref', p_referencia, true);
        update public.stock_books set stock = greatest(v_disp, 0) where id = b.id and stock is distinct from greatest(v_disp, 0);
        perform set_config('app.stock_reason', '', true);
        perform set_config('app.stock_ref', '', true);
      end if;
      insert into public.store_stock (store_id, book_id, available, updated)
      select l.store_id, b.id, l.disponivel > 0, now() from public.stock_livro_por_loja(p_referencia) l
      on conflict (store_id, book_id) do update set available = excluded.available, updated = now()
        where public.store_stock.available is distinct from excluded.available;
      v_n := v_n + 1;
    end loop;
    return v_n;
  end if;
  if coalesce(btrim(p_referencia), '') = '' then
    return 0;
  end if;
  select coalesce(sum(disponivel), 0), count(*) > 0 into v_disp, v_online
    from public.kangest_stock where referencia = p_referencia and online;
  for b in
    select id from public.stock_books
    where kigest_ref = p_referencia
      and (versions is null or jsonb_typeof(versions) <> 'array' or jsonb_array_length(versions) = 0)
  loop
    if v_online then
      select coalesce(sum((it ->> 'quantity')::numeric), 0) into v_pendente
        from public.kangest_fila f
        join public.orders o on o.id = f.order_id
        cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) it
        where f.accao = 'ne' and f.estado in ('pendente', 'processando', 'erro')
          and it ->> 'book_id' = b.id and coalesce(it ->> 'digital', '') <> 'true'
          and not private.kangest_cancelada(o);
      perform set_config('app.stock_reason', 'kangest', true);
      perform set_config('app.stock_ref', p_referencia, true);
      update public.stock_books set stock = greatest(v_disp - v_pendente, 0) where id = b.id and stock is distinct from greatest(v_disp - v_pendente, 0);
      perform set_config('app.stock_reason', '', true);
      perform set_config('app.stock_ref', '', true);
    end if;

    insert into public.store_stock (store_id, book_id, available, updated)
    select s.store_id, b.id, sum(s.disponivel) > 0, now()
      from public.kangest_stock s
      where s.referencia = p_referencia and s.store_id is not null
      group by s.store_id
    on conflict (store_id, book_id) do update set available = excluded.available, updated = now()
      where public.store_stock.available is distinct from excluded.available;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Com a fonte «livro», cada linha nova do livro recalcula o stock dessa referência.
create or replace function private.stock_livro_recalcular()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.stock_livro_fonte() = 'livro' then
    perform public.kangest_recalcular_stock(new.referencia);
  end if;
  return null;
exception when others then
  raise warning 'Livro de stock: o recálculo de % ficou por fazer (%).', new.referencia, sqlerrm;
  return null;
end;
$$;
revoke all on function private.stock_livro_recalcular() from public, anon, authenticated;
drop trigger if exists stock_movimentos_recalcular on public.stock_movimentos;
create trigger stock_movimentos_recalcular after insert on public.stock_movimentos
  for each row execute function private.stock_livro_recalcular();

-- Mudar a fonte (só o servidor): recalcula todas as referências e fica no registo de segurança, com aviso.
create or replace function public.stock_livro_mudar_fonte(p_fonte text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_n integer := 0;
begin
  if p_fonte not in ('fotografias', 'livro') then
    raise exception 'A fonte do stock é «fotografias» ou «livro».';
  end if;
  insert into private.stock_livro_definicoes (chave, valor) values ('fonte', p_fonte)
  on conflict (chave) do update set valor = excluded.valor;
  for r in select distinct b.kigest_ref as ref from public.stock_books b where coalesce(btrim(b.kigest_ref), '') <> '' loop
    v_n := v_n + public.kangest_recalcular_stock(r.ref);
  end loop;
  perform private.audit_write('stock_livro_definicoes', 'fonte', 'update',
    'O stock à venda passou a sair ' || case when p_fonte = 'livro' then 'do livro único de stock' else 'das fotografias dos postos' end,
    jsonb_build_object('fonte', p_fonte, 'produtos', v_n), true);
  return v_n;
end;
$$;
revoke all on function public.stock_livro_mudar_fonte(text) from public, anon, authenticated;
grant execute on function public.stock_livro_mudar_fonte(text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- O stock de cada loja pelo livro (docs/STOCK-POR-LOJA.md), no modo «livro»
-- ---------------------------------------------------------------------------------------------
-- A de 20261128180000 (quantidade_a_mao), com a fonte escolhida à cabeça:
--   - «livro»: a soma do livro da loja (os postos activos e as reservas do site), mais as transferências como nas
--     fotografias. O livro já tem as reservas do site (B2), por isso a fila do KanGest não se desconta outra vez. Com o
--     posto da loja sem sincronizar há mais de 24 h, a loja fica «não se sabe», como nas fotografias;
--   - «fotografias»: como até aqui.
-- Depois, a contagem à mão e a marca «não temos», como até aqui.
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
  v_livro numeric;
begin
  if p_store_id is null or p_book_id is null then
    return;
  end if;

  if private.stock_livro_fonte() = 'livro' then
    -- 1. O livro da loja (B3)
    if exists (select 1 from public.kangest_postos p
                where p.store_id = p_store_id and p.estado = 'activo' and p.revogado_em is null
                  and p.ultima_sinc > now() - interval '24 hours')
       and exists (select 1 from public.stock_books b
                    where b.id = p_book_id
                      and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0)) then
      select sum(m.quantidade) into v_livro
        from public.stock_movimentos m
        left join public.kangest_postos k on k.id = m.posto_id
       where m.store_id = p_store_id and m.referencia = private.stock_livro_referencia(p_book_id)
         and (m.posto_id is null or (k.estado = 'activo' and k.revogado_em is null));
      if v_livro is not null then
        select coalesce(sum(t.quantidade), 0) into v_sai
        from public.stock_transferencias t where t.de_loja = p_store_id and t.book_id = p_book_id and t.estado = 'pedida';
        select coalesce(sum(t.quantidade), 0) into v_entra
        from public.stock_transferencias t where t.para_loja = p_store_id and t.book_id = p_book_id and t.estado in ('pedida', 'enviada');
        a_venda := greatest(floor(v_livro - v_sai + v_entra), 0)::integer;
        origem := 'livro';
        return;
      end if;
    end if;
  else
    -- 1. As fotografias do KanGest da loja (como em 20261128180000)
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
  end if;

  -- 2. A contagem à mão, dentro do prazo (os produtos com tamanhos ou edições não a levam)
  select c.quantidade, c.contado_em into v_contado, v_em
  from public.store_stock_contagem c
  join public.stock_books b on b.id = c.book_id
  where c.store_id = p_store_id and c.book_id = p_book_id
    and c.contado_em > now() - make_interval(days => private.dias_da_contagem())
    and (b.versions is null or jsonb_typeof(b.versions) <> 'array' or jsonb_array_length(b.versions) = 0);
  if v_contado is not null then
    select coalesce(sum((it ->> 'quantity')::numeric), 0) into v_vendido
    from public.orders o
    cross join lateral jsonb_array_elements(coalesce(o.items, '[]'::jsonb)) it
    where o.store_id = p_store_id and o.created > v_em
      and it ->> 'book_id' = p_book_id and coalesce(it ->> 'digital', '') <> 'true'
      and not private.kangest_cancelada(o);
    select coalesce(sum(t.quantidade), 0) into v_sai
    from public.stock_transferencias t
    where t.de_loja = p_store_id and t.book_id = p_book_id
      and (t.estado = 'pedida' or (t.estado in ('enviada', 'recebida') and t.enviado_em > v_em));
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

-- ---------------------------------------------------------------------------------------------
-- A conferência antes de ligar o livro: loja a loja, o livro dos postos contra as fotografias
-- ---------------------------------------------------------------------------------------------
-- Só os postos activos dos dois lados. As reservas do site ficam à parte (as fotografias não as têm). Para quem gere as
-- configurações; a fonte só muda com stock_livro_mudar_fonte, pelo servidor.
create or replace function public.stock_livro_conferencia()
returns table (store_id text, loja text, referencias bigint, iguais bigint, diferentes bigint, so_no_livro bigint,
               so_nas_fotografias bigint, soma_livro numeric, soma_fotografias numeric, reservas_do_site numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('manage_settings') then
    raise exception 'Sem permissão para ver a conferência do livro de stock.' using errcode = '42501';
  end if;
  return query
    with livro as (
      select m.store_id as sid, m.referencia as ref, sum(m.quantidade) as q
        from public.stock_movimentos m
        join public.kangest_postos k on k.id = m.posto_id
       where m.store_id is not null and k.estado = 'activo' and k.revogado_em is null
       group by 1, 2
    ), fotos as (
      select s.store_id as sid, s.referencia as ref, sum(s.disponivel) as q
        from public.kangest_stock s
        join public.kangest_postos p on s.ligacao = 'posto:' || p.id::text
       where s.store_id is not null and p.estado = 'activo' and p.revogado_em is null
       group by 1, 2
    ), juntos as (
      select coalesce(l.sid, f.sid) as sid, l.q as ql, f.q as qf
        from livro l full join fotos f on f.sid = l.sid and f.ref = l.ref
    ), reservas as (
      select m.store_id as sid, sum(m.quantidade) as q
        from public.stock_movimentos m
       where m.store_id is not null and m.posto_id is null and m.origem like 'site:%'
       group by 1
    )
    select j.sid, s.name, count(*),
           count(*) filter (where j.ql is not null and j.qf is not null and j.ql = j.qf),
           count(*) filter (where j.ql is not null and j.qf is not null and j.ql <> j.qf),
           count(*) filter (where j.qf is null),
           count(*) filter (where j.ql is null),
           coalesce(sum(j.ql), 0), coalesce(sum(j.qf), 0),
           coalesce((select r.q from reservas r where r.sid = j.sid), 0)
      from juntos j
      left join public.physical_stores s on s.id = j.sid
     group by j.sid, s.name
     order by s.name;
end;
$$;
revoke all on function public.stock_livro_conferencia() from public, anon;
grant execute on function public.stock_livro_conferencia() to authenticated, service_role;

-- De onde sai hoje o stock à venda, para o painel (Sistema → KanGest, «O livro de stock»). Só quem gere as configurações.
create or replace function public.stock_livro_fonte_actual()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('manage_settings') then
    raise exception 'Sem permissão para ver a fonte do stock.' using errcode = '42501';
  end if;
  return private.stock_livro_fonte();
end;
$$;
revoke all on function public.stock_livro_fonte_actual() from public, anon;
grant execute on function public.stock_livro_fonte_actual() to authenticated, service_role;
