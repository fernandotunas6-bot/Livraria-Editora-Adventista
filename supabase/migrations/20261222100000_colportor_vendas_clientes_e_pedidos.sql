-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- O balcão do colportor (pedido do dono a 21/12: vender livros dentro da aplicação, receber encomendas, cadastrar
-- clientes, avaliação e levantamento de livros). Até aqui as vendas só se escreviam no relatório da semana, de memória.
--
-- 1. colporteur_clientes     as pessoas a quem o colportor vende. São dele: a equipa não as lê.
-- 2. colporteur_vendas       cada venda directa, com os livros, o que foi pago e o recibo. NÃO mexe na conta corrente nem
--                            no stock da consignação: isso continua a acontecer só quando a livraria valida o relatório
--                            da semana (colporteur_report_validate). A venda fica na semana em que vai ser relatada
--                            (`semana`): a da venda ou, se esse relatório já foi enviado, a primeira por enviar. Assim
--                            nenhuma venda registada fica por relatar.
-- 3. colporteur_encomendas   o que um cliente encomendou ao colportor (nada a ver com as encomendas do site). Entregar é
--                            registar a venda com `encomenda_id`.
-- 4. colporteur_pedidos      os livros que o colportor pede à livraria para levantar, à consignação ou para comprar. A
--                            equipa atende (sai a guia) ou recusa com a razão. Uma guia igual ao pedido, emitida noutro
--                            sítio (no KanGest da loja), também o fecha.
-- 5. O recibo público        public.colporteur_recibo(código): quem recebe a ligação vê o recibo e avalia o colportor. A
--                            avaliação das vendas directas fica à parte da média das encomendas do site, porque a ligação
--                            passa pelas mãos do colportor; não conta para os pontos.
--
-- Os identificadores vêm do telemóvel (uuid): registar outra vez a mesma venda, sem Internet pelo meio, não a duplica.
--
-- Reverter: drop das funções public.colporteur_balcao, colporteur_cliente_*, colporteur_venda_*, colporteur_encomenda_*,
-- colporteur_pedido_*, colporteur_vendas_resumo, colporteur_recibo*, das private.colporteur_* e private.require_colporteur criadas aqui, do gatilho
-- colporteur_documents_fecha_pedido e das quatro tabelas; repor colporteur_reviews_list (20261114200000); tirar
-- 'colporteur_pedido' da regra dos avisos da equipa.

select private.check_list_add('public.staff_notifications', 'staff_notifications_kind_check', 'kind', array['colporteur_pedido']);

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Tabelas (só as funções lhes mexem)
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.colporteur_clientes (
  id uuid primary key default gen_random_uuid(),
  colporteur_id uuid not null references public.colporteurs (id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 2 and 120),
  telefone text not null default '' check (telefone ~ '^[0-9]{0,15}$'),
  bairro text not null default '' check (length(bairro) <= 120),
  notas text not null default '' check (length(notas) <= 500),
  created timestamptz not null default now(),
  updated timestamptz not null default now()
);
create index if not exists colporteur_clientes_colporteur_idx on public.colporteur_clientes (colporteur_id, nome);
comment on table public.colporteur_clientes is 'Clientes de cada colportor (dados pessoais): só o próprio colportor os lê.';

create table if not exists public.colporteur_encomendas (
  id uuid primary key default gen_random_uuid(),
  colporteur_id uuid not null references public.colporteurs (id) on delete cascade,
  cliente_id uuid references public.colporteur_clientes (id) on delete set null,
  linhas jsonb not null default '[]'::jsonb,
  total numeric(14,2) not null default 0,
  para date,
  notas text not null default '' check (length(notas) <= 500),
  estado text not null default 'aberta' check (estado in ('aberta', 'entregue', 'cancelada')),
  motivo text not null default '' check (length(motivo) <= 300),
  created timestamptz not null default now(),
  updated timestamptz not null default now()
);
create index if not exists colporteur_encomendas_colporteur_idx on public.colporteur_encomendas (colporteur_id, estado, created desc);
create index if not exists colporteur_encomendas_cliente_idx on public.colporteur_encomendas (cliente_id);
comment on table public.colporteur_encomendas is 'O que os clientes encomendaram ao colportor em mão (não são as encomendas do site).';

create table if not exists public.colporteur_vendas (
  id uuid primary key default gen_random_uuid(),
  colporteur_id uuid not null references public.colporteurs (id) on delete restrict,
  numero integer not null,
  cliente_id uuid references public.colporteur_clientes (id) on delete set null,
  encomenda_id uuid references public.colporteur_encomendas (id) on delete set null,
  vendida_em timestamptz not null,
  semana date not null check (extract(isodow from semana) = 1),
  linhas jsonb not null default '[]'::jsonb,
  total numeric(14,2) not null default 0,
  pago numeric(14,2) not null default 0,
  recebimentos jsonb not null default '[]'::jsonb,
  notas text not null default '' check (length(notas) <= 500),
  estado text not null default 'feita' check (estado in ('feita', 'anulada')),
  motivo text not null default '' check (length(motivo) <= 300),
  recibo text not null unique check (recibo ~ '^[0-9a-f]{32}$'),
  estrelas smallint check (estrelas between 1 and 5),
  comentario text not null default '' check (length(comentario) <= 1000),
  avaliada_em timestamptz,
  avaliacao_oculta boolean not null default false,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  check (pago >= 0 and pago <= total),
  unique (colporteur_id, numero)
);
create index if not exists colporteur_vendas_colporteur_idx on public.colporteur_vendas (colporteur_id, vendida_em desc);
create index if not exists colporteur_vendas_semana_idx on public.colporteur_vendas (colporteur_id, semana);
create index if not exists colporteur_vendas_cliente_idx on public.colporteur_vendas (cliente_id);
create index if not exists colporteur_vendas_encomenda_idx on public.colporteur_vendas (encomenda_id);
comment on table public.colporteur_vendas is 'Vendas directas do colportor. linhas = [{book_id, book_code, title, qty, unit_price, source}]. semana = a do relatório em que entra. O dinheiro com a livraria só mexe na validação do relatório.';

create table if not exists public.colporteur_pedidos (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  colporteur_id uuid not null references public.colporteurs (id) on delete cascade,
  tipo text not null check (tipo in ('entrega', 'compra')),
  linhas jsonb not null default '[]'::jsonb,
  notas text not null default '' check (length(notas) <= 500),
  estado text not null default 'enviado' check (estado in ('enviado', 'atendido', 'recusado', 'cancelado')),
  resposta text not null default '' check (length(resposta) <= 500),
  document_id uuid references public.colporteur_documents (id) on delete set null,
  tratado_por uuid references public.profiles (id) on delete set null,
  tratado_em timestamptz,
  created timestamptz not null default now()
);
create index if not exists colporteur_pedidos_colporteur_idx on public.colporteur_pedidos (colporteur_id, created desc);
create index if not exists colporteur_pedidos_por_atender_idx on public.colporteur_pedidos (created) where estado = 'enviado';
create index if not exists colporteur_pedidos_document_idx on public.colporteur_pedidos (document_id);
create index if not exists colporteur_pedidos_tratado_por_idx on public.colporteur_pedidos (tratado_por);
comment on table public.colporteur_pedidos is 'Livros que o colportor pede à livraria para levantar (tipo: entrega = à consignação, compra = com desconto).';

-- Os dados dos clientes não passam pela API: o colportor lê-os por colporteur_balcao. Os pedidos, a equipa lê-os na tabela.
alter table public.colporteur_clientes enable row level security;
alter table public.colporteur_encomendas enable row level security;
alter table public.colporteur_vendas enable row level security;
alter table public.colporteur_pedidos enable row level security;
revoke all on public.colporteur_clientes, public.colporteur_encomendas, public.colporteur_vendas, public.colporteur_pedidos from public, anon, authenticated;
grant all on public.colporteur_clientes, public.colporteur_encomendas, public.colporteur_vendas, public.colporteur_pedidos to service_role;
grant select on public.colporteur_pedidos to authenticated;
drop policy if exists "colporteur_pedidos: equipa ou o próprio lê" on public.colporteur_pedidos;
create policy "colporteur_pedidos: equipa ou o próprio lê" on public.colporteur_pedidos for select to authenticated using (
  (select private.can_manage_colporteurs())
  or exists (select 1 from public.colporteurs c where c.id = colporteur_id and c.profile_id = (select auth.uid())));

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Peças comuns
-- ---------------------------------------------------------------------------------------------------------------
-- O colportor da conta com sessão. Para escrever tem de estar activo.
create or replace function private.require_colporteur(p_escrever boolean default false)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.colporteurs;
begin
  select * into v_c from public.colporteurs where profile_id = (select auth.uid()) limit 1;
  if v_c.id is null then raise exception 'Esta conta não é de um colportor.' using errcode = '42501'; end if;
  if p_escrever and v_c.status <> 'activo' then raise exception 'Só um colportor activo pode fazer isto.' using errcode = '42501'; end if;
  return v_c.id;
end;
$$;
revoke all on function private.require_colporteur(boolean) from public, anon, authenticated;

-- Um uuid que vem do telemóvel (ou um novo, se não vier).
create or replace function private.uuid_do_telemovel(p text)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
begin
  if coalesce(p, '') = '' then return gen_random_uuid(); end if;
  return p::uuid;
exception when invalid_text_representation then
  raise exception 'Identificador inválido.' using errcode = '22023';
end;
$$;
revoke all on function private.uuid_do_telemovel(text) from public, anon, authenticated;

-- As linhas (livros) que vêm da aplicação, limpas: o livro existe, a quantidade é de 1 a 1000, e o mesmo livro da mesma
-- origem junta-se numa linha. O preço é o de capa; só um livro próprio do colportor pode levar outro preço.
create or replace function private.colporteur_linhas(p_linhas jsonb, p_com_origem boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'Escolha pelo menos um livro.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 100 then raise exception 'São no máximo 100 linhas.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_linhas) l
              where jsonb_typeof(l) <> 'object' or coalesce(l ->> 'qty', '') !~ '^[0-9]{1,4}$' or (l ->> 'qty')::int not between 1 and 1000) then
    raise exception 'Quantidade inválida.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_linhas) l
              where not exists (select 1 from public.stock_books b where b.id = l ->> 'book_id')) then
    raise exception 'Um dos livros já não está no catálogo.' using errcode = '22023';
  end if;
  with entrada as (
    select l ->> 'book_id' as book_id,
           case when p_com_origem and l ->> 'source' = 'proprio' then 'proprio' else 'consignacao' end as source,
           (l ->> 'qty')::int as qty,
           case when p_com_origem and l ->> 'source' = 'proprio' and coalesce(l ->> 'unit_price', '') ~ '^[0-9]{1,8}(\.[0-9]{1,4})?$'
                then round((l ->> 'unit_price')::numeric, 2) end as preco,
           ord
      from jsonb_array_elements(p_linhas) with ordinality as t (l, ord)
  ), juntas as (
    select book_id, source, sum(qty)::int as qty, max(preco) as preco, min(ord) as ord from entrada group by book_id, source
  )
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'book_id', j.book_id, 'book_code', b.book_code, 'title', b.title, 'qty', j.qty,
           'unit_price', coalesce(j.preco, round(coalesce(b.price, 0)::numeric, 2)),
           'source', case when p_com_origem then j.source end)) order by j.ord)
    into v_out
    from juntas j join public.stock_books b on b.id = j.book_id;
  if exists (select 1 from jsonb_array_elements(v_out) l where (l ->> 'qty')::int > 1000) then
    raise exception 'Quantidade inválida.' using errcode = '22023';
  end if;
  return v_out;
end;
$$;
revoke all on function private.colporteur_linhas(jsonb, boolean) from public, anon, authenticated;

create or replace function private.colporteur_linhas_total(p_linhas jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(round(sum((l ->> 'qty')::int * (l ->> 'unit_price')::numeric), 2), 0) from jsonb_array_elements(p_linhas) l;
$$;
revoke all on function private.colporteur_linhas_total(jsonb) from public, anon, authenticated;

-- A semana em que uma venda vai ser relatada: a dela ou, com esse relatório já enviado, a primeira seguinte por enviar.
create or replace function private.colporteur_semana_por_relatar(p_colporteur uuid, p_quando timestamptz)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v date := date_trunc('week', p_quando at time zone 'Africa/Luanda')::date;
begin
  while exists (select 1 from public.colporteur_reports r
                 where r.colporteur_id = p_colporteur and r.week_start = v and r.status in ('enviado', 'validado')) loop
    v := v + 7;
  end loop;
  return v;
end;
$$;
revoke all on function private.colporteur_semana_por_relatar(uuid, timestamptz) from public, anon, authenticated;

-- Os livros já vendidos que a livraria ainda não descontou: por semana sem relatório validado, o maior entre as vendas
-- directas registadas e o que o relatório enviado (ou devolvido) diz. O rascunho não conta: ainda pode mudar.
create or replace function private.colporteur_por_relatar(p_colporteur uuid)
returns table (book_id text, source text, qty integer)
language sql
stable
security definer
set search_path = ''
as $$
  with directas as (
    select v.semana, l ->> 'book_id' as book_id, l ->> 'source' as source, sum((l ->> 'qty')::int) as qty
      from public.colporteur_vendas v, jsonb_array_elements(v.linhas) l
     where v.colporteur_id = p_colporteur and v.estado = 'feita'
       and not exists (select 1 from public.colporteur_reports r
                        where r.colporteur_id = p_colporteur and r.week_start = v.semana and r.status = 'validado')
     group by 1, 2, 3
  ), relatadas as (
    select r.week_start as semana, s ->> 'book_id' as book_id,
           case when s ->> 'source' = 'proprio' then 'proprio' else 'consignacao' end as source, sum((s ->> 'qty')::int) as qty
      from public.colporteur_reports r, jsonb_array_elements(r.sales) s
     where r.colporteur_id = p_colporteur and r.status in ('enviado', 'devolvido')
     group by 1, 2, 3
  )
  select coalesce(d.book_id, r.book_id), coalesce(d.source, r.source), sum(greatest(coalesce(d.qty, 0), coalesce(r.qty, 0)))::int
    from directas d
    full join relatadas r on r.semana = d.semana and r.book_id = d.book_id and r.source = d.source
   group by 1, 2;
$$;
revoke all on function private.colporteur_por_relatar(uuid) from public, anon, authenticated;

-- O telemóvel e o painel actualizam-se na hora.
create or replace function private.colporteur_balcao_sinal(p_colporteur uuid, p_painel boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta uuid := (select c.profile_id from public.colporteurs c where c.id = p_colporteur);
begin
  if v_conta is not null then perform private.realtime_signal('conta:' || v_conta::text, 'balcao'); end if;
  if p_painel then perform private.realtime_signal('painel', 'colportor_pedidos'); end if;
end;
$$;
revoke all on function private.colporteur_balcao_sinal(uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Clientes
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.colporteur_cliente_guardar(p_colporteur uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.uuid_do_telemovel(p ->> 'id');
  v_nome text := left(btrim(regexp_replace(coalesce(p ->> 'nome', ''), '\s+', ' ', 'g')), 120);
  v_tel text := left(regexp_replace(regexp_replace(coalesce(p ->> 'telefone', ''), '\D', '', 'g'), '^244(?=9\d{8}$)', ''), 15);
begin
  if length(v_nome) < 2 then raise exception 'Escreva o nome do cliente.' using errcode = '22023'; end if;
  if not exists (select 1 from public.colporteur_clientes c where c.id = v_id)
     and (select count(*) from public.colporteur_clientes c where c.colporteur_id = p_colporteur) >= 3000 then
    raise exception 'Chegou ao limite de 3000 clientes.' using errcode = '22023';
  end if;
  insert into public.colporteur_clientes as c (id, colporteur_id, nome, telefone, bairro, notas)
  values (v_id, p_colporteur, v_nome, v_tel, left(btrim(coalesce(p ->> 'bairro', '')), 120), left(btrim(coalesce(p ->> 'notas', '')), 500))
  on conflict (id) do update set nome = excluded.nome, telefone = excluded.telefone, bairro = excluded.bairro,
    -- uma venda leva só o nome e o telefone: não apaga as notas que já lá estavam
    notas = case when p ? 'notas' then excluded.notas else c.notas end, updated = now()
   where c.colporteur_id = p_colporteur
  returning c.id into v_id;
  if v_id is null then raise exception 'Este cliente não é seu.' using errcode = '42501'; end if;
  return v_id;
end;
$$;
revoke all on function private.colporteur_cliente_guardar(uuid, jsonb) from public, anon, authenticated;

create or replace function public.colporteur_cliente_gravar(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
  v_id uuid;
begin
  v_id := private.colporteur_cliente_guardar(v_colp, p);
  perform private.colporteur_balcao_sinal(v_colp);
  return v_id;
end;
$$;

-- Apagar de vez (o cliente pediu, ou foi um engano). As vendas ficam, sem o nome.
create or replace function public.colporteur_cliente_apagar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
begin
  if exists (select 1 from public.colporteur_vendas v where v.cliente_id = p_id and v.colporteur_id = v_colp and v.estado = 'feita' and v.pago < v.total) then
    raise exception 'Este cliente ainda lhe deve. Registe o pagamento antes de o apagar.' using errcode = '22023';
  end if;
  if exists (select 1 from public.colporteur_encomendas e where e.cliente_id = p_id and e.colporteur_id = v_colp and e.estado = 'aberta') then
    raise exception 'Este cliente tem uma encomenda por entregar. Entregue-a ou cancele-a antes.' using errcode = '22023';
  end if;
  delete from public.colporteur_clientes c where c.id = p_id and c.colporteur_id = v_colp;
  if not found then raise exception 'Cliente não encontrado.' using errcode = '22023'; end if;
  perform private.colporteur_balcao_sinal(v_colp);
end;
$$;

-- O cliente de uma venda ou encomenda: um que já existe (cliente_id) ou um novo que vem junto (cliente).
create or replace function private.colporteur_cliente_do_pedido(p_colporteur uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if jsonb_typeof(p -> 'cliente') = 'object' and length(btrim(coalesce(p -> 'cliente' ->> 'nome', ''))) > 0 then
    return private.colporteur_cliente_guardar(p_colporteur, p -> 'cliente');
  end if;
  if coalesce(p ->> 'cliente_id', '') = '' then return null; end if;
  v_id := private.uuid_do_telemovel(p ->> 'cliente_id');
  if not exists (select 1 from public.colporteur_clientes c where c.id = v_id and c.colporteur_id = p_colporteur) then
    raise exception 'Cliente não encontrado.' using errcode = '22023';
  end if;
  return v_id;
end;
$$;
revoke all on function private.colporteur_cliente_do_pedido(uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Vendas directas
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.colporteur_metodo(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p in ('numerario', 'transferencia', 'multicaixa') then p else 'numerario' end;
$$;
revoke all on function private.colporteur_metodo(text) from public, anon, authenticated;

-- p = { id, vendida_em, linhas: [{book_id, qty, source, unit_price?}], cliente_id | cliente: {id, nome, telefone, bairro},
--       pago (sem ele: tudo pago), metodo, notas, encomenda_id }
create or replace function public.colporteur_venda_registar(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
  v_id uuid := private.uuid_do_telemovel(p ->> 'id');
  v public.colporteur_vendas;
  v_quando timestamptz;
  v_linhas jsonb;
  v_total numeric;
  v_pago numeric;
  v_cliente uuid;
  v_enc uuid;
  v_falta record;
begin
  perform 1 from public.colporteurs c where c.id = v_colp for update;
  select * into v from public.colporteur_vendas x where x.id = v_id;
  if v.id is not null then
    if v.colporteur_id <> v_colp then raise exception 'Identificador inválido.' using errcode = '22023'; end if;
    return jsonb_build_object('id', v.id, 'numero', v.numero, 'total', v.total, 'pago', v.pago, 'recibo', v.recibo, 'semana', v.semana, 'repetida', true);
  end if;

  begin
    v_quando := coalesce((p ->> 'vendida_em')::timestamptz, now());
  exception when others then
    raise exception 'Data da venda inválida.' using errcode = '22023';
  end;
  if v_quando > now() + interval '10 minutes' then raise exception 'A data da venda ainda não chegou.' using errcode = '22023'; end if;
  if v_quando < now() - interval '60 days' then raise exception 'Só se registam vendas dos últimos 60 dias.' using errcode = '22023'; end if;
  v_quando := least(v_quando, now());

  v_linhas := private.colporteur_linhas(p -> 'linhas', true);
  v_total := private.colporteur_linhas_total(v_linhas);
  -- à consignação só vende o que tem, já sem o que vendeu e a livraria ainda não descontou
  select l ->> 'title' as titulo, greatest(private.colporteur_in_hand(v_colp, l ->> 'book_id') - coalesce(r.qty, 0), 0) as tem
    into v_falta
    from jsonb_array_elements(v_linhas) l
    left join private.colporteur_por_relatar(v_colp) r on r.book_id = l ->> 'book_id' and r.source = 'consignacao'
   where l ->> 'source' = 'consignacao'
     and (l ->> 'qty')::int > private.colporteur_in_hand(v_colp, l ->> 'book_id') - coalesce(r.qty, 0)
   limit 1;
  if found then
    raise exception 'De "%" só tem % por vender à consignação.', v_falta.titulo, v_falta.tem using errcode = '22023';
  end if;

  v_pago := v_total;
  if coalesce(p ->> 'pago', '') ~ '^[0-9]{1,12}(\.[0-9]{1,4})?$' then v_pago := least(round((p ->> 'pago')::numeric, 2), v_total); end if;
  v_cliente := private.colporteur_cliente_do_pedido(v_colp, p);
  if coalesce(p ->> 'encomenda_id', '') <> '' then
    v_enc := private.uuid_do_telemovel(p ->> 'encomenda_id');
    update public.colporteur_encomendas e set estado = 'entregue', updated = now()
     where e.id = v_enc and e.colporteur_id = v_colp and e.estado = 'aberta'
    returning coalesce(v_cliente, e.cliente_id) into v_cliente;
    if not found then raise exception 'Esta encomenda já não está aberta.' using errcode = '22023'; end if;
  end if;
  if v_pago < v_total and v_cliente is null then
    raise exception 'Para vender a prazo, escolha o cliente.' using errcode = '22023';
  end if;

  insert into public.colporteur_vendas (id, colporteur_id, numero, cliente_id, encomenda_id, vendida_em, semana, linhas, total, pago,
    recebimentos, notas, recibo)
  values (v_id, v_colp, coalesce((select max(x.numero) from public.colporteur_vendas x where x.colporteur_id = v_colp), 0) + 1,
    v_cliente, v_enc, v_quando, private.colporteur_semana_por_relatar(v_colp, v_quando), v_linhas, v_total, v_pago,
    case when v_pago > 0 then jsonb_build_array(jsonb_build_object('em', v_quando, 'valor', v_pago, 'metodo', private.colporteur_metodo(p ->> 'metodo')))
         else '[]'::jsonb end,
    left(btrim(coalesce(p ->> 'notas', '')), 500), replace(gen_random_uuid()::text, '-', ''))
  returning * into v;
  perform private.colporteur_balcao_sinal(v_colp);
  return jsonb_build_object('id', v.id, 'numero', v.numero, 'total', v.total, 'pago', v.pago, 'recibo', v.recibo, 'semana', v.semana, 'repetida', false);
end;
$$;

-- O que um cliente pagou de uma venda a prazo.
create or replace function public.colporteur_venda_receber(p_id uuid, p_valor numeric, p_metodo text default 'numerario')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
  v public.colporteur_vendas;
  v_valor numeric := round(p_valor, 2);
begin
  select * into v from public.colporteur_vendas x where x.id = p_id and x.colporteur_id = v_colp for update;
  if v.id is null then raise exception 'Venda não encontrada.' using errcode = '22023'; end if;
  if v.estado <> 'feita' then raise exception 'Esta venda foi anulada.' using errcode = '22023'; end if;
  if v.pago >= v.total then raise exception 'Esta venda já está paga.' using errcode = '22023'; end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Escreva o valor recebido.' using errcode = '22023'; end if;
  if v_valor > v.total - v.pago then
    raise exception 'Só faltam % desta venda.', private.kz(v.total - v.pago) using errcode = '22023';
  end if;
  update public.colporteur_vendas x set pago = x.pago + v_valor, updated = now(),
    recebimentos = x.recebimentos || jsonb_build_object('em', now(), 'valor', v_valor, 'metodo', private.colporteur_metodo(p_metodo))
   where x.id = p_id returning * into v;
  perform private.colporteur_balcao_sinal(v_colp);
  return jsonb_build_object('id', v.id, 'pago', v.pago, 'total', v.total);
end;
$$;

-- Anular um engano, enquanto a semana dela não foi enviada à livraria. A encomenda volta a ficar por entregar.
create or replace function public.colporteur_venda_anular(p_id uuid, p_motivo text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
  v public.colporteur_vendas;
begin
  select * into v from public.colporteur_vendas x where x.id = p_id and x.colporteur_id = v_colp for update;
  if v.id is null then raise exception 'Venda não encontrada.' using errcode = '22023'; end if;
  if v.estado <> 'feita' then raise exception 'Esta venda já estava anulada.' using errcode = '22023'; end if;
  if exists (select 1 from public.colporteur_reports r where r.colporteur_id = v_colp and r.week_start = v.semana and r.status in ('enviado', 'validado')) then
    raise exception 'Esta venda já foi no relatório da semana de %. Peça à equipa para o devolver.', to_char(v.semana, 'DD/MM') using errcode = '22023';
  end if;
  update public.colporteur_vendas x set estado = 'anulada', motivo = left(btrim(coalesce(p_motivo, '')), 300), updated = now() where x.id = p_id;
  if v.encomenda_id is not null then
    update public.colporteur_encomendas e set estado = 'aberta', updated = now() where e.id = v.encomenda_id and e.estado = 'entregue';
  end if;
  perform private.colporteur_balcao_sinal(v_colp);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Encomendas dos clientes
-- ---------------------------------------------------------------------------------------------------------------
-- p = { id, linhas: [{book_id, qty}], cliente_id | cliente, para (data), notas }
create or replace function public.colporteur_encomenda_gravar(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
  v_id uuid := private.uuid_do_telemovel(p ->> 'id');
  v_linhas jsonb := private.colporteur_linhas(p -> 'linhas', false);
  v_cliente uuid;
  v_para date;
begin
  if exists (select 1 from public.colporteur_encomendas e where e.id = v_id and (e.colporteur_id <> v_colp or e.estado <> 'aberta')) then
    raise exception 'Esta encomenda já não se pode mudar.' using errcode = '22023';
  end if;
  begin
    v_para := nullif(p ->> 'para', '')::date;
  exception when others then
    raise exception 'Data inválida.' using errcode = '22023';
  end;
  v_cliente := private.colporteur_cliente_do_pedido(v_colp, p);
  if v_cliente is null then raise exception 'Escolha o cliente da encomenda.' using errcode = '22023'; end if;
  insert into public.colporteur_encomendas as e (id, colporteur_id, cliente_id, linhas, total, para, notas)
  values (v_id, v_colp, v_cliente, v_linhas, private.colporteur_linhas_total(v_linhas), v_para, left(btrim(coalesce(p ->> 'notas', '')), 500))
  on conflict (id) do update set cliente_id = excluded.cliente_id, linhas = excluded.linhas, total = excluded.total, para = excluded.para,
    notas = excluded.notas, updated = now();
  perform private.colporteur_balcao_sinal(v_colp);
  return v_id;
end;
$$;

create or replace function public.colporteur_encomenda_cancelar(p_id uuid, p_motivo text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
begin
  update public.colporteur_encomendas e set estado = 'cancelada', motivo = left(btrim(coalesce(p_motivo, '')), 300), updated = now()
   where e.id = p_id and e.colporteur_id = v_colp and e.estado = 'aberta';
  if not found then raise exception 'Esta encomenda já não está aberta.' using errcode = '22023'; end if;
  perform private.colporteur_balcao_sinal(v_colp);
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Pedidos de livros à livraria
-- ---------------------------------------------------------------------------------------------------------------
-- p = { id, tipo: entrega | compra, linhas: [{book_id, qty}], notas }
create or replace function public.colporteur_pedido_enviar(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
  v_id uuid := private.uuid_do_telemovel(p ->> 'id');
  v_tipo text := p ->> 'tipo';
  v_linhas jsonb;
  v_numero text;
  v_c public.colporteurs;
  v_qtd integer;
begin
  select * into v_c from public.colporteurs c where c.id = v_colp for update;
  select x.numero into v_numero from public.colporteur_pedidos x where x.id = v_id and x.colporteur_id = v_colp;
  if v_numero is not null then return jsonb_build_object('id', v_id, 'numero', v_numero, 'repetido', true); end if;
  if v_tipo is null or v_tipo not in ('entrega', 'compra') then raise exception 'Diga se é à consignação ou para comprar.' using errcode = '22023'; end if;
  v_linhas := private.colporteur_linhas(p -> 'linhas', false);
  if exists (select 1 from jsonb_array_elements(v_linhas) l join public.stock_books b on b.id = l ->> 'book_id'
              where jsonb_typeof(b.versions) = 'array' and jsonb_array_length(b.versions) > 0) then
    raise exception 'Os artigos com tamanhos ou variantes não se pedem aqui: fale com a livraria.' using errcode = '22023';
  end if;
  if (select count(*) from public.colporteur_pedidos x where x.colporteur_id = v_colp and x.estado = 'enviado') >= 5 then
    raise exception 'Já tem 5 pedidos à espera da livraria. Cancele um, ou espere pela resposta.' using errcode = '22023';
  end if;
  v_numero := 'PED-' || lpad(private.codigo_seguinte('PED-')::text, 6, '0');
  insert into public.colporteur_pedidos (id, numero, colporteur_id, tipo, linhas, notas)
  values (v_id, v_numero, v_colp, v_tipo, v_linhas, left(btrim(coalesce(p ->> 'notas', '')), 500));
  v_qtd := (select sum((l ->> 'qty')::int) from jsonb_array_elements(v_linhas) l);
  perform private.notify_colporteur_staff('colporteur_pedido', 'Pedido de livros de um colportor',
    v_c.full_name || coalesce(' (' || v_c.code || ')', '') || ' pede ' || v_qtd || case when v_qtd = 1 then ' livro' else ' livros' end
      || case v_tipo when 'compra' then ' para comprar' else ' à consignação' end || ' · ' || v_numero);
  perform private.colporteur_balcao_sinal(v_colp, true);
  return jsonb_build_object('id', v_id, 'numero', v_numero, 'repetido', false);
end;
$$;

create or replace function public.colporteur_pedido_cancelar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(true);
begin
  update public.colporteur_pedidos x set estado = 'cancelado', tratado_em = now()
   where x.id = p_id and x.colporteur_id = v_colp and x.estado = 'enviado';
  if not found then raise exception 'Este pedido já foi tratado pela livraria.' using errcode = '22023'; end if;
  perform private.colporteur_balcao_sinal(v_colp, true);
end;
$$;

-- Atender: a guia sai com as linhas que a equipa confirmou (sem elas, as do pedido). Com p_linhas pode ir menos do que se
-- pediu, por exemplo por falta de stock.
create or replace function public.colporteur_pedido_atender(p_id uuid, p_linhas jsonb default null, p_notas text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.colporteur_pedidos;
  v_linhas jsonb;
  v_r jsonb;
begin
  perform private.assert_colporteurs();
  select * into v from public.colporteur_pedidos x where x.id = p_id for update;
  if v.id is null then raise exception 'Pedido não encontrado.' using errcode = '22023'; end if;
  if v.estado <> 'enviado' then raise exception 'Este pedido já foi tratado.' using errcode = '22023'; end if;
  v_linhas := case when jsonb_typeof(p_linhas) = 'array' and jsonb_array_length(p_linhas) > 0 then p_linhas
    else (select jsonb_agg(jsonb_build_object('book_id', l ->> 'book_id', 'qty', (l ->> 'qty')::int)) from jsonb_array_elements(v.linhas) l) end;
  -- o gatilho das guias fecha este pedido, e não outro igual mais antigo
  perform set_config('app.colporteur_pedido', v.id::text, true);
  v_r := public.colporteur_issue_document(v.colporteur_id, v.tipo, v_linhas,
    left(v.numero || coalesce(' · ' || nullif(btrim(p_notas), ''), ''), 500));
  perform set_config('app.colporteur_pedido', '', true);
  return v_r || jsonb_build_object('pedido', v.numero);
end;
$$;

create or replace function public.colporteur_pedido_recusar(p_id uuid, p_resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.colporteur_pedidos;
begin
  perform private.assert_colporteurs();
  if length(btrim(coalesce(p_resposta, ''))) < 3 then raise exception 'Diga ao colportor porquê.' using errcode = '22023'; end if;
  update public.colporteur_pedidos x set estado = 'recusado', resposta = left(btrim(p_resposta), 500), tratado_por = auth.uid(), tratado_em = now()
   where x.id = p_id and x.estado = 'enviado' returning * into v;
  if v.id is null then raise exception 'Este pedido já foi tratado.' using errcode = '22023'; end if;
  perform private.notify_colporteur_link(v.colporteur_id, 'Pedido ' || v.numero || ' não atendido', v.resposta, '/colportor?tab=pedir');
  perform private.colporteur_balcao_sinal(v.colporteur_id, true);
end;
$$;

-- A guia fecha o pedido: o que a equipa está a atender ou, numa guia emitida noutro sítio (KanGest), o mais antigo do mesmo
-- tipo cujos livros estão todos na guia.
create or replace function private.colporteur_documents_fecha_pedido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(current_setting('app.colporteur_pedido', true), '')::uuid;
begin
  if new.kind not in ('entrega', 'compra') or jsonb_typeof(new.lines) is distinct from 'array' or jsonb_array_length(new.lines) = 0 then return null; end if;
  if v_id is null then
    select x.id into v_id from public.colporteur_pedidos x
     where x.colporteur_id = new.colporteur_id and x.tipo = new.kind and x.estado = 'enviado'
       and not exists (select 1 from jsonb_array_elements(x.linhas) l
                        where (l ->> 'qty')::int > coalesce((select sum((g ->> 'qty')::int) from jsonb_array_elements(new.lines) g
                                                              where g ->> 'book_id' = l ->> 'book_id'), 0))
     order by x.created limit 1;
  end if;
  if v_id is not null then
    update public.colporteur_pedidos x set estado = 'atendido', document_id = new.id, tratado_por = auth.uid(), tratado_em = now()
     where x.id = v_id and x.estado = 'enviado';
  end if;
  perform private.colporteur_balcao_sinal(new.colporteur_id, v_id is not null);
  return null;
end;
$$;
revoke all on function private.colporteur_documents_fecha_pedido() from public, anon, authenticated;
drop trigger if exists colporteur_documents_fecha_pedido on public.colporteur_documents;
create trigger colporteur_documents_fecha_pedido
  after update of lines on public.colporteur_documents
  for each row execute function private.colporteur_documents_fecha_pedido();

-- ---------------------------------------------------------------------------------------------------------------
-- 7. O balcão: tudo o que a aplicação precisa, num só pedido (e o que fica guardado no telemóvel para vender sem rede)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.colporteur_balcao()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_colp uuid := private.require_colporteur(false);
  v_hoje date := (now() at time zone 'Africa/Luanda')::date;
  v_semana date := date_trunc('week', now() at time zone 'Africa/Luanda')::date;
  v_livros jsonb;
begin
  with por_relatar as (
    select * from private.colporteur_por_relatar(v_colp)
  ), consignados as (
    select m.book_id, sum(m.qty)::int as qtd from public.colporteur_stock_moves m where m.colporteur_id = v_colp group by 1 having sum(m.qty) > 0
  ), comprados as (
    select l ->> 'book_id' as book_id, sum((l ->> 'qty')::int)::int as qtd
      from public.colporteur_documents d, jsonb_array_elements(d.lines) l
     where d.colporteur_id = v_colp and d.kind = 'compra' group by 1
  ), vendidos as (
    select s ->> 'book_id' as book_id, sum((s ->> 'qty')::int)::int as qtd
      from public.colporteur_reports r, jsonb_array_elements(r.sales) s
     where r.colporteur_id = v_colp and r.status = 'validado' and s ->> 'source' = 'proprio' group by 1
  ), livros as (
    select c.book_id, 'consignacao' as source, c.qtd, coalesce(p.qty, 0) as por_relatar
      from consignados c left join por_relatar p on p.book_id = c.book_id and p.source = 'consignacao'
    union all
    select c.book_id, 'proprio', greatest(c.qtd - coalesce(v.qtd, 0), 0), coalesce(p.qty, 0)
      from comprados c
      left join vendidos v on v.book_id = c.book_id
      left join por_relatar p on p.book_id = c.book_id and p.source = 'proprio'
     where c.qtd > coalesce(v.qtd, 0)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'book_id', l.book_id, 'source', l.source, 'title', b.title, 'book_code', coalesce(b.book_code, ''),
           'cover', coalesce(nullif(b.cover, ''), nullif(b.cover_image, ''), ''), 'unit_price', round(coalesce(b.price, 0)::numeric, 2),
           'em_mao', l.qtd, 'por_relatar', l.por_relatar, 'disponivel', greatest(l.qtd - l.por_relatar, 0)
         ) order by (l.qtd > l.por_relatar) desc, b.title, l.source), '[]'::jsonb)
    into v_livros
    from livros l join public.stock_books b on b.id = l.book_id;

  return jsonb_build_object(
    'livros', v_livros,
    'clientes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'bairro', c.bairro, 'notas', c.notas,
               'compras', coalesce(t.n, 0), 'total', coalesce(t.total, 0), 'deve', coalesce(t.deve, 0), 'ultima', t.ultima) order by c.nome)
        from public.colporteur_clientes c
        left join (select v.cliente_id, count(*) as n, sum(v.total) as total, sum(v.total - v.pago) as deve, max(v.vendida_em) as ultima
                     from public.colporteur_vendas v where v.colporteur_id = v_colp and v.estado = 'feita' group by 1) t on t.cliente_id = c.id
       where c.colporteur_id = v_colp), '[]'::jsonb),
    -- as dos últimos 90 dias, e todas as que ainda não estão pagas
    'vendas', coalesce((
      select jsonb_agg(x.v order by x.vendida_em desc) from (
        select v.vendida_em, jsonb_build_object('id', v.id, 'numero', v.numero, 'cliente_id', v.cliente_id, 'cliente', c.nome, 'telefone', c.telefone,
                 'encomenda_id', v.encomenda_id, 'vendida_em', v.vendida_em, 'semana', v.semana, 'linhas', v.linhas, 'total', v.total, 'pago', v.pago,
                 'recebimentos', v.recebimentos, 'notas', v.notas, 'estado', v.estado, 'recibo', v.recibo,
                 'estrelas', case when v.avaliacao_oculta then null else v.estrelas end,
                 'comentario', case when v.avaliacao_oculta then '' else v.comentario end) as v
          from public.colporteur_vendas v left join public.colporteur_clientes c on c.id = v.cliente_id
         where v.colporteur_id = v_colp and (v.vendida_em > now() - interval '90 days' or (v.estado = 'feita' and v.pago < v.total))
         order by v.vendida_em desc limit 500) x), '[]'::jsonb),
    'encomendas', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'cliente_id', e.cliente_id, 'cliente', c.nome, 'telefone', c.telefone, 'bairro', c.bairro,
               'linhas', e.linhas, 'total', e.total, 'para', e.para, 'notas', e.notas, 'estado', e.estado, 'created', e.created)
             order by (e.estado = 'aberta') desc, e.para nulls last, e.created desc)
        from public.colporteur_encomendas e left join public.colporteur_clientes c on c.id = e.cliente_id
       where e.colporteur_id = v_colp and (e.estado = 'aberta' or e.updated > now() - interval '30 days')), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'tipo', x.tipo, 'linhas', x.linhas, 'notas', x.notas, 'estado', x.estado,
               'resposta', x.resposta, 'guia', d.number, 'created', x.created, 'tratado_em', x.tratado_em) order by (x.estado = 'enviado') desc, x.created desc)
        from public.colporteur_pedidos x left join public.colporteur_documents d on d.id = x.document_id
       where x.colporteur_id = v_colp and (x.estado = 'enviado' or x.created > now() - interval '60 days')), '[]'::jsonb),
    'resumo', (
      select jsonb_build_object(
          'hoje', coalesce(sum(v.total) filter (where (v.vendida_em at time zone 'Africa/Luanda')::date = v_hoje), 0),
          'hoje_vendas', count(*) filter (where (v.vendida_em at time zone 'Africa/Luanda')::date = v_hoje),
          'semana', coalesce(sum(v.total) filter (where (v.vendida_em at time zone 'Africa/Luanda')::date >= v_semana), 0),
          'mes', coalesce(sum(v.total) filter (where date_trunc('month', v.vendida_em at time zone 'Africa/Luanda') = date_trunc('month', now() at time zone 'Africa/Luanda')), 0),
          'por_receber', coalesce(sum(v.total - v.pago), 0),
          'avaliacao', round((avg(v.estrelas) filter (where not v.avaliacao_oculta))::numeric, 2),
          'avaliacoes', count(v.estrelas) filter (where not v.avaliacao_oculta))
        from public.colporteur_vendas v where v.colporteur_id = v_colp and v.estado = 'feita'),
    'em', now()
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. O recibo público e a avaliação do cliente
-- ---------------------------------------------------------------------------------------------------------------
-- Quem tem a ligação vê os livros, o que pagou e quem lhe vendeu. Do cliente, só o primeiro nome.
create or replace function public.colporteur_recibo(p_recibo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.colporteur_vendas;
begin
  if coalesce(p_recibo, '') !~ '^[0-9a-f]{32}$' then return jsonb_build_object('found', false); end if;
  select * into v from public.colporteur_vendas x where x.recibo = p_recibo;
  if v.id is null then return jsonb_build_object('found', false); end if;
  return (select jsonb_build_object(
      'found', true, 'numero', v.numero, 'vendida_em', v.vendida_em, 'estado', v.estado, 'total', v.total, 'pago', v.pago,
      'linhas', (select jsonb_agg(jsonb_build_object('title', l ->> 'title', 'qty', (l ->> 'qty')::int, 'unit_price', (l ->> 'unit_price')::numeric)) from jsonb_array_elements(v.linhas) l),
      'cliente', (select split_part(cl.nome, ' ', 1) from public.colporteur_clientes cl where cl.id = v.cliente_id),
      'colportor', jsonb_build_object('nome', c.full_name, 'code', c.code, 'foto', coalesce(c.photo, ''), 'activo', c.status = 'activo'),
      'estrelas', v.estrelas, 'comentario', v.comentario,
      'pode_avaliar', v.estado = 'feita' and v.vendida_em > now() - interval '60 days')
    from public.colporteurs c where c.id = v.colporteur_id);
end;
$$;

create or replace function public.colporteur_recibo_avaliar(p_recibo text, p_estrelas integer, p_comentario text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.colporteur_vendas;
begin
  if coalesce(p_recibo, '') !~ '^[0-9a-f]{32}$' then raise exception 'Recibo não encontrado.' using errcode = '22023'; end if;
  if p_estrelas is null or p_estrelas not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_comentario, ''))) > 1000 then raise exception 'O comentário tem no máximo 1000 caracteres.' using errcode = '22023'; end if;
  select * into v from public.colporteur_vendas x where x.recibo = p_recibo for update;
  if v.id is null then raise exception 'Recibo não encontrado.' using errcode = '22023'; end if;
  if v.estado <> 'feita' then raise exception 'Esta venda foi anulada.' using errcode = '22023'; end if;
  if v.vendida_em <= now() - interval '60 days' then raise exception 'Já passou o prazo para avaliar esta compra.' using errcode = '22023'; end if;
  update public.colporteur_vendas x set estrelas = p_estrelas, comentario = btrim(coalesce(p_comentario, '')), avaliada_em = now() where x.id = v.id;
  -- o aviso sai só na primeira vez: mudar as estrelas não enche o sino
  if v.estrelas is null then
    perform private.notify_colporteur_link(v.colporteur_id, 'Nova avaliação: ' || p_estrelas || case when p_estrelas = 1 then ' estrela' else ' estrelas' end,
      coalesce(nullif(left(btrim(coalesce(p_comentario, '')), 200), ''), 'Um cliente avaliou a venda V-' || lpad(v.numero::text, 4, '0') || '.'),
      '/colportor?tab=avaliacoes');
  end if;
  perform private.colporteur_balcao_sinal(v.colporteur_id);
end;
$$;

-- A equipa oculta (ou volta a mostrar) a avaliação de uma venda directa.
create or replace function public.colporteur_venda_avaliacao_ocultar(p_id uuid, p_oculta boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_colporteurs();
  update public.colporteur_vendas x set avaliacao_oculta = coalesce(p_oculta, false) where x.id = p_id and x.estrelas is not null;
  if not found then raise exception 'Avaliação não encontrada.' using errcode = '22023'; end if;
end;
$$;

-- As avaliações de um colportor (20261114200000), agora também com as das vendas directas, à parte (`directas`).
create or replace function public.colporteur_reviews_list(p_colporteur_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_staff boolean := false;
begin
  if p_colporteur_id is null then
    select id into v_id from public.colporteurs where profile_id = auth.uid();
    if v_id is null then raise exception 'Esta conta não é de um colportor.' using errcode = '42501'; end if;
  else
    if not private.can_manage_colporteurs() then raise exception 'Sem permissão.' using errcode = '42501'; end if;
    v_id := p_colporteur_id;
    v_staff := true;
  end if;
  return jsonb_build_object(
    'avg', (select round(avg(rating)::numeric, 2) from public.colporteur_reviews where colporteur_id = v_id and not hidden),
    'count', (select count(*) from public.colporteur_reviews where colporteur_id = v_id and not hidden),
    'items', coalesce((
      select jsonb_agg(case when v_staff then jsonb_build_object(
          'id', r.id, 'rating', r.rating, 'comment', r.comment, 'kind', r.kind, 'created', r.created, 'updated', r.updated,
          'hidden', r.hidden, 'hidden_reason', r.hidden_reason, 'order_number', o.order_number,
          'customer', split_part(btrim(coalesce(o.customer_name, '')), ' ', 1))
        else jsonb_build_object('rating', r.rating, 'comment', r.comment, 'kind', r.kind, 'created', r.created) end
        order by r.created desc)
      from public.colporteur_reviews r join public.orders o on o.id = r.order_id
      where r.colporteur_id = v_id and (v_staff or not r.hidden)), '[]'::jsonb),
    'directas', jsonb_build_object(
      'avg', (select round(avg(v.estrelas)::numeric, 2) from public.colporteur_vendas v where v.colporteur_id = v_id and v.estado = 'feita' and not v.avaliacao_oculta),
      'count', (select count(v.estrelas) from public.colporteur_vendas v where v.colporteur_id = v_id and v.estado = 'feita' and not v.avaliacao_oculta),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', v.id, 'rating', v.estrelas, 'comment', v.comentario, 'numero', v.numero, 'created', v.avaliada_em,
                 'hidden', v.avaliacao_oculta) order by v.avaliada_em desc)
          from (select * from public.colporteur_vendas x
                 where x.colporteur_id = v_id and x.estado = 'feita' and x.estrelas is not null and (v_staff or not x.avaliacao_oculta)
                 order by x.avaliada_em desc limit 100) v), '[]'::jsonb))
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 9. O que a equipa vê das vendas directas: os totais por colportor, sem os clientes
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.colporteur_vendas_resumo(p_dias integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_desde timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_dias, 30), 400)));
begin
  perform private.assert_colporteurs();
  return coalesce((
    select jsonb_agg(jsonb_build_object('colporteur_id', t.colporteur_id, 'vendas', t.vendas, 'livros', t.livros, 'valor', t.valor,
             'por_receber', t.por_receber, 'clientes', t.clientes, 'ultima', t.ultima) order by t.valor desc)
      from (select v.colporteur_id, count(*) as vendas, sum(v.total) as valor, sum(v.total - v.pago) as por_receber, max(v.vendida_em) as ultima,
                   count(distinct v.cliente_id) as clientes,
                   sum((select sum((l ->> 'qty')::int) from jsonb_array_elements(v.linhas) l)) as livros
              from public.colporteur_vendas v where v.estado = 'feita' and v.vendida_em >= v_desde group by 1) t), '[]'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.colporteur_balcao()',
    'public.colporteur_cliente_gravar(jsonb)',
    'public.colporteur_cliente_apagar(uuid)',
    'public.colporteur_venda_registar(jsonb)',
    'public.colporteur_venda_receber(uuid, numeric, text)',
    'public.colporteur_venda_anular(uuid, text)',
    'public.colporteur_encomenda_gravar(jsonb)',
    'public.colporteur_encomenda_cancelar(uuid, text)',
    'public.colporteur_pedido_enviar(jsonb)',
    'public.colporteur_pedido_cancelar(uuid)',
    'public.colporteur_pedido_atender(uuid, jsonb, text)',
    'public.colporteur_pedido_recusar(uuid, text)',
    'public.colporteur_venda_avaliacao_ocultar(uuid, boolean)',
    'public.colporteur_reviews_list(uuid)',
    'public.colporteur_vendas_resumo(integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  -- o recibo abre-se sem conta: o código de 128 bits é a chave
  foreach f in array array['public.colporteur_recibo(text)', 'public.colporteur_recibo_avaliar(text, integer, text)'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end $$;
